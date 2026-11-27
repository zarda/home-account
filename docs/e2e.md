# The browser journey protocol

A small set of journeys driven by hand through the running app, in a browser
tab — at `http://localhost:4200` against production, or at
`http://localhost:4300` against the local emulators for the journeys that need
several accounts. Each names its steps, the result that counts as a pass, and the
screenshot to take. This is the runbook: read it before driving them for a
branch, and extend it when a branch adds a surface no spec can reach.

It is not a test suite and it does not run in CI. Why these checks are written
down and driven rather than automated, and what was rejected on the way, is in
[ADR 0098](ADR/0098-the-browser-journeys-are-a-driven-protocol-not-a-suite.md);
why the household journeys run against the emulators is in
[ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md).

## Where it runs, and what that means

The protocol has two venues, and a journey's number says which it runs in.

**Production, on port 4200: journeys 1 to 57, and 78.** `npm start`
(`ng serve`, port 4200) serves **whatever checkout it was started from**,
built with that checkout's `.vscode/environment.ts`. On a developer machine
that file names the real `home-accounter` project, and the browser carries the
developer's own signed-in session.

So these journeys run against **production data**. The rows on screen are real
transactions, a preference change lands on the real user document behind the
deployed rules, and a translation is a real request to a real provider under
the account's own key.

That is the point of them — nothing else in the repo exercises the wire or the
deployed rules — and it is the reason for every constraint below. Read the
whole thing as one rule: **the run is a reader with fourteen permitted writes,
each named in *What a run may touch*, and it puts back every one it can.**

**The emulators, on port 4300: journeys 68 to 77, and 79 to 124.** A journey that
needs several accounts signed in — one sharing rows into a household, another
reading them there as copies, members counting them toward the household's own
budgets and goals, and memberships removed, left, dissolved and erased —
cannot run on production without other real people's records and a real mail
for every invite. `npm run start:emulators` serves the committed `emulators`
build configuration against the local Firebase emulators, with three seeded
demo accounts in two households, and the real invite callable and the
household backstop triggers in the functions emulator; nothing real is read or
written there ([Emulator journeys](#emulator-journeys)). What that venue
cannot show — the deployed rules and indexes, the callable's public invoker, a
mail that arrives — is what journey 78 is for, once, on production after the
merge. Journey 79 needs one account, but it imports into it, and journey 80
moves one origin's session between accounts under two open tabs, so both run
there too; neither touches a household or calls a function. Journeys 81 to 124
need one account as well, 124 a second with no data, and run there for what
they write and what they need seeded: categories, rules, budgets and a
household whose colours the seed fixes, a category made and deleted, a rule
paused and resumed, rules due in the
coming days written past the rules, a stored dashboard layout read back the
same way, the recap and a PIN switched on, overdue rules the app claims, a
scan queued offline and a drain that fails for want of a provider, a row and
a sign-in written past the rules, a posting shared into a household, two
rules that cannot advance and a row of the old shape written past the rules,
two failed import records written the same way, rows that tie and a stored
answer written the same way, a rule outside its ranges written the same way
and then repaired and resumed, imports the page is made to refuse, a stored
answer refreshed over an emptied catalog, the AI preferences a fresh origin
stores, the account signed out under a bring-up held in the page, an expense
and a rule in a category no catalog holds written past the rules, a scan
whose drain waits on a key save held in the page, a goal written past
the rules, an account's language, date format and name written the same way,
a yen row beside them, receipts read by a provider the page answers for in
the form, the camera, the wizard and the queue's drain, rows imported on
both sides of the ledger with the records they leave, share-stash rows
written in the page in the worker's shape and drained by the app, a review
card reached through journey 79's hand-off without importing, picks on the
upload area that import nothing, and a goal, a rule and a row with a note
and a receipt written past the rules, beside two rows imported from a file,
a saved search and a recent one, rows with receipts written through the
page's own service, two goals made in the page and a row linked to one,
rows deleted through the list once their Undo window has run out, a
dashboard layout moved and reset, and a fourth account, with no data, made
on the Auth emulator. None of them calls a function, and only 82, 89, 101,
103, 121 and 124 open a household page: 82, 101 and 121 to read a dialog
they cancel, 89 to read
the copy of a posting journey 90 shared, 103 to read how a member with no
name is listed, where the page's own load rewrites that member's document,
and 124 to read the page's headings.

**The iPhone simulator: device journeys D1 to D4.** The same two back ends,
driven from an iPhone 17 simulator on iOS 26.2 rather than a desktop
browser: D1 to D3
in Mobile Safari against the emulators, and D4 in the native build, which
signs in to production and runs only on the owner's go-ahead
([Device journeys](#device-journeys)).

**Journeys 58 to 67 are superseded** by 68 to 78 and are not run. They drove
the household design of PRs #462 and #463 (ADRs 0152–0156), in which every
member read the others' whole records and an account belonged to one
household at most; they are kept below for their history and the defects
their runs found.

The screenshot harness under [`docs/ui-audit/tools/`](ui-audit/tools/)
renders the same demo project against the emulators and is the right
instrument for pixel evidence across pages, widths and themes. What the
emulator suite itself cannot see is in
[emulator-blind-spots.md](emulator-blind-spots.md).

## Before every run

Three checks. The first two are mandatory, and neither is theoretical: the dev
server serves the checkout it was started from rather than the branch you have
in mind, and the same browser is also used against seeded demo projects. Skip
either and the run is green against the wrong app.

**1. The server is serving the branch under test.** The dev server serves the
checkout it was started from — usually the main one, on whatever branch that
happens to be:

```bash
lsof -a -p $(pgrep -f 'ng serve' | head -1) -d cwd
```

Then confirm the *served bundle* carries the branch's code, by looking for
something the branch added rather than trusting the checkout. For the note
translation and weekly recap surfaces that is the note button on a
Transactions row and the weekly-recap switch in Settings → Profile; for the
import review corrections it is the date button and the *keep it?* question
chip on a scanned row's review card; for the tag, location and added-row
controls it is **Add tag** in a scanned row's extras and **Add a row** under
the list; for the split, merge and worker-reminder surfaces it is **Split**
in a scanned row's extras — **Merge…** stands beside it only once a
second filled row shares the currency, so on a one-receipt review it shows
after journey 15's split — and a `notificationclick` listener in the served
worker: `await fetch('/share-target-sw.js').then(r => r.text())` contains
`notificationclick`. The worker is served straight from `public/`, so that
fetch reads the branch's file whether or not the page has re-registered it.
For the row-removal and phone-width chip surfaces it is **Remove** in a
scanned row's extras and the category chip's own stylesheet:
`getComputedStyle(document.querySelector('.category-button')).minInlineSize === '0px'`,
where the flat `min-width: auto` it replaced reads `auto`. For the import
honesty surfaces it is the dropzone's fourth file-type chip, the backup icon
beside the word **JSON**, and the list its hidden input enforces:
`document.querySelector('app-file-dropzone input[type=file]').accept` ends in
`.json`, where `1c0f3d2`'s ends in `.webp`. For the phone-width caret and
per-currency total surfaces it is any review card's category chip, where the
caret now follows the name:
`document.querySelector('.category-button .mdc-button__label + .dropdown-icon') !== null`
is `true` on this branch and `false` on `2c35002`, where the caret projects
through the leading slot instead. For the processing-signal and rate-rung
surfaces it is the served catalog and the Settings line:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).settings.ratesLabel`
is defined on this branch and `undefined` on `0139d46`, and
`document.querySelector('app-rate-status') !== null` with Settings →
Preferences open, where the line sits under the base-currency select. For the
recurring-repair and offline-recovery surfaces it is the day select in a
recurring rule's edit dialog, whose first option now reads *Same day as the
start date*, and the dashboard's own schedule reader, with `dash` bound to
`ng.getComponent(document.querySelector('app-dashboard'))`:
`typeof dash.recurringService.getUpcomingSchedule` is `'function'` on this
branch and `'undefined'` where the dashboard still read
`getNextOccurrences`. For the import grades, the review step's voice and the
frozen accessibility findings it is the served catalog and a transaction row:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.stepSealed`
is defined on this branch and `undefined` on `ba5950e`, and on
`/transactions` below 768px, where the list renders rows rather than its
table, `document.querySelector('app-transaction-row button.row-activate') !== null`
is `true`, where `ba5950e`'s row is a `role="button"` wrapper with no button
of its own. For the household surfaces it is the served catalog and the
navigation: `(await fetch('/assets/i18n/en.json').then(r => r.json())).household`
is defined wherever they are served and `undefined` on `60deca49`, and the
sidebar lists **Household** between Reports and AI. That probe cannot tell
the shared rows, the switcher and the household's own plans from the design
of PRs #462 and #463, which `d0a44a51` (#463's merge) already serves: for
those it is
`(await fetch('/assets/i18n/en.json').then(r => r.json())).household.switcher`,
defined on this branch and `undefined` on `d0a44a51`, and on `/transactions`
the **Select** toggle above the list, shown while the account holds a
membership and the list has rows. For the review card's type flag and the
reload on another tab's account change it is the served catalog and the
store the session sits in:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.verifyType`
is defined on this branch and `undefined` on `e92c4df7`, and on a page that
has loaded signed in,
`Object.keys(localStorage).some(k => k.startsWith('firebase:authUser:'))` is
`true`, where `e92c4df7` kept the session in IndexedDB. For the theme tokens,
the category colours, the papercuts, the card menu and the notification taps
it is the served catalog and the header:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).shortcuts` is
defined on this branch and `undefined` on `c47d6f26`, and on any signed-in
page `document.querySelector('app-header .palette-button') !== null` is
`true`, where `c47d6f26`'s header has no palette button. For the removal
sweep, the folds and opaque row ids it is the served catalog:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.pdfPagesTruncated`
is defined on this branch and `undefined` on `8a6e2c9a`. For the salted
postings, the history lines and the category ties it is the served catalog
too: `(await fetch('/assets/i18n/en.json').then(r => r.json())).import.wholeFailedConnection`
is defined on this branch and `undefined` on `3b53c2ca`. For the schedule
bounds, the refused import, the cold catalog and the Claude list it is a
value the branch reworded rather than a key it added:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.importFailed`
reads *The import could not start, so nothing was saved. Check your
connection and try again.* on this branch and *Import failed: {{error}}* on
`697c13ab`. For the provider guards, the saved key, the unknown category and
the filters it is the served catalog again:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).aiPage.keySaveFailed`
is defined on this branch and `undefined` on `b8d400ac`. For the datepickers,
Material's words, the reports' amounts and the account with no name it is the
served catalog once more:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).datepicker?.openCalendar`
reads *Open calendar* on this branch and `undefined` on `563c3eeb`, whose
catalog holds no `datepicker` object, and
`(await fetch('/assets/i18n/ja.json').then(r => r.json())).nav.dashboardShort`
reads *ホーム*, a key `563c3eeb`'s catalog does not have. For the refund at
every door, the category that follows its side and the type counts it is
the served catalog as well:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.statTypeFlagged`
reads *Type flagged* on this branch and `undefined` on `f2b3d2c4`. For the
date that stops at a currency sign, the total flagged past an aside and the
shared file on the upload area it is the served catalog once more:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.fileEmpty`
is defined on this branch and `undefined` on `c3708366`. For the upload
area's one control, its photos numbered among the photos, the names that
tell items apart, the resting text and the reader's stop it is the served
catalog once more:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).import.removePhotoLabel`
reads *Remove photo {{position}} ({{name}})* on this branch and `undefined`
on `133179db`. For the total read under a discount, past round cash and
beside an unmarked change it is the review card's own stylesheet, read on
the flagged card journey 117's step 1 leaves:
`getComputedStyle(document.querySelector('.amount-section .verify-flag')).marginInlineEnd`
reads `4px` on this branch and `0px` on `63958baf`; the card showing `-$2.00`
there, where `63958baf` shows `-$3.00`, says the same of the parser. For
the dates that take no price, the total printed with no currency mark, the
asides and the receipt that prints a code and no sign it is the review list
itself, read on the one card any step of journey 118 leaves:
`document.querySelector('.transactions-list').classList.contains('lone')` is
`true` on this branch and `false` on `b5ac8a86`; the card of its step 4
showing `-$11.73`, where `b5ac8a86` shows `-$10.86`, says the same of the
parser. For the names per item, the still CSV, the shared helpers, the
focus indicator and Undo it is the served catalog again:
`(await fetch('/assets/i18n/en.json').then(r => r.json())).transactions.deletedWithUndo`
is defined on this branch and `undefined` on `16f0ddca`. For
another branch it is whatever that branch added. A
stale `.angular/cache`, or a server started before the checkout switched,
shows yesterday's app with today's confidence.

**2. The running bundle names the expected project.** Fetch every script the
page actually loaded and read the project id out of it. The test is on the
path, since `ng serve` loads its dependencies with a `?v=` query: a test on
the whole URL skipped about a hundred of the emulator venue's scripts.

```js
const ids = new Set();
for (const entry of performance.getEntriesByType('resource')) {
  if (!new URL(entry.name).pathname.endsWith('.js')) continue;
  const body = await fetch(entry.name).then(r => r.text());
  const matches = body.matchAll(/projectId:\s*['"]([^'"]+)['"]/g);
  for (const m of matches) ids.add(m[1]);
}
[...ids];
```

Expect exactly `["home-accounter"]`. A demo project id, or none at all, means
the tab is not showing what you think it is — in either direction, and a demo
screen read as production is the more expensive mistake. Restart the server
rather than reading on. In the emulator venue the expectation turns over:
exactly `["demo-home-account"]`, and no loaded script carrying
`home-accounter` at all ([Emulator journeys](#emulator-journeys)).

**3. Judge the console by the difference, not by its contents.** The
share-target service worker re-registers on every web boot
(`ShareIntakeService.init`), and the browser keeps console entries across
reloads, so a clean boot does not look like an empty console. Count
`error`-level entries before a reload and after it; only the new ones count.

A 404 on a `.js` chunk is almost always stale — a request from a build that is
no longer served. Prove that rather than chasing it: nothing currently served
should reference the chunk.

```js
const chunk = 'chunk-XXXXXXXX.js';  // the name from the 404
const sources = ['/index.html', ...performance.getEntriesByType('resource')
  .map(e => e.name).filter(n => new URL(n).pathname.endsWith('.js'))];
const hits = [];
for (const url of sources) {
  const body = await fetch(url).then(r => r.text());
  if (body.includes(chunk)) hits.push(url);
}
hits;  // empty ⇒ stale; anything listed ⇒ a real missing chunk, fix the build
```

## Panes and viewports

Some browsers are driven inside an embedded pane rather than a full
window, and a pane behaves differently enough to cost a run before it is
understood. None of these is a property of the app bar the tenth, which
is the app's own timing; nine of the thirteen have produced a false
failure, the tenth cost a run a second provider call, the eleventh stops a
run before it starts, the twelfth is a door nothing in a pane opens — its
only control on the page is a switch with a write behind it — and the last
is a window a pane cannot open, which sends one journey's last steps to a
full browser window.

- **Pointer input can stall under viewport emulation, and stay stalled.** With
  an emulated width in force, clicks stop landing and go on not landing until
  the page is reloaded. So run the phone journey at the pane's **own** width
  when it is already narrow enough, and reload before concluding that a
  control does nothing.
- **A screenshot can freeze under a scaled emulation** — the image captured
  is the one from before the last interaction, which reads exactly like a
  control that did nothing. Confirm against the page's text, not the picture.
- **A hidden pane stops painting, and the app's render scheduler with it.**
  Angular schedules a render on `requestAnimationFrame` raced against a
  timer, and a pane the host is not showing throttles both, so a click lands
  in the model while the view lags behind it — a control that did nothing,
  read from a screenshot that never updated, and focus that never arrived.
  Bring the pane into view before reading anything off it. Where it cannot
  be,
  `ng.applyChanges(ng.getComponent(document.querySelector('app-import-wizard')))`
  after each action renders what the model already holds — state only, so it
  proves nothing about what the app would have painted — and everything
  `afterNextRender` does, focus above all, is left to the specs that pin it.
  An overlay's position and its close animation cannot be judged without
  frames either: the merge menu reported a negative left and stayed in the
  DOM until closed through its trigger, an artefact of the pane and not a
  finding.
- **A hidden pane delivers no ResizeObserver callbacks either.** `appFitText`
  re-measures a label when the box around it changes, through an observer the
  browser runs with its frames — and a pane the host is not showing runs
  none, so after a style or width change the label sits overflowing its box
  with no font-size written, which reads exactly like the directive failing.
  Flush the registry by script, the way the overflow probe does —
  `const d = ng.getDirectives(label).find(x => x.overflowRatio);
  d.registry.markDirty(d); d.registry.flush();` — and read the font-size
  after: state only, diagnostic-grade, as the render flush above is; a
  pane in view does this on its own. A card born after the last flush — a
  split's part, a row added by hand — has a label no flush has reached, and
  it reads as the same overflow until it gets one of its own. The pane's
  390px emulation also raises the root font to 20.8px, so a label reads
  18.2px where a phone reads 14 — the fit is what is pinned, never the
  number.
- **A hidden pane holds a CSS transition at its first frame.** A transition
  advances with the browser's frames, so an element that transitions its
  colour keeps reporting the colour it started from: after a theme switch the
  bottom navigation's active pill, whose background eases over 0.15s, read
  its dark fill behind the light glyph — 1.31:1 — where the settled pill reads
  6.15:1. Finish what is running before reading a computed colour,
  `document.getAnimations().forEach(a => a.finish())`, or bring the pane into
  view.
- **A desktop-only door needs a pane genuinely wide enough for the table.**
  The list swaps to the table at `min-width: 768px`, so below that the row's
  note icon does not exist and journey 2 silently becomes journey 4.
- **A network log may record same-origin requests only.** A provider call goes
  to a third-party host and can be missing from the log entirely, so its
  absence proves nothing. The translated text on screen is the proof the
  provider answered.
- **A pane's Escape key reaches no dialog.** An Escape sent as synthetic key
  input from outside the page lands somewhere the CDK overlay's own keydown
  handler never sees: the receipt viewer and the note dialog both stay open
  with focus inside and nothing in the console, which reads exactly like a
  dialog that has stopped honouring Escape. The app honours it — a
  synthetic `keydown` (`key: 'Escape'`, `keyCode: 27`) dispatched on the
  open dialog closes it, which is how this was settled — so close dialogs
  through their own Close or Cancel control, which every journey does
  anyway, and never conclude an Escape defect from a pane.

  Two things about a key the run constructs itself, since the same trick is
  what drives the tab strips. The pane's Chromium leaves `keyCode` at 0 on a
  `new KeyboardEvent(...)` unless it is passed explicitly, and code still
  reading `keyCode` sees nothing. And Material's tab header listens for
  keydown on the **label container**, not on the header element — so an arrow
  key dispatched on the header, or on the group, reaches no key manager and
  reads exactly like a strip that ignores the keyboard. Dispatch from the
  focused tab.
- **A pane can drop viewport emulation on its own.** A width set for a
  phone journey can be gone a step later, and any measurement that crosses
  that reset describes a layout that no longer exists — one run read a
  zero-size box before the image had loaded and, reading again later, found
  the dialog apparently gone, which is the pane's reset and not the app.
  Set the width and take every measurement of it immediately, in the same
  step. The app is not upset by the change either way: an open viewer
  watched through a mobile→desktop swap stayed open while the table
  re-rendered underneath it.
- **The wizard's back arrow navigates asynchronously.** The click returns
  before the route has changed, so a file handed to the dropzone's input in
  the same breath goes to the wizard the run thought it had left and joins
  that batch. In run 1 that cost a second real provider call on the account —
  the one thing *What a run may touch* exists to account for. Read
  `location.pathname` and wait for it to change before handing the next file
  over.
- **A pane may have no way to open a file.** The import journeys start by
  handing the wizard a receipt, and a pane with no file picker cannot open
  one — the dropzone's own click leads nowhere. Hand the file to the
  dropzone's hidden input from the page console instead; the recipe is under
  [Fixtures](#fixtures). Where the browser can open a file directly, do that
  on the same input. Every file the journeys use goes in that way — the
  receipt, the CSV and, since the picker started taking it, the `.json`
  backup — so what a run drives is the door a pick would have opened.
- **A notification is raised by script.** The one control that leads to a
  web notification is the reminders switch in Settings → Profile, and the
  click that turns it on asks the operating system for permission, writes
  `preferences.enableReminders` on the user document and sweeps — raising
  whatever is due and logging it as delivered in this browser's storage.
  None of that is the run's to do for the sake of one notification, so
  journey 14 calls the reminder service's own web seam from the console,
  the way the file door above is already fed from one:

  ```js
  ng.getComponent(document.querySelector('app-reminder-settings')).reminders
    .showWebNotification('Home Account', 'Journey 14', 'e2e-14');
  ```

  `ng` is the development build's own debug global — a server started on the
  production configuration has none. `reminders` is the component's injected
  service and the seam is `protected` — TypeScript's words, which the running
  page does not enforce, so both are reachable without either being public.
  The seam is what the sweep itself calls, so the evidence is the wire the
  sweep uses: the registration's `showNotification` call, the notification
  the operating system shows, and the permission state the pane reports. It
  never asks for permission — that request is the switch's — and the switch
  is never touched.
- **A pane opens no popup.** A page's `window.open` of an http(s) address
  loads it in the page's own tab, unloading the page that asked, and
  `window.open('about:blank', …)`, even from a click, comes back `null` with
  no tab. The one popup a journey needs is
  the Auth emulator's account chooser, which the re-authentication before an
  erasure opens: in a pane it replaces the app's tab, with `window.opener`
  `null`, so the chooser has no page to hand its answer to, and the app,
  unloaded, shows no message at all. Going back reloads `/data` with the
  account still signed in and nothing deleted — which is the app keeping its
  promise, not a finding. So journey 76's erasure runs in a full desktop
  browser window with popups allowed, and a pane records only that it could
  not run there.

The console's own quirk is check 3 above: entries persist across reloads, so
only the difference counts.

## Switching the theme

A journey that reads a page in both themes switches it through the app's own
`ThemeService`, from the page console: the call the Settings theme control
makes, without the write the control makes after it. Note the preference
first, so the run can put it back:

```js
const themes = ng.getComponent(document.querySelector('app-header')).authService.themeService;
themes.theme();          // 'light', 'dark' or 'system': note it
themes.setTheme('dark'); // or 'light'
```

Then, as a separate console evaluation:

```js
const themes = ng.getComponent(document.querySelector('app-header')).authService.themeService;
[themes.effectiveTheme(), document.documentElement.className];
```

It reads `'dark'`, with `dark-theme` on the root and no `light-theme`. The
header is on every signed-in page, and `authService` and `themeService` are
private, TypeScript's word, which the running page does not enforce, as
journey 14 says.

- **Never the root's classes alone.** Swapping `.light-theme` for
  `.dark-theme` repaints every token, but three readers take the theme from
  the service rather than the root. The category chip
  (`CategoryChipComponent`) and the `categoryGlyph` pipe pick a glyph colour
  for the theme `effectiveTheme()` names, and `ChartThemeService.palette`
  reads the tokens again only when that changes. After a class swap the page
  reads half one theme: a chip glyph chosen for light on a dark tile, and a
  chart in the other theme's colours.
- **Never the Settings control.** It calls the same `setTheme`, then writes
  `preferences.theme` on the user document. That is an account write, which
  no production journey makes ([What a run may touch](#what-a-run-may-touch)).
  The console call writes nothing: the preference lives in the service's
  signal, on this page.
- **Wait for the classes.** The service stamps them from an effect, which
  runs with the app's next change detection: at once in a pane in view, a
  timer later in a hidden one ([Panes and viewports](#panes-and-viewports)).
  Read them again in later evaluations until they show the theme, then
  finish the page's transitions before reading a colour.
- **Never flush in the evaluation that switches.** `ng.applyChanges` runs
  the views' change detection at once, ahead of the effect that stamps the
  classes, so a chart that reads its palette in that pass keeps the tokens
  of the theme it is leaving, and nothing makes it read them again: the
  first run of journeys 111 to 116 flushed the header in the same
  evaluation as `setTheme('dark')` on the forecast, and the chart drew
  light's grid and ticks on the dark card, its palette's `textMuted`
  `#4b5563` while the root already carried `dark-theme`. Switch in one
  evaluation and read the classes in a later one; on a page with a chart,
  read its palette against the root's `--text-muted` once they show
  (journey 114). The app's own switch goes through a normal tick, effects
  first, so this is the flush's and not the app's.
- **The emulated scheme decides nothing** once a theme is named. The classes
  set `color-scheme` on the root (`styles.scss`), every `light-dark()` pair
  Material emits follows it, and nothing else in the app answers
  `prefers-color-scheme`. Only a preference of `system` does.
- **A page load ends it.** The switch lives in this page's memory, so a
  reload, or an address typed into the bar, starts the page on the
  account's stored theme. Move between pages through the app's own
  navigation — at an emulated width, where a click can stall, the header's
  router from the console,
  `ng.getComponent(document.querySelector('app-header')).router.navigateByUrl('/budgets')`
  — or switch again after each load.
- **Putting it back.** `setTheme` with the preference noted first, or a
  reload: the service starts on `system` and takes the account's stored
  `preferences.theme` from its profile. A preference write the page makes
  itself puts a stored theme back as well — any Settings control, the layout
  editor, a card menu — because `AuthService` passes the `preferences.theme`
  of each profile it sets to `ThemeService.init`. Read the classes again
  after one.
- **High contrast** is switched the same way, through the service beside it:
  `…authService.accessibilityService.setHighContrast(true)` puts
  `.high-contrast` on the root, and the chart palette follows it too. Note
  `highContrast()` first, and put it back the same two ways. In a hidden
  pane the class can wait for a tick that does not come: where a later
  evaluation still reads no `.high-contrast` on the root, flush the app's
  root there,
  `ng.applyChanges(ng.getComponent(document.querySelector('app-root')))`,
  and read again. The first run of journeys 111 to 116 needed that on
  `/import/file`, switching it on and again switching it off. On a page with
  a chart, read its palette against the root's token after (below).

## Reading a painted colour

A computed colour is not a painted one, which is what
`core/services/testing/painted-contrast.ts` answers in the specs
([testing.md](testing.md#colour-as-painted)). Chrome computes a
`color-mix()` to `color(srgb … / a)`, with channels from 0 to 1 that a
`[\d.]+` scrape reads as near black; a translucent fill takes on whatever
is under it; and an ancestor's `opacity` fades everything inside it. The same
arithmetic, for the page console, pasted at the top of every evaluation
that measures — a helper left on `window` does not survive a navigation:

```js
document.getAnimations().forEach(a => { try { a.finish(); } catch {} });
const ch = c => {
  const m = /^(rgba?|color)\((?:srgb\s+)?(.*)\)$/i.exec(c.trim());
  const n = m ? m[2].split(/[\s,\/]+/).filter(Boolean).map(Number) : [];
  if (n.length < 3 || n.some(Number.isNaN)) throw new Error(`cannot read ${c}`);
  const k = m[1].toLowerCase() === 'color' ? 255 : 1;
  return { rgb: n.slice(0, 3).map(v => v * k), a: n[3] ?? 1 };
};
const over = (t, b) => {
  const a = t.a + b.a * (1 - t.a);
  return { rgb: t.rgb.map((v, i) => a ? (v * t.a + b.rgb[i] * b.a * (1 - t.a)) / a : 0), a };
};
const painted = (el, top = { rgb: [0, 0, 0], a: 0 }) => {
  let p = top;
  for (let n = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    p = over(p, ch(s.backgroundColor));
    p = { rgb: p.rgb, a: p.a * Number(s.opacity) };
  }
  if (p.a < 1 - 1e-9) throw new Error('nothing opaque under it');
  return p.rgb.map(v => Math.min(255, Math.max(0, Math.round(v))));
};
const lum = rgb => rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (el, colour = getComputedStyle(el).color) => {
  const [hi, lo] = [lum(painted(el, ch(colour))), lum(painted(el))].sort((x, y) => y - x);
  return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
};
const lowest = root => [...root.querySelectorAll('*')]
  .filter(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    && [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()))
  .map(el => ({ ratio: ratio(el), tag: el.tagName.toLowerCase(), size: getComputedStyle(el).fontSize,
    text: el.textContent.trim().slice(0, 40) }))
  .sort((a, b) => a.ratio - b.ratio).slice(0, 3);
```

- `ratio(el)` scores an element's text, or a `mat-icon`'s glyph, against
  everything painted under it. `ratio(el, colour)` scores another colour
  over `el`'s chain. A progress bar's indicator is one: Material paints it
  as the top border of `.mdc-linear-progress__bar-inner`, read as
  `borderTopColor`, and runs it along the track,
  `.mdc-linear-progress__buffer-bar`, which is the bar's sibling, not its
  ancestor. So the indicator is read against the track's chain; its own
  `bar-inner` chain sees only the card around it, a second reading and
  never the only one. A ring outside a box is another, read against the
  box's parent.
- `lowest(root)` lists the three lowest-scoring texts under `root`, each with
  its tag and size, for the run to judge against its bar.
- **The bars.** 4.5:1 for text. 3:1 for large text (24px, or 18.66px
  bold), and for a glyph, a bar's indicator or an edge, which WCAG holds to
  the bar for a non-text graphic.
- **Read the element that is painted.** Material paints a chip's label on
  `.mdc-evolution-chip__text-label` and a menu item's icon from
  `--mat-menu-item-icon-color`, whatever the host says.
- **What the walk does not see**, as in the specs: background images and
  gradients, a pseudo-element's state layer, and anything painted under the
  element by a sibling rather than an ancestor. A select panel inside a
  dialog is drawn in the top layer, where the dialog's opacity does not
  apply, so read one only once its dialog carries `mdc-dialog--open`
  ([In a hidden pane](#in-a-hidden-pane)).

## What a run may touch

Fourteen writes are authorised — thirteen in the live project, one on the device
only. Each is put back before the run ends — where part of one cannot be, its
row says what stays — and the restore is *confirmed* — on screen, or by a
server read where nothing on screen shows it — not assumed. Three of the
fourteen are journey 78's, and one of those, the invite, is made **only on the
user's explicit word**, like journey 19's cache writes. Three are made from the
iOS simulator rather than a tab, and none is a numbered journey: the
on-device receipt check of #464, whose failed-scan record is deleted by the
user, not the run, the Home Screen widget's session of #441, whose three
account writes the run puts back itself and reads back, and device journey
D4, made **only on the owner's go-ahead**, whose writes the run puts back
itself, all but the analytics events it sends and its extra row's budget
stamps. Journey 67's two, which formed a household of the design
merged in PRs #462 and #463 (ADRs 0152–0156), are withdrawn with that journey.
The other nine rows write nothing at all and are listed with them anyway: four
still cost the account a real provider call, two not even that, one leaves a
notification standing in the operating system rather than anything on the
account, and two leave a file on disk — what an import journey, a raised
notification or an export leaves behind is worth stating rather than leaving
to be inferred. One more, device journeys D1 to D3, writes only into the
emulators, and is listed for what it leaves on the simulator.

| Action | What it writes | How it is put back |
|---|---|---|
| Translating a note | Nothing. A provider call under the account's own key; the answer lives in the component and the service's in-memory cache, and both are gone on reload | Nothing to undo |
| Translating a receipt photo | Nothing. One provider call under the account's own key, the answer in the component and the service's in-memory cache; the stored image is downloaded and read, never rewritten, and the transaction is untouched | Nothing to undo |
| The weekly-recap switch | `preferences.enableWeeklyRecap` on the user document | Switched off at the end, and the dashboard checked to confirm the card is gone |
| The Note Translation provider select | `preferences.llmProviderPreferences.translation` | Set back to the value it held, then reloaded and read back |
| The dashboard layout editor | `preferences.dashboardLayout` | Reset, then reloaded and read back absent |
| A purchase split in the form | Three transaction documents — a remainder row and two parts, sharing one `splitGroupId` and one `createdAt` — where an unsplit add would have written one | Each of the three deleted through the list, and, once the last one's Undo window has run out or the page has been left by the app's own navigation, a search for the journey's own description confirmed to return none |
| Seeding, ageing or clearing the rate cache, and re-entering the ladder over a failing fetch (journey 19, **only on the user's explicit word**) | Nothing on the account. `localStorage['home-account.exchangeRates']` on this browser profile — the same key whether the run seeds a fresh stamp, ages it past the twelve-hour window or removes it — and one extra provider fetch on the next boot when the key is cleared. The re-entry adds no request of its own: it runs under a `window.fetch` wrapper that rejects `open.er-api.com` and passes everything else to the real one, and both the wrapper and the theme it reads the warning colour under live on the page only | The value read before the change is written back verbatim, `window.fetch` and the theme preference restored to what was kept, the page reloaded — which drops the wrapper with the page — and the Settings line read again to confirm the rung it reports is the one it reported at the start |
| Scanning a receipt | Provider requests of up to three kinds under the account's own key, all before the review step. The extraction, always: one request, and on Gemini a second model only when the first was rate-limited. A categorization call, grounded in the account's recent corrections only where grounding is on, only for the rows the extraction named no category for on their own side and whose merchant the category memory does not answer on that side. A tag-suggestion call only for the rows the extraction and the tag memory left untagged, and only where the account's grounding is on and it has a vocabulary to offer. Either call goes as one request per 25 rows. When analytics consent is on, one `ai_assist_used` event (`receipt_scan`) as the scan starts and one `receipt_import` event with outcome `ok` at extraction; no document | Nothing to undo — the run leaves before Import |
| Handing the wizard a backup file | Nothing. The parse is local and `checkDuplicates` only reads history; the rows sit on the review step | Nothing to undo — the run leaves before Import |
| Handing the wizard a CSV | One grounded categorization call under the account's own key, covering in one batch every description the category memory does not know — the CSV door climbs the same ladder the image doors do — and a tag-suggestion call beside it where the account's grounding is on and it has a vocabulary to offer. No analytics event: a CSV is no receipt import ([analytics.md](analytics.md)), and nothing on this path reports `ai_assist_used`. No document | Nothing to undo — the run leaves before Import |
| Raising one test notification through the worker | Nothing on the account. One OS notification from this browser profile, tagged `e2e-14` | Closed by the journey: `(await navigator.serviceWorker.getRegistration()).getNotifications({ tag: 'e2e-14' }).then(ns => ns.forEach(n => n.close()))` — by tag, so a bill reminder the account's own sweep raised in this profile is left standing |
| Resuming a rule whose end date has passed (journey 35) | Nothing. The service refuses before any write; the rule's own fields are read back unchanged | Nothing to undo |
| Exporting a backup (journey 39) | Nothing on the account. Eleven server-only collection reads, and one JSON file in this browser profile's download folder holding the account's full ledger in clear text | The file is deleted at the end of the run. The restore picker is handed the same file and **cancelled** at the preview, so nothing is written back |
| Draining a receipt captured offline (journey 36) | One provider call under the account's own key, one transaction document, one storage object under that document's id, one queue record that reaches `completed`, and — for an expense row — the `spent` of any budget on its category: the drain's `addTransaction` recomputes `spent` and `spentPeriod` on every active budget on the row's category and stamps its `updatedAt` | The row deleted through the list, which, once its Undo window has run out or the page has been left by the app's own navigation, removes its receipt object with it and recomputes the budget; the list count read back after that; the completed queue entry cleared from the AI settings page. The delete's recompute writes `spent` and `spentPeriod` afresh and stamps `updatedAt` with the time of the delete, so `spent` reads as it did before only where it was current before the run; those stamps, and such a refreshed figure, are what a run leaves changed |
| Scanning the device-only refund slips in the iOS simulator, signed in to production (#464's on-device check, [ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)) | No document while a scan reads something: `refund.png`, `refund-tender.png` and `jp.png` ([model-probe/README.md](model-probe/README.md)) each go through the camera dialog's library picker and stop on the review card. When analytics consent is on, one `receipt_import` event per scan. A scan that reads nothing writes one failed Import History record, door `camera`. A native read under the strategy's usable floor (`USABLE_CONFIDENCE`, 0.4, `ai-strategy.service.ts`) may make one cloud request under the account's own key. The form's Scan Receipt is not driven: its only file input carries `capture="environment"`, which on the simulator opens a camera with no scene to shoot, so no fixture reaches it and the run takes no shot there. The in-form refund is covered by `transaction-form.component.spec.ts`, `transaction-form.smoke.spec.ts` and journey 79's step 7 | Nothing is confirmed or saved: each review card is left by **Cancel**. `/import/history` is read before the first scan and after the last, and any new failed record is reported: the user deletes it by its own **Delete** — the run does not — and the list is read back without it. The events and the provider requests cannot be recalled |
| Driving the Home Screen widget in the iOS simulator, signed in to production (#441's session, [ADR 0183](ADR/0183-the-widget-reaches-the-lock-screen-opens-the-dashboard-names-itself-in-the-devices-language-and-follows-the-accounts-language-currency-and-hidden-cards.md); [widget.md](widget.md#the-run-on-record) holds the record) | Three writes to the account's user document, each through the app's own control, and state on the device alone. **W1**, `preferences.enableAppLock`: a PIN made up for the session and set on this device, where it lives and never reaches the account, then *Require a PIN* switched on, so that the widget's locked sentence and a tap through the lock can be driven; the relock timeout is read and never written. **W2**, `preferences.dashboardLayout`: Budget Progress hidden from its card menu and Upcoming Bills from the editor in Settings, so that the widget file's hidden set can be read; the editor writes the whole order on any change. **W3**, `preferences.language`, only as a fallback when the device's language does not reach the web view: it did on 2026-10-22, and the write was not made. On the device alone: the widgets placed on the Home Screen and the Lock Screen, the App Group's snapshot file, the simulator's language and region (`AppleLanguages` and `AppleLocale`, each change followed by a reboot), the software keyboard's preference where a step needs it, and the app reinstalled over the top, never uninstalled, which would sign the account out. Opening the dashboard runs the account's normal catch-up and snapshot writes, as every open does. Never: the base currency, the relock timeout, a sign-out by the run, or a real credential, password or provider key typed by the run (W1's made-up PIN is the one value typed, and it stays on the device) | Each read before the first write, put back, and read again. W1: the lock state read first (off, with no PIN on this device, on 2026-10-22): *Remove PIN*, which turns the lock off, then *Require a PIN* read off, the PIN gone, and the widget's file back on its figures once the dashboard repaints. W2: the arrangement read first, put back with the editor's own switches and not with **Reset**, which would also bring back a card the account hides (AI Insights, on 2026-10-22), then the dashboard repainted and the file read back with `hidden []`. What stays: the editor writes the whole order on any change, so a layout that was absent may now hold the default order explicitly, the arrangement shown unchanged. A scroll that starts on a drag handle moves the card, as it did once on 2026-10-22, when it was moved back at once: scroll from the right edge, clear of the handles. W3: the value read first, written back and read back. The device's languages written back from the values read first, a reboot, and read back; the keyboard preference the same; the widgets removed from both screens; the app left installed, built from a clean tree. The shots stay out of the repository ([Evidence](#evidence)), and `ios/` is checked after every build and left as it was |
| Device journeys D1 to D3, in Mobile Safari on the iPhone simulator against the emulators ([Device journeys](#device-journeys)) | Nothing on a real account: every write lands in the emulators — D3's undo window of 2 minutes, `preferences.undoWindowSeconds` 120, and its delete of the row `ovf-001`, seeded by `seed-audit.mjs` — and goes with them. On the simulator: Safari's site data for `http://localhost:4300`, which holds emulator tokens only, and three screenshots, `photo-1` to `photo-3`, added to the photo library for D1's pick. Never a production sign-in: Alex signs in through the Auth emulator's own account chooser | The [teardown](#teardown), the origin cleared on the simulator too, by Safari's *Clear History and Website Data* in the simulator's Settings, since no Web Inspector runs check 8's script there: Safari terminated on the simulator, the 4300 server and the emulators stopped, the sessions file and the logs deleted, and the ports check printing nothing. What stays: the three photos in the simulator's photo library; and from the run of 2026-11-26, Safari's site data for localhost, which that run did not clear ([The runs on record](#the-runs-on-record)) |
| Device journey D4, in the native build on the iPhone simulator, signed in to production (**only on the owner's go-ahead**; [Device journeys](#device-journeys), and the record under [The runs on record](#the-runs-on-record)) | Through the app's own controls, on the account the owner signs in: *Send reminders* switched on (`preferences.enableReminders`), with the simulator's permission to notify allowed; one monthly rule, *D4 device run test*, an expense of NT$1 in Food & Drinks starting the day after next with a reminder one day before, which books one local notification for 09:00 the next morning: from 2026-11-28 on 2026-11-26, and from 2026-11-29 for the second morning, set up on 2026-11-27; `preferences.language`, switched in Settings before 09:00 (step 4), which books the pending notification again in the new language, and to ja and then tc for a scan in each (step 6), not made on 2026-11-27, the morning half having begun at 09:53; one row added for the notice's read, *D4 device run test row*, NT$1, so no real row is at risk, deleted from the list, brought back by **Undo** inside the 10-second window, and deleted again for good, and — for an expense row — the `spent` of any budget on its category: its add and its final delete each recompute `spent` and `spentPeriod` on every active budget on the row's category and stamp its `updatedAt`, while the delete undone inside the window was never made and writes nothing; and receipt scans through the camera dialog's library picker, each stopped on its review card: `refund.png` and the `jp` receipt in English, and one in each of ja and tc, not made on 2026-11-27; and on 2026-11-27, between the two in English, a third start, of the `jp` receipt from **+** → **Scan Receipt** while the wizard held the first's result, whose dialog closed with no card of its own ([the ledger's F40](ui-audit/ledger-2026-11.md#f40-a-second-scan-while-the-wizard-holds-an-earlier-ones-result-shows-the-earlier-row)). When usage statistics are on — always, in the account's plan — the scans' analytics events, one `settings_change` event (`setting` `language`) for each language switch and its put-back, and one `transaction_add` event for the extra row. On the device alone, in the web view's `localStorage`: `home-account.reminders.sent.<uid>`, the log of each reminder booked or raised, and `home-account.reminders.language.<uid>`, the language the pending ones were booked in, each written as a reminder is booked and again at a language switch's re-booking. Not written: the undo window, read at 10 seconds and left. Never a credential typed by the run or a sign-out by it | Each read before the first write, put back, and read again. The extra row deleted for good after **Undo**, and the list's count and the month's expenses read as they were before it was added; the final delete's recompute writes `spent` and `spentPeriod` afresh and stamps `updatedAt` with the time of the delete, so `spent` reads as it did before only where it was current before the run. The rule deleted through its own menu before its first posting date, the confirm dialog naming it and the notice reading *Recurring transaction deleted*, and Recurring read back with only the account's own rules. *Send reminders* switched off and read off. The language written back to the value read first, and read back; on 2026-11-27 it never left English. The scans: neither review card was continued, nothing was imported, and Import History, read on Your Data before the first scan and after the last, unchanged, with no failed record. The build's `ios/App/App/Info.plist` and `Package.resolved` reverted, and the app terminated. The second morning's rule and *Send reminders*, written again on 2026-11-27 at 10:05, were put back the same way at 11:23 that morning, the read given up: the rule deleted before its first posting date, *Send reminders* off, each read back, the language never switched ([The runs on record](#the-runs-on-record)). What stays: the budget stamps of the extra row's add and final delete, and such a refreshed figure, on any active budget on its category; the analytics events, the scans', the third start's where it sent one, the language switches' and the extra row's, which cannot be recalled; whether a scan made a cloud request, which only a network log could show (none was observed, and the scans carried the *Native Vision OCR* badge); and on the simulator, `refund.png` added to the photo library once more, the delivered notification, consumed by its tap, the permission to notify, which is not among what was put back, and the web view's two reminder keys: switching *Send reminders* off cancels what is still pending and drops its entries from the log, while a reminder that fired keeps its entry until it is sixty days old, and the booked language stays until the account is erased on this device |
| Importing a scanned receipt (journeys 46 and 50) | Everything *Scanning a receipt* writes, then at **Import**: one transaction document, one storage object under its id, one import-history record naming it, the `spent` of any budget on its category, and the category memory's entry for the receipt's merchant — with the tag memory's beside it where the row was offered a tag | Three restores, each confirmed by a read: the row deleted through the list, which, once its Undo window has run out, removes its receipt object with it and recomputes the budget, and a search for its description then read back empty; the import-history record the Import wrote deleted on `/import/history` by its own **Delete**, and the list read back without it; and every memory entry the Import added or changed — the category memory's for the merchant, and the tag memory's where one was written — through the two memory services, reached from the wizard before the Import. An entry the Import added is removed with `forget(merchantKey)`, and a server read (`exportAll()`) finds the key gone. An entry the merchant already had is put back with `restore(entry)` from a server read taken before the Import — the category memory's `categoryId`, `sampleDescription` and `count`, the tag memory's `tags`, `suppressed`, `sampleDescription` and `count` — and a second server read finds each of those fields as it was first read. Its `updatedAt` is not put back: the write stamps it with the time of the restore. Nor are a budget's fields: the delete's recompute writes `spent` and `spentPeriod` afresh on every active budget on the row's category and stamps its `updatedAt` with the time of the delete, so `spent` reads as it did before only where it was current before the run. Those stamps, and such a refreshed figure, are what a run leaves changed. Journey 46 has both scripts |
| Importing the two-row CSV on `/data` (journey 53) | Two transaction documents, and the `spent` of any budget on the expense row's category: the door writes the rows without a recompute each, then recomputes `spent` and `spentPeriod` once on every active budget on that category and stamps its `updatedAt`; the income row moves no budget. No provider call, no import record and no memory | Both deleted through the list, and, once the second one's Undo window has run out or the page has been left by the app's own navigation, a search for `e2e-53` read back empty. Deleting the expense row recomputes the same budgets, writing `spent` and `spentPeriod` afresh and stamping `updatedAt` with the time of the delete, so `spent` reads as it did before only where it was current before the run; those stamps, and such a refreshed figure, are what a run leaves changed |
| Exporting the transactions CSV (journey 53) | Nothing on the account. One server-only read of every transaction, and one CSV file in this browser profile's download folder holding them all in clear text | The file is deleted at the end of the run |
| Forming, switching between and dissolving two households (journey 78) | For each household, one commit forming it: a `households/{id}` document, the account's member document under it, and the account's index entry, `users/{uid}/households/{id}`. On this browser profile only: `localStorage['household.selected.<uid>']`, the household last shown, and the ledger sweep's `ledger.journal.<uid>` and `ledger.sweep.<uid>.<id>` entries. When analytics consent is on, `household_action` events: `create` twice, `switch` once, `dissolve` twice | Each dissolved on `/household` with its typed confirmation, which withdraws its invites, removes its members, deletes its own budgets and goals and then the household, takes the account's copies out and its key off the account's rows, and deletes the index entry last. The page reloaded to the setup with no switcher, and both index entries read back from the server as gone (journey 78 has the script). The device keys are listed before step 1, when the account holds no household and none is there, and any left after the dissolves is removed and the list read back empty. The dissolves are the restore, so a run stopped before them leaves live households: finish them from `/household` before anything else |
| Sharing one row into a household, then stopping (journey 78) | On one existing transaction of this month: the household's key (`households/{id}`) added to its `sharedWith` and its `updatedAt` stamped, in one commit, and one copy at `households/{id}/ledger/{uid}_{txId}` holding the row's type, amount and currency, date, description and category, the category's name, icon and colour, and the budget buckets it counts under — never its note, receipts, tags or place. When analytics consent is on, one `household_action` event for `share` and one for `unshare` | *Stop sharing* from the row's menu, before any dissolve: one commit deletes the copy and takes the key off the row. The copy read back from the server as gone and the row's *Shared* chip gone from the list. What stays: the row holds `sharedWith` as an empty list, and its `updatedAt` carries the time of the unshare |
| Inviting by email (journey 78, **only when the user names a recipient address at that moment**) | Through the invite callable: one lookup charged to the account's `inviteQuotas` document. For an address that resolves, one `householdInvites/{household}_{invitee}` document, written with `mail: 'failed'` and corrected to `sent` or `held` once the send settles; one count on the recipient's `inviteQuotas` document and one on `mailBudget/daily`, both charged before the send — so a send that fails or runs past its deadline spends them too, while a held mail, or an inviter with no verified email, charges neither; and one real mail from the operator's sender to that address. When analytics consent is on, one `household_action` event for `invite`. An address with no account spends the lookup and writes nothing else | The invite is withdrawn by the dissolve of its household, which deletes the owner's sent invites first; the pending list is read empty after it. The recipient is asked not to accept. One who accepts anyway sees what this account shares into that household — the journey's one row, until its *Stop sharing* — and the household's own budgets and goals, until the dissolve, which removes their member document; their own index entry for the household stays until they next open `/household`, which clears it, and the run cannot put it back. The counters are not put back — no client may write them, and each lapses on its own, 24 hours after it opened for the two quotas, at the end of the UTC day for the budget. The mail cannot be recalled, which is why it goes only to an address the user names |

A row deleted through the list leaves it at once, and its delete waits ten
seconds for the notice's **Undo** before it is made
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)).
A second delete, leaving the page by the app's own navigation, hiding the
page and a sign-out through the app's own controls make a waiting delete
real sooner, while a reload or a closed tab inside the window can keep the
row. So each restore above that
deletes through the list is read back only once its window has run out or
its page has been left that way: inside the window the list and a search
read the row gone whether it is gone or not.

The failed-attempt record is written only by the attempt's `failed` and the
import's own record only by `confirmImport`, so an extraction left
unconfirmed leaves nothing behind — which is why the import journeys end by
reading Import History and the Transactions list and finding them unchanged,
all but journeys 46 and 53, which import on purpose and are put back by their
own rows above.
A row removed on the review step leaves nothing behind, the way an
unconfirmed extraction does. A backup file does not open an attempt at all:
that handle is opened for receipt images and for nothing else. The confirm
step is visited and left rather than avoided — journey 17 reads its summary —
and it writes nothing either: its progress bar and the *Importing 1 of 2...*
line under it are shown only while a write is running, and no run performs
one — journey 20 counts the bars on it and finds none. The wizard's
processing step and the camera dialog's status line are each no longer read
in passing: journey 20 records the former and journey 18 the latter, each
with an observer armed before the run starts, because each moves once and
leaves. The confirm step's figures are one line per currency now rather than
a single sum across them. The bulk currency switch journey 17 performs changes
rows on the review step only, which is memory until Import is pressed, and
Import never is.

Everything else is read-only. Every dialog is closed or **cancelled** — the
edit dialog in journey 5 opens on a real transaction and is left by Cancel,
never Save — and nothing else is created, edited, deleted or imported.
Journeys 68 to 77 and 79 to 124 are not in this table: they write freely, but
only into the local emulators, and the [teardown](#teardown) takes all of it
with them.
Journeys 58 to 67 are superseded and write nothing, because they are not run.

**Clear the recap's device state at the end**, from the page console:

```js
Object.keys(localStorage)
  .filter(k => k.startsWith('home-account.recap.'))
  .forEach(k => localStorage.removeItem(k));
```

Those are `home-account.recap.dismissed.<uid>` and
`home-account.recap.narrative.<uid>`. Both are per browser profile rather than
per account document, so they are not undone by switching the preference off:
a dismissal left behind opens the user's next real week already dismissed, and
a narrative left cached serves them the write-up this run paid for.

## Fixtures

The import journeys need a receipt, and a real one carries a real merchant, a
real card and a real day. The repo renders its own instead:

```bash
node docs/model-probe/render.mjs
```

One PNG per case lands in `docs/model-probe/receipts/`. They are derived and
gitignored (`docs/model-probe/.gitignore`), so none of them is ever
committed; the markup they come from is. Rendering borrows the Chromium the
screenshot harness already installed under `docs/ui-audit/tools`, so the
folder needs nothing of its own.

The journeys below use `receipts/jp.png`: a Japanese convenience-store
receipt printed **2026年8月14日**, total **¥538**. A past day read confidently
and graded high is exactly the case nothing flagged before this branch — the
row arrives dated August 14th, sure of itself, and used to be imported that
way without a word. `cropped.png` is the second case when one is wanted: the
same long receipt cut off mid-item, with no printed total, so the amount is
summed from the items and stamped with the review grade that fires the amount
flag.

`jp.png` prints its shop's address, so its row carries a location of its own;
the country-only chip needs a receipt with no address on it and does not
appear in this run.

**Feeding the dropzone.** The wizard needs a `File` on the dropzone's hidden
input. Two ways to put one there, both from the page console.

Serve the PNG over HTTP from a scratch folder outside the repo and fetch it —
this is what the first run used, and it is the better one. Any static server
will do provided it answers the dev origin with CORS (`Access-Control-Allow-
Origin`); a plain `python3 -m http.server` does not, so give it the header or
use a server that does.

```js
const blob = await (await fetch('http://127.0.0.1:8123/jp.png')).blob();
const file = new File([blob], 'jp.png', { type: 'image/png' });
const dt = new DataTransfer(); dt.items.add(file);
const input = document.querySelector('app-file-dropzone input[type=file]');
input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

Or paste the bytes, with `B64` from `base64 -i docs/model-probe/receipts/jp.png`
and `Uint8Array.from(atob(B64), c => c.charCodeAt(0))` in place of the blob.
It needs no server and it is the fallback rather than the default: a
megabyte-scale literal is slow through a console and can be truncated without
saying so.

Either way the dropzone reads `input.files` on `change`
(`FileDropzoneComponent.onFileSelect`), and `.png` is among the wizard's
accepted types, so this is the same path the file picker takes. Where the
browser can open a file directly, use it on that same input. Nothing here
writes to the repo — the fixture is gitignored and the scratch copy lives
outside it.

**A backup, for the JSON door.** Journey 13 wants a restored backup rather
than a receipt, and that is three rows of JSON — short enough to write by
hand, and never written into the repo. Put it beside `jp.png` in the scratch
folder the server above serves, as `backup.json`:

```json
{
  "transactions": [
    {
      "description": "Journey 13 dated row",
      "amount": 12.5,
      "currency": "USD",
      "type": "expense",
      "date": { "seconds": 1773576000, "nanoseconds": 0 }
    },
    {
      "description": "Journey 13 dateless row",
      "amount": 3.25,
      "currency": "USD",
      "type": "expense"
    },
    {
      "description": "Journey 13 categoryless row",
      "amount": 4.75,
      "currency": "USD",
      "type": "expense",
      "date": { "seconds": 1773576000, "nanoseconds": 0 }
    }
  ]
}
```

`{ seconds }` is the shape a stored date takes once a backup has been
through `JSON.stringify`: a Firestore Timestamp with no `toDate` left on it.
`1773576000` is noon UTC on 15 March 2026 — midday rather than midnight, so
the day it renders is the same in every zone within eleven hours of UTC,
where a midnight value renders as the 14th west of it. The second row
carries no `date` key at all, which is the case the door dates today and
marks assumed. None of the three names a `categoryId`, which is the door's
other case: the fallback category at the grade a default earns, rather than
the full one a category the backup named would keep. The third row is there
to make that count three — three rows, three chips, a header reading
*3 / 3* — and it is named for the case all three share.

The descriptions are deliberately things the account calls nothing: all
three rows go through the duplicate check against real history, and a match
would deselect the row it hit and could leave the step with nothing
selected.

Fetch it and put it on the same hidden input the PNG goes on. The picker takes
`.json` since
[ADR 0113](ADR/0113-the-wizards-picker-takes-a-backup-and-grades-the-category-it-defaulted.md),
so the backup enters by the door every other fixture uses:

```js
const blob = await (await fetch('http://127.0.0.1:8123/backup.json')).blob();
const file = new File([blob], 'backup.json', { type: 'application/json' });
const dt = new DataTransfer(); dt.items.add(file);
const input = document.querySelector('app-file-dropzone input[type=file]');
input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

**A CSV with a fraction, for journey 17.** Three rows: one in a currency that
stores no fraction, one whose fraction is finer than the cent, and one
smaller than the currency it will be switched into, written by hand beside
the others as `fraction.csv`:

```
Date,Type,Description,Amount,Currency
2026-03-15,expense,Journey 17 yen row,179.33,JPY
2026-03-15,expense,Journey 17 cent row,4.126,USD
2026-03-15,expense,Journey 17 sub-unit row,0.4,USD
```

The `Type` column is why all three rows read as expenses: with no such
column the sign decides, and these amounts are unsigned
([csv-format.md](csv-format.md)). The descriptions are things the account
calls nothing, for the reason the backup's are — and, on this file, for one
more: a description the category memory has never seen is what sends the
row to the provider, which is the call journey 17 is there to make. The
sub-unit row is smaller than the currency it will be switched into — forty
cents is nothing in yen — so the bulk switch on that journey has a figure to
round away to nothing.

```js
const blob = await (await fetch('http://127.0.0.1:8123/fraction.csv')).blob();
const file = new File([blob], 'fraction.csv', { type: 'text/csv' });
const dt = new DataTransfer(); dt.items.add(file);
const input = document.querySelector('app-file-dropzone input[type=file]');
input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

**A backup naming a category the account lacks, for journey 47.** Two rows,
one of each type, both naming a category id no account has — written beside
the others as `backup-47.json`:

```json
{
  "transactions": [
    {
      "description": "Journey 47 expense row",
      "amount": 6.5,
      "currency": "USD",
      "type": "expense",
      "categoryId": "e2e-47-no-such-category",
      "date": { "seconds": 1773576000, "nanoseconds": 0 }
    },
    {
      "description": "Journey 47 income row",
      "amount": 20,
      "currency": "USD",
      "type": "income",
      "categoryId": "e2e-47-no-such-category",
      "date": { "seconds": 1773576000, "nanoseconds": 0 }
    }
  ]
}
```

It goes in on the wizard's input exactly as `backup.json` does. The two types
are the point: each row should land on its **own** side's catch-all.

**A two-row CSV in the export's own shape, for journey 53.** Written after
journey 53's export, because two of its cells are copied from that file,
beside the others as `e2e-53.csv`:

```
Date,Type,Category,Description,Amount,Currency,Amount (Base),Note,Tags,Location,Period,Recurring
<today>,income,<an income category>,e2e-53 income,20,<base>,,,,,,
<today>,expense,<an expense category>,e2e-53 expense,3,<base>,,,"[""a; b""]",,,
```

The header is the export's first line, verbatim. `<today>` is today's date as
`YYYY-MM-DD`, so the list's default window shows both rows; `<base>` is the
account's base currency. Each `<… category>` is a **Category** cell copied
from a row of that type in the export — a name this account demonstrably holds,
in the language it exported in — and neither may be *Other* or *Other
Income*: an unmatched name lands on those, so a match there proves nothing.
The Tags cell is one tag containing the separator, in the JSON form the export
itself writes for such a tag ([csv-format.md](csv-format.md)), quoted and with
its quotes doubled. It goes on the data page's own hidden input:

```js
const blob = await (await fetch('http://127.0.0.1:8123/e2e-53.csv')).blob();
const file = new File([blob], 'e2e-53.csv', { type: 'text/csv' });
const dt = new DataTransfer(); dt.items.add(file);
const input = document.querySelector('app-data-management input[type=file]');
input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

## Emulator journeys

Journeys 68 to 77 need three accounts in two households. Alex owns *Chen
home*, where Sam is a member; Sam owns *Trip fund*, where Kai is a member, so
Sam switches between two. A row is private until its owner shares it, and a
household sees only the copies of the rows shared into it, never the rest of
a member's records. The journeys share and stop sharing rows, one at a time
and in bulk, online and offline; count shared rows, and never a private one,
toward the households' own budgets and goals; and remove, leave, dissolve and
erase memberships. They run against the local emulators, served at
**`http://localhost:4300`**, with the real invite callable and the two
household backstop triggers in the functions emulator and a mail server that
is not there
([ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md)).
Nothing they write leaves this machine, so none of it is in *What a run may
touch*: the writes are the journeys' to make, and they go with the emulators
at the end. [household.md](household.md) describes what they drive.

Journeys 79 and 80 use the same seed and touch no household. Journey 79 needs
Alex alone, and imports three rows into his account; journey 80 needs Alex
and Sam, in two tabs of one origin, and moves the session between them
([auth.md](auth.md) describes what it drives).

Journeys 81 to 124 use the same seed as Alex alone, 124 with an account of no
data made beside him, and drive the account's own
pages: the theme tokens and a category's colour, measured where they are
painted in both themes (81 and 82, whose last surface is Chen home's budget
dialog); the papercuts of
[ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)
(83); the dashboard's card menu (84); the links a reminder opens (85); the
shortcuts and the install offer (86); the removal sweep of
[ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)
(87); the folds of
[ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)
(88); the opaque row ids of
[ADR 0173](ADR/0173-a-new-rows-id-is-an-opaque-digest-and-names-neither-its-rule-nor-its-scan.md)
(89), whose third step reads the copy of a posting journey 90 shared into
Chen home; the salted postings, the stalled rules and the one read of
[ADR 0174](ADR/0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md)
(90), whose second step makes that share; Import History's lines of
[ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)
(91); the one tie rule of
[ADR 0176](ADR/0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md)
(92); the schedule bounds, the wizard's refusal and the cold catalog of
[ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)
(93 to 95); the Claude list of
[ADR 0177](ADR/0177-the-catalog-dates-its-vendors-and-adds-only-what-is-no-worse-than-the-default.md)
(96); the provider guards of
[ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md),
met by the page's own sign-out (97); and the unknown category, the saved key
and the filters of
[ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)
(98 to 100), whose reworded refusal journey 93 reads, and the resume after
the save it asks for; the datepickers, Material's words, the reports'
amounts and the account with no name of
[ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)
(101 to 103), the first of which also reads the bottom bar's dashboard tab;
the refund asked about at every door and the category that follows its
row's side of
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)
(104 to 108), three of them with
[a provider that answers from the page](#a-provider-that-answers-from-the-page);
and the date that stops at a currency sign, the shared file on the upload
area and the total flagged past an aside of
[ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)
(109 and 110); and the upload area's one control, its photos numbered among
the photos, the resting text, the names that tell items apart and the
reader's stop of
[ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)
(111 to 116), the last with a provider that answers from the page; and the
totals the device's parser reads by where their figures are printed, under a
discount, past round cash and beside an unmarked change, of
[ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)
(117), which stands in for the device as journey 110 does; and the dates,
the total printed with no currency mark, the asides and the receipt that
prints a code and no sign of
[ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)
(118), which stands in for it the same way; the review sentences that name
where a grade came from, of
[ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)
(119), which imports five rows and leaves the memory of them; and the sort
that collates in the account's language, the filter date that says why it is
refused, the open calendar that takes a new language and the budgets page that
follows a tab link while open, of
[ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)
(120), which imports three rows of its own; and the controls named by their
item or by what they act on, each holding the words it shows, of
[ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
and
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
(121), which writes three rows with receipts and two goals and imports two
rows; the still CSV, the slot a photo will land in and the measured chips of
[ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)
(122); the focus indicator inside every button, focus after a delete and the
quiet dashboard of ADR 0196, with the Undo of
[ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)
(123), which deletes rows through the list; and the headings one level apart
and the shared focus hand-off of
[ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
with the stylesheet that ships no spec-only rule of
[ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)
(124), which reads an account with no data as well.
[accessibility.md](accessibility.md), [dashboard.md](dashboard.md),
[reminders.md](reminders.md), [shortcuts.md](shortcuts.md),
[pwa.md](pwa.md), [receipt-import.md](receipt-import.md),
[share-import.md](share-import.md),
[import-fields.md](import-fields.md), [analytics.md](analytics.md),
[locale-formatting.md](locale-formatting.md), [dates.md](dates.md),
[recurring.md](recurring.md),
[household.md](household.md), [smart-search.md](smart-search.md),
[insights.md](insights.md), [goals.md](goals.md), [forecast.md](forecast.md),
[backup-restore.md](backup-restore.md),
[ai-models.md](ai-models.md), [auth.md](auth.md), [i18n.md](i18n.md),
[csv-format.md](csv-format.md), [data.md](data.md) and
[ui-overflow.md](ui-overflow.md) describe what they drive.

Journeys 87 to 96 build on one another's writes, 97 to 124 on the language
each one leaves, 107 on the records 105 and 106 write, 115 on the goal 113
writes, and 123 and 124 on the rows 121 writes, so 87 to 124 run in one
emulator session, in this order:

1. journey 87's steps 4 and 5, which queue a scan and fail its drain;
2. journey 88, which reads that drain's record in Import History;
3. **Clear Queue** on `/ai`'s Offline Queue card, which takes journey 87's
   failed entry, so that journey 90's `online` drains only its own;
4. journey 90, which shares a posting, writes two stalled rules and drains
   a scan of its own;
5. journey 89, which reads journey 90's share and queued entry;
6. journey 91, which reads journey 87's record in a third language;
7. journey 92, which counts what 88 and 90 wrote;
8. journey 93, which seeds a stalled rule of its own beside journey 90's
   two;
9. journey 94, and then a **reload**: it replaces two methods on the app's
   one Import History service, and only a page load puts them back;
10. journey 95, whose refreshed answer counts journey 90's rows, and which
    empties the category signal and wraps `exportAll` until the next page
    load;
11. journey 96, which starts by loading `/ai` directly, a full load, and
    ends by switching the language back to English;
12. journey 97, in English, which signs Alex out on `/ai` under a bring-up
    held in the page, and ends by signing him back in, a full load;
13. journey 98, which writes an expense and a rule in a category no catalog
    holds, switches the language to 日本語, and deletes both, and any row the
    rule posted, at its end;
14. journey 99, still in Japanese, which queues a scan of its own into the
    queue journey 89's cleanup emptied, drains it twice, and ends in English
    with its queue and its records cleared;
15. journey 100, which writes a goal, reads the filters in English and in
    Japanese, and ends by switching the language back to English;
16. journey 101, which puts Japanese on Alex past the rules, switches his
    language and date format live, and ends with both restored past the
    rules;
17. journey 102, which writes a yen row, reads the reports in Japanese and in
    Traditional Chinese, and ends in English with the row deleted;
18. journey 104, which arms a provider in the page, scans a refund into the
    form, cancels it, and ends with the arm gone;
19. journey 105, which arms it again, imports two rows through the camera
    with their photos refused in the page, reads the wizard's door without
    importing, and ends with the arm gone;
20. journey 106, with no provider, which hands over five rows, merges two
    of them, and imports three, the fourth left out as a duplicate;
21. journey 107, which reads the records journeys 105 and 106 wrote in three
    languages and ends in English;
22. journey 108, which arms the provider once more and queues a scan into
    the queue journey 99's cleanup emptied, drains it over an emptied
    category signal, and ends with the queue empty and the arm gone;
23. journey 109, which writes share-stash rows in the page and drains them
    onto the upload area, imports nothing, and ends in English;
24. journey 110, which hands the review card two readings built in the
    page, imports nothing, and ends in English;
25. journey 111, which drops a CSV on the upload area and removes it,
    imports nothing, and ends in English with the input's own `click()`
    back;
26. journey 112, which picks photos beside a CSV and reorders them,
    imports nothing, and ends in English;
27. journey 113, which writes a goal past the rules, reads it in four
    palettes and three languages, and ends in English and light, with high
    contrast off;
28. journey 114, which writes a rule past the rules, due in five days, and
    reads the forecast in four palettes, ending the same way;
29. journey 115, which imports two rows from a CSV, writes a row past the
    rules, saves a search and leaves one recent, opens journey 113's goal
    and cancels it, and ends in English;
30. journey 116, which switches the language to 日本語, arms the provider,
    reads a receipt on the review card and in the form without importing or
    saving, and ends in English with the arm gone;
31. journey 117, which reads seven receipts on the review card through
    journey 110's stand-in for the device, switches the language to 日本語 and
    繁體中文 and back, imports nothing, and ends in English;
32. journey 118, which reads nine receipts on the review card through the
    same stand-in, switches the language to 日本語 and 繁體中文 and back,
    imports nothing, and ends in English;
33. journey 119, which imports two rows from a CSV and then reads a second
    file and a backup without importing them, switches the language to 日本語
    and 繁體中文 and back, and ends in English with two rows and their
    category memory written;
34. journey 120, which imports three rows for the sort, switches the
    language the same way with a sort standing and with a calendar open,
    leaves From holding text that is no date and then leaves the page, and
    ends in English;
35. journey 121, which writes three rows with receipts through the page's
    own service, makes two goals and links a row to one, imports two rows
    from a CSV, opens a recurring rule's dialog and a household budget's and
    cancels both, switches the language to 日本語 and 繁體中文 and back, and
    ends in English;
36. journey 122, which picks photos beside a CSV and drags them, imports
    nothing, and ends in English and light with the palette classes put
    back;
37. journey 123, which deletes journey 121's three rows with receipts and
    two seeded rows through the list, brings one of each back with Undo,
    pins a stored answer and unpins it, signs Alex out inside an Undo
    window and in again, and ends with Firestore shut down under the
    dashboard and a reload;
38. journey 124, which reads the headings as Alex and as an account with no
    data, moves a dashboard card and resets the layout, and ends with Alex
    signed in again;
39. journey 103, **last**, which empties Alex's name and types one in, and
    whose visit to the household page rewrites his member document there,
    and ends with both restored.

A run of journeys 93 to 96 alone first re-runs the steps of 87, 88 and 90
they rest on, as regressions, in this order: journey 87's steps 4 and 5,
journey 88's step 2, and journey 90's steps 3 to 5. The first run of
journeys 93 to 96, on 2026-10-12, was one: it read the drain fail as
before, `retryCount` 1 and `lastError` `'AI_CLOUD_UNAVAILABLE'`, and the
history card read *No AI provider configured* with no *Cloud* chip. That
drain is also the one browser reading of ADR 0178's provider wait: a venue
with no key brings up no provider, so the wait ends when the key read finds
none, and the drain fails as it did. A keyed account's wait needs a key, and
stays in the specs: `offline-queue-processor.service.smoke.spec.ts`, *a
drain whose providers are not up leaves the scan pending, its retries
unspent*, and the cases under *cloud provider readiness* in
`ai-strategy.service.spec.ts`.

That first run drove every step in a hidden pane, read each by state and
took no shots; the shots journeys 93 to 96 name are for a run with the pane
in view. Its console ended with two new `error`-level entries: journey 93's
*Backup restore skipped rows*, by design, and a *400 (Bad Request)* whose
request had left the network log by the time it was read. So count the
entries at the end of each journey, as check 3 of
[Before every run](#before-every-run) counts them across a reload, and a
new one has a journey to belong to.

The second run, the same day, counted them so, and placed the 400. Its two
*Failed to load resource: 400* lines came at the start, before the session
record was written, and none came during the journeys: the origin still
held the session of the emulators' previous run, and the restarted Auth
emulator refused it. They are the venue's, not the app's. That run took the
shots the journeys below name: `87-queued-offline`, `93-resume-refused-en`,
`93-resume-refused-ja`, `93-edit-day-unset`, `94-not-started-en`,
`94-refused-after-rows-ja`, `94-whole-import-card-fixed`, `95-cold-refresh`
and `96-claude-list`. Like every run's, they are kept out of the repo
([Evidence](#evidence)).

The tree the second run drove was not the final one. It found two defects,
journey 94's card and journey 95's category names, and both were fixed after
it, as were the findings of the branch review. A third run, partial, on
2026-10-14, re-checked what those fixes changed, on the final tree: journey
95's steps 1 to 3 in Japanese, journey 94's steps 1 and 2, and journey 93's
edit, with the shots `95-cold-refresh-unknown-ja`,
`94-refused-after-rows-ja-r3` and `93-edit-day-unset-r3`. Every step it ran
passed, and it found no further defect.

Journeys 97 to 124 rest on none of the earlier journeys' writes, though 107
reads the records 105 and 106 write, 115 the goal 113 writes, and 123 the
rows 121 writes, as 124 does the two-image row 123 brings back; 123's pin
reads a stored answer journeys 92 and 95 leave, and a run without them
writes one as journey 92's step 4 does. A run of them alone starts from a
fresh seed, in English, and journey 99's Sync Now
then drains the one scan it queued; journey 108 then finds the queue as
journey 99's cleanup leaves it, empty.

The first run of journeys 97 to 100, on 2026-10-19, drove the branch that
added them in this venue, served from that branch's own checkout. It did
not keep the order above. It began, as regressions, with journey 87's steps
4 and 5 and journey 88's steps 1 and 2. It then ran journey 93's steps 1 to
3, journey 98 in the Japanese that step 3 left, journey 93's steps 4 to 7,
with step 6 new, and journeys 97, 99 and 100. The rest of the regressions
came after them: journey 96's step 1, journey 94's step 1, the bounds
journey 83's step 1 names on `/transactions`'s filters (1 May 2026 to 31
December 2027), not its year view, and journey 80's swap to Sam and back.
Every step it ran passed. Its branch probe (check 1) found
`aiPage.keySaveFailed`, and journey 93's reworded refusal, in the served
catalog, and the page's resource list held no vendor host. The pane was
hidden throughout, so, like the first run of journeys 93 to 96, it read
each step by state, from the page's signals and DOM and past the rules, and
kept those readings rather than shots. The shots journeys 93 and 97 to
100 name were owed, and the second run below took them: its pane was
hidden too, but its screenshots worked.

It found four defects. Three are older than the branch, and the branch's
own *All* options exposed the fourth. Each was fixed in a commit of its own
whose spec failed first, and each fix was re-checked in the same venue:

- *fix(ui): Sync Now cannot be pressed twice into one sync*. A double press
  of Sync Now ran one sync and raised *Queue synced successfully* twice. It
  was met in the run's sweep of `/ai`, on journey 87's failed entry, at the
  Clear Queue the run order asks for, which that run made between journeys
  88 and 93. Journey 99's step 4 now reads it, and the re-check after the
  fix pressed it on journey 99's failed entry.
- *fix: the data page loads the category catalog its CSV export and import
  read*. `/data` never loaded the category catalog, so its CSV export named
  every row's category unknown and its CSV import counted every row
  unmatched. Journey 98 met it, at its step 6.
- *fix(ui): a compact filter field's label rests inside its box*. The
  resting label of every empty compact filter field sat 9px below its box's
  centre. The run's sweep of the filter panel met it, and journey 100's
  step 4 reads it.
- *fix(ui): a floated select label is not cut short by the room kept for its
  arrow*. Floated *Category* and *Currency* were cut mid-word in the narrow
  filter selects, once the *All* options floated every label. The run met
  it after the other three fixes were re-checked, in a diagnostic screenshot
  of journey 100's step-1 panel taken before teardown and not kept, and a
  measure of each label confirmed it: 64px of text in a 53px label. Journey
  100's step 1, which then read only each select's label, value and float,
  now reads it by each label's scroll width.

The second run, the same day, drove the branch with those four fixes in,
in the same venue, served from the same checkout, and its pre-flight passed
checks 1 to 8. The pane was hidden but its screenshots worked, so it read
each step by state, as the first run did, and also took the shots the
steps it ran name: `80-reloaded-as-sam`, `80-signed-out`,
`80-dashboard-as-alex`, `83-year-bounds`, `83-totals-retry`,
`87-queued-offline`, `88-category-tie`, `94-not-started-en`,
`96-claude-list`, `93-resume-refused-en`, `93-resume-refused-ja`,
`93-edit-day-unset`, `93-resumed-after-save`, `97-signed-out`,
`98-legend-unknown-ja`, `98-recurring-unknown-ja`,
`98-breakdown-unknown-ja`, `98-csv-preview-ja`,
`99-history-no-provider-ja`, `99-key-save-refused-ja`,
`99-key-save-refused-en`, `100-filters-all-en`, `100-filters-375` and
`100-filters-all-ja`. Like every run's, they are kept out of the repo
([Evidence](#evidence)).

It ran, as regressions, journey 80's steps 1 to 3, journey 83's steps 1
and 2, journey 87's steps 4 and 5, journey 88's steps 1 and 2, journey 94's
step 1 and journey 96's step 1. After a clip sweep of the app's layout,
in English, it ran journey 93 whole, all seven steps, and then journeys 97,
98 and 99. Journey 100 ran once the filter-date fix below was in the served
tree, so its steps were read on the fixed grid. Last came a wrap sweep, in
Japanese, Traditional Chinese and English. Every step passed. It ran none
of journeys 89 to 92 or 95, nor the Clear Queue the order asks for after
journey 88, so journey 99 found journey 87's failed entry still queued and
cleared it first (its step 1). It made the readings the first run had left
owed: journey 98's preview of the orphan's row on the fixed tree, journey
99's held drain read twice, and journey 100's *From* and *To* at rest after
Clear all. And it traced journey 97's second load to where it starts (its
step 1).

The clip sweep read `/ai`, `/dashboard`, `/reports`, the Recurring tab and
`/transactions` at 1280 and 375px, in English. The wrap sweep, after
journey 100, read those pages, `/data`, Import History, the Household page
and Settings in Japanese at 1280 and 375px, with the clip detector beside
it; `/ai`, `/data` and the main pages in Traditional Chinese at 375px; and
`/data` and `/ai` in English at 375 and 320px. Each detector was first
validated on a known positive: the clip detector on the filter dates, the
wrap detector on the preview dates. The run found three defects and
confirmed a fourth that a review named, each older than the branch, and
each bullet below says where. Each fix is
a commit of its own whose spec failed first, and each was re-measured on
the served bundle: the filter grid from 320 to 1920px at the default font
scale and from 320 to 1440px at Extra large (1.3); the data page's preview
and buttons, and `/ai`'s, at 320 and 375px in all three languages at
scales 1, 1.15 and 1.3; and the desktop table at each scale, in
Traditional Chinese at 1280px, whose dates are the Japanese strings, and in
English at 1024px; the Japanese read at 1280px was the one that confirmed
the defect, before the fix. Nothing was
cut and nothing overflowed. Where a Smart Import label still took two
lines, in English at 320px at Extra large and in Japanese at the two
larger scales, its button grew to hold it.

- *fix(ui): a filter date is not cut short by its calendar button*. The
  filter panel's *From* and *To* cut their dates: at 1024px a 40px input
  showed `10/31` of an 86px date, and at 1280 and 375px a date lost 3px and
  2px. The grid's tracks were set by the viewport, two, three or six of
  them, and the compact rule put back the 12px of end padding Material
  drops beside the calendar button. The clip sweep met it, and journey
  100's step 1 records it.
- *fix(ui): an import preview date stays on one line in every language*.
  The data page's CSV preview held each date in a 90px box, and
  2026年10月17日 broke before its 日 onto a second line in every row.
  Journey 98 met it, at its step 6.
- *fix(ui): a button grows with a wrapped label instead of painting past
  its outline*. A Material text-label button squeezed by a narrow row kept
  its fixed 40px, and its wrapped label painted above and below the pill:
  on `/data` at 375px *履歴を見る* took three lines in a 99px button, and on
  `/ai` a provider card's and the Offline Queue card's labels took two, the
  same defect in a second place. The wrap sweep met both.
- *fix(ui): a transaction's date stays on one line in the desktop table*.
  The desktop table's date column let a Japanese date such as 10月11日
  break onto a second line at the Large (1.15) and Extra large (1.3) font
  scales. The review of the preview date's fix named it, the same defect in
  another place, and the venue confirmed it.

Two findings were left as they were, and the branch for #500 has since
closed both. Every datepicker formatted, parsed and labelled its dates in the
browser's language, not the account's: its date adapter took its locale once,
at boot, from the browser, and no `MatDatepickerIntl` was provided, so on a
Japanese account in an English browser the pickers showed month-first dates
and English names. That was older than the branch and reached every
datepicker in the app, so it was left for a follow-up (ADR 0180's *Known
gaps*). [ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)
closes it, and journey 101 reads it. And the bottom navigation's
ダッシュボード, bold while active, wrapped at `appFitText`'s 12px floor, which
was G3 as written ([ui-overflow.md](ui-overflow.md)): the tab now reads the
catalog's short word, *ホーム* in Japanese, which fits, and journey 101's
step 9 reads it at a real 375px.

Two hidden-pane traps cost it a second read, and neither is the app's. A
first read after a resize or a font-scale change can catch a layout that
has not settled, so read twice and keep the reading that holds. And a
first read of a fitted label can come before it has settled: the bottom
navigation's ダッシュボード first read as one line, and then, once the item
was bold as the active one, as the two lines a screenshot already showed.
Where a read and a screenshot disagree, read again
([Panes and viewports](#panes-and-viewports)).

[ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md)'s
*What the browser run found* records the first run, and
[ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)'s
*What the browser runs found* records both.

The first run of journeys 101 to 103, on 2026-10-21, drove the branch for
#500 and #441 in this venue, served from that branch's own checkout, with the
emulators started without the functions emulator: the checkout has no
`functions/.secret.local`, and none of the three calls a function. Its
pre-flight passed. The server's working directory was the branch's, no script
the page loaded named `home-accounter`, and the served catalogs held check
1's probe. The browser reported `en-US`, the machine's zone was Asia/Taipei,
and the pane was 1024×768, with 375px and 320px by emulation. It read each
step by state, from the page's signals and DOM and past the rules, and kept
those readings rather than shots, so the shots the three journeys name are
for a run that takes them. Every step passed.

It ran, as regressions, journey 68's step 1 as Sam, the surfaces of journey 77
this branch touches (the household plans dialogs, read with the parse error
and without it, at 1024px in the light theme and at 320px in both), and
journeys 80, 83,
84, 85, 87, 88, 93 and 100. They held, bar two steps: journey 85's step 2,
whose live region ended on the wrong sentence, and journey 87's step 3, which
the pane could not judge. Both are noted in those journeys below. A sweep of
the main pages in Japanese, Traditional Chinese and English at 1024px and
375px, and of every dialog that holds a date, found no page scrolling
sideways and no clipped text but the screen-reader-only deltas and the recent
transactions' chip row, which is a scroller by design. It found three
defects, each older than the branch. Each was fixed in a commit of its own
whose spec failed first, and each fix was re-checked in the same venue
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)'s
*What the browser runs found* records them):

- *fix(ui): the dashboard leaves no gap for a banner or recap it is not
  showing*. The empty banner and recap hosts each took the dashboard's 24px
  flex gap, a 48px blank band above the summary cards at every width.
- *fix(a11y): a bill link that falls back to the rules says why once the
  rules are open*. Journey 85's step 2 met it, on a full load.
- *fix(ui): a budget's name and amounts wrap on the dashboard instead of
  being cut*, with *test: fail the build on Tailwind's truncate utility, which
  the truncation check could not see*. At 1024px the Budget Progress card cut
  *Food & Dining* to *Food & Dini…* with a utility the truncation gate could
  not see.

Two pane traps cost a second read, and neither is the app's. After an emulated
resize the Material `BreakpointObserver` sometimes heard no `matchMedia`
change: 320px to 1024px kept the phone layout while `matchMedia` said desktop,
and 1024px to 320px kept the sidebar's 256px. A reload at the size lays the
page out right. And a screenshot under emulation can show a stale frame or one
from the middle of a transition, so the DOM read is the evidence
([Panes and viewports](#panes-and-viewports)).

The first run of journeys 104 to 108, on 2026-10-27, drove the branch for
#464 in this venue, served from that branch's own checkout, with the
emulators started without the functions emulator, since none of the five
calls a function. Its pre-flight passed. The server's working directory was
the branch's, the loaded scripts named `demo-home-account` and never
`home-accounter`, the served catalog held check 1's probe, and the origin
held nothing but this project's own keys from an earlier run. Alex was
signed in by the local-storage write of
[Signing in a seeded account](#signing-in-a-seeded-account), his welcome
skipped. The browser reported `en-US`, and the pane was 1024×768 and hidden,
with 375px by emulation. Real clicks were made at the pane's own width — the
form's type toggle in journey 104 and the camera's **Process with AI** in
journey 105 — and a real Tab key in journey 79's step 5; every other press
was the element's own `click()` from the console. A reading at 375px was a
read only. It read each step by state, from the page's signals and DOM and
past the rules, and kept those readings rather than shots, so the shots the
five journeys name are for a run that takes them. Every arming brought
Gemini up alone, with vision, and every vendor read was `[]`.

It ran, as regressions, journey 79 whole, its step 7 as it now reads,
journey 87's steps 4 and 5, journey 88's step 2, journey 91's steps 1 to 3,
journey 94's steps 1 and 2, journey 99's steps 1 to 3 — in English, not the
Japanese its text names — and journey 102's step 1. They held. Journey 79's
import wrote its record with `typesFlagged` 2 and `typesFlipped` 1 and sent
one `receipt_confirm`, `{ path: 'camera', engine: 'none', type_flagged:
'several', type_flipped: 'one' }`; with journey 91's steps the run read that
record's two new tiles, *要確認の種類* 2 and *変更した種類* 1 in Japanese and
*需確認類型* 2 and *已變更類型* 1 in Traditional Chinese. Journeys 104 to 108
followed, in that order, and their steps held; the defects below were met
on the way. It did not run journey 107's step 2 on the records of journeys
105 and 106: the type tiles' labels were read on journey 79's. A sweep then
read the form at the Extra large font scale, `--app-font-scale` 1.3 set
inline: its two segments, 159 and 160px, kept their labels on one line
inside a 492px content box that scrolled nowhere. And it read the camera
dialog at 375px, 356px wide with its content 356px and every button label
on one line. It found four
defects, each fixed after it in a commit whose spec failed first; the second
run, below, re-checked each of them in the venue
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)'s
*What the browser runs found* records them):

- *fix(ui): the import wizard waits for its own run before saying it found
  nothing*. Offline, the processing step read *No Transactions Found* with
  **Try Again** while the photo was still being written to the queue, before
  the queued card replaced it: the service queues the photos before it marks
  itself processing. Journeys 87 and 99 met it, and journey 87's step 4
  reads it. The same fix keeps **Process with AI** disabled until the run
  ends, so a second press cannot queue the photos twice; the wizard's spec
  holds that, and the third check below read it.
- *fix(ui): the camera dialog keeps its content inside the dialog on a
  tablet or desktop*. At 1024px the dialog's content scrolled sideways, 548px
  of it in a 500px box: a `min-width` of 500px stood inside a 500px dialog
  that pads its content 24px a side. Journey 105's step 1 met it, and reads
  it.
- *fix(import): a refund is never a duplicate of the purchase it returns*.
  The duplicate check's exact branch compared the day, the amount and the
  description, and not the type, so journey 106's doubted purchase, an
  expense of 6.40, was left out as an exact duplicate of journey 79's
  flipped row, an income of 6.40 the same day. Journey 106's step 5 says
  what the fixed check matches instead.
- A scan that moved the form's type back said *Category set back to* the
  held category and then filled the one it read. A review had named it from
  the code, and the run confirmed it after journey 108, driving the form's
  own handler as journey 79's step 7 does, over a category set first. The
  commit that made the sentence,
  *fix(ui): a type change says when it clears the form's category, and the
  way back brings it back*, now lets such a scan end the hold silently.

Three pane traps cost a second read, and none is the app's. A dialog opened
in the hidden pane stayed at its opening `scale(0.8)` — journey 79's toggle
group read 256px wide — until a screenshot made the pane paint, and then read
320px. `document.getAnimations().forEach(a => a.finish())` throws on an
animation that never ends, so finish each one in a `try`. And a flush of a
dialog's host before its form has built its group throws the forms
package's `NG01052` in the console evaluation, which the page itself never
meets: flush the dialog once the form is there. The `BreakpointObserver`
trap above came back too: journey 79's card read 34px wide at 375px until a
reload at the size.

The second run of journeys 104 to 108, the same day, drove the branch with
the four fixes in, before **Process with AI** was held disabled through a
run, in the same venue, served from the same checkout, after the same
pre-flight, and Alex was signed in the same way. The pane was 1024×768 and
hidden again, so it read each step by state, as the first run did. It ran
journey 79's steps 1, 2, 4 and 6 and journey 87's steps 4 and 5 as
regressions, then journeys 104 to 108 but for journey 104's steps 3 and 5,
journey 105's step 4 and journey 107's step 2, and they held. No run has yet
run journey 107's step 2 on these two cards. Each fix was
checked again. With the queue write held open from the page, as journey
87's step 4 now says, the processing step showed the processing card at 0%
and never *No Transactions Found*, and the offline card followed the
release. Journey 105's camera dialog read `[500, 500]` at 1024, with no
scrollbar. Journey 106's doubted purchase was a `likely` duplicate of
journey 105's mug, the same day, amount and side, and not an `exact` one of
journey 79's income row, so journey 106's written figures held. And in
journey 104, after a refund scan had cleared *Groceries*, a purchase scan
naming *Restaurants* filed an expense on `food_restaurants` and announced
only *Receipt scanned successfully*, with no *Category set back to*. The
run found no new defect.

A third check, the same day, drove journey 87's step 4 on the branch with
**Process with AI** held disabled through a run, before the dropzone fix
below, after the same pre-flight on fresh emulators, the server's checkout
checked again. With the write held, the step read `[true, false]`, and the wizard
reported its own run in flight while the service was not yet processing.
Back on the upload step, with the photo still picked, **Process with AI**
was disabled, and a real press left the held write's call count at one. On
the release the queue held one entry and the step ended on the offline card.
It found a fifth defect, older than the branch, fixed in
*fix(ui): a photo queued offline leaves the import dropzone, so a later
Process cannot queue it again*: after the queue, the dropzone still listed
the queued photo, which the wizard had dropped from its own selection, and
re-sent it with the next pick. Removing the newly picked photo, from the
page, left the queued one alone in the wizard's selection, with **Process with AI**
enabled, and a real press queued `e2e-87-receipt.png` a second time under a
new id and row seed. One press in this check found the app online again
after a load and met the no-provider card instead of the queue: send
`offline` right before the press.

A fourth check, the same day, drove journey 87's steps 4 and 5 as they now
read, on the branch's code with every fix in but one later guard, which the
dropzone's spec alone holds (a kept document that shares a forgotten photo's
name no longer keeps that photo's preview alive), after the same pre-flight
on fresh emulators. With the write held, the step read `[true,
false]`; on **Upload**, **Process with AI** was disabled with the photo
listed in both lists, and a real press left the call count at one. A second
image picked while the write was held joined both lists and the preview
tiles, and the **Processing** header opened again. On the release the queue
held `e2e-87-receipt.png` alone, `'pending'` with `retryCount` 0 and a
32-character `rowSeed`, the offline card showed **Done** and
**Back**, and the mid-write photo stood alone in both lists and the tiles,
both of its previews still loading. After **Back**, **Remove** on its row
emptied both lists and the dropzone showed its empty state; a new pick held
only `e2e-87-second.png`, and the queue still held one entry. Step 5's drain
failed the entry with `AI_CLOUD_UNAVAILABLE`. It found no new defect.

The first run of journeys 109 and 110, on 2026-10-30, drove the branch for
#515, #516 and #518 in this venue, served from that branch's own checkout,
with the emulators started without the functions emulator, since neither
calls a function. Its pre-flight passed: the server's working directory was
the branch's, the bundle named `demo-home-account` alone, and the served
catalog held check 1's probe. Alex was signed in by the local-storage
write, his welcome skipped; the browser reported `en-US`, and the pane was
1024×768 and hidden, so every read was flushed first. It ran, as
regressions, journey 79's steps 1 to 5, journey 83's step 4 — and the
reused wizard, sent to `?source=share&error=1` too, said the lost share
once and drained once — journey 87's steps 4 and 5, journey 88's step 6
and journey 105's step 3, and they held. Journeys 109 and 110 followed and
held, and a sweep of the upload step and the review card at 1280 and 375px,
in three languages and both themes, found nothing scrolling sideways,
clipped, wrapped or off screen. It met nine defects, all older than the
branch, and the specs written for two of them met two more; each was fixed
on the branch in a commit whose spec failed first. A re-check on
2026-10-31, after a fresh pre-flight in the same venue, read each fix,
Import History's size chip through its formatter alone, took no shots and
met no new defect
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)'s
*What the browser runs found* records them). It read journey 109's step 7
and the Japanese and Traditional Chinese passes of 109's steps 5 and 6 and
of 110's step 1 with evaluations of its own. Neither read the third
element of 110's steps 2 and 3, the card's amount in 110's step 2, or
`sameFiles` and Process in 109's steps 3 and 6, which follow from the code;
the second run was the first to run them as written. The first run took the
shots the two journeys name, and `109-same-name-after-remove` beside them.

The second run, on 2026-10-31, drove the final tree after a fresh pre-flight
in the same venue, the pane hidden again. The same regressions held, journey
87's step 4 removing the mid-run photo by its new name, *Remove file 1
(e2e-87-midrun.png)*, and Import History's size chip, which the re-check had
read only through its formatter, read rendered: *112 B*, *112 バイト* and
*112 位元組*. Journeys 109 and 110 ran as written here, every step of both
held, the readings no earlier run had taken in that form included, and the
sweep's re-measures found nothing. It met no defect, and took the shots the
regressions and the two journeys name. Two of its screenshots showed part
of the page still dark after a switch to light while the computed colours
were light; a repaint drew them right, so a screenshot taken straight after
a theme switch in a hidden pane is read again before it is believed.

Since the second run, journey 110's step 2 prints its date year last, which
tells the two parsers apart where the day's date printed year first did not,
and its Pass reads `dateFlag` `true`; and journey 109's step 7 row puts its
remove button under the name after the arrows, in the order Tab reaches
them. The third run, on 2026-10-31, drove both on the final tree after a
fresh pre-flight, and both held as written, with every other step of 110. It
also drained a share over a run's own card (a header-only CSV, *No
Transactions Found*): the stepper went back to the upload step with both
files listed and selected, and the stash read empty. It met no defect, and
took `110-priced-line-r3` and `109-step7-375-r3`.

The first run of journeys 111 to 116, on 2026-11-03 and 2026-11-04, drove
the branch for #531 to #534, #536 and #537, with every change for those six
in and none of the fixes below, in this venue, served from that branch's own
checkout, with the emulators started without the functions emulator, since
none of the six calls a function. Its pre-flight passed: the server's
working directory was the branch's, the bundle named `demo-home-account`
alone, and the served catalog held check 1's probe. Alex was signed in by
the IndexedDB write of
[Signing in a seeded account](#signing-in-a-seeded-account), his welcome
skipped. The browser reported `en-US`, and the pane was 1024×768 and hidden,
with 375px and 1280px by emulation for reads only; real clicks, real keys
and one real drag were made at the pane's own width, and every read was
flushed first. It ran, as regressions, journey 79's step 5, journey 87's
step 4, journey 88's step 6, journey 100 whole and journey 109's steps 1 to
3, 6 and 7, each under the upload area's names as they now read, and then
the Clear Queue the run order asks for, journey 87's step 4 having left its
entry. They held. Journeys 111 to 116 followed and held: the goal card's
resting lines and the forecast's read 6.82 in light and 7.27 in dark, 9.30
and 13.86 under high contrast, and the Goals hint 6.93, 7.94, 9.45 and
15.13; journey 116's arming brought Gemini up alone, with vision, and its
vendor read was `[]`. A sweep then read the empty upload step, a mixed pick,
the review card with every field open, Settings, the budget dialog, the AI
page, the Goals tab, the forecast, the filters' search suggestions and the
receipt manager at 1280 and 375px, in three languages, in light and with a
dark pass, each detector first validated on a forced positive. Its
detectors found nothing scrolling sideways, and no name missing or bare but
one. It met five defects, all older than the branch, and each was fixed on
the branch in a commit whose spec failed first
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
*What the browser runs found* records them):

- *fix(a11y): the transaction filter toggle says it opens the filters and
  whether they are open*. The toggle beside the period was named by its
  badge alone, *2* for this month's two dates, and by nothing once no
  filter was set, and it carried no `aria-expanded`; `icon-labels:check`
  took the badge's text for a name. Journey 115's step 9 reads it.
- *fix(a11y): keyboard focus stays with a photo moved to either end of the
  list*. A move that left a photo at the top or the bottom disabled the
  arrow pressed, and focus fell to the page; with two photos every move
  ends at an end. Journey 112's step 3 reads it.
- *fix(ui): the budget dialog's period and start date stack on a phone, so
  the start date's label is whole*. At 375px *Start Date (Optional)* ran
  32px under the calendar button and read *Start Date (Op*, and its
  Japanese and Traditional Chinese labels ran under it too.
- *fix(ui): the split field's hint fits its box*. The review card's split
  field showed *Amount for the r* of a 166px placeholder in a 112px box, in
  English.
- *fix(ui): the tags field's hint fits its input in every language*. The
  filter panel's tags placeholder measured 175px in English and 285px in
  Japanese against a 150px input: a measure only, since the focused state
  it shows in was never painted in the hidden pane.

It left two findings as they were, and the branch has since closed the
first. axe's best-practice `heading-order` fired on the empty upload step,
whose title was an `h3` under the page's `h1`, which the zone's
`role="button"` used to hide, and on a mixed pick, whose photo previews were
headed by an `h3` the same way, which is older than the branch; the rule is
outside the gate's WCAG rules. Both headings are `h2`s now, and the wizard's
spec reads the step's heading order, empty and with photos picked. And
Settings wraps the account's address at 375px, which is the stylesheet's
`overflow-wrap: anywhere`, by design. Its console held no error the app
raised: the one new error-level entry came from a probe of the run's own,
and over the sweep, where the development build's injection-context
warnings filled the console past what it keeps, a hook on `console.error`,
`onerror` and `unhandledrejection` over a second pass caught none.

Four pane traps cost it a read, and none is the app's. A real click in the
hidden pane turned the page visible and brought it back online before
journey 87's press, which met the no-provider card; that step now says how
to press. `setHighContrast` put `.high-contrast` on the root only once the
app's root was flushed, and a flush in the same evaluation as `setTheme`
left the forecast's chart in the other theme's colours
([Switching the theme](#switching-the-theme)). And a walk of Browse's child
nodes read the development build's comments as the word *container*. The
sweep met two more: a dialog that was closing kept `aria-hidden` on
`app-root`, which axe then reported on the next page as an
`aria-hidden-focus`, and a scripted `focus()` set no `mat-focused`, so the
tags hint was measured and not painted. A real drag on a photo's handle did
reorder the list in the hidden pane, so journey 112 drags it for real
([In a hidden pane](#in-a-hidden-pane)). It kept its readings, and took a
shot of each surface the six journeys name.

The second run of journeys 111 to 116, on 2026-11-05, drove the branch with
the first run's fixes in and none of its own, in the same venue, served from
the branch's own checkout, with the emulators again started without the
functions emulator. Its pre-flight passed as the first run's did, but the
origin still held the first run's session, so the first load logged one 400
from the token endpoint before the origin was cleaned, and no step added
another ([Pre-flight](#pre-flight) now says so). Alex was signed in by the
same IndexedDB write, his welcome skipped. The browser reported `en-US`,
and the pane was 1024×768 and hidden, with 375px and 1280px by emulation for
reads only; real clicks and keys were made at the pane's own width, and
every read was flushed first. It ran the same regressions and the Clear
Queue after them, and they held. Journeys 111 to 116 followed, as this
document then read them, and held but for one step: journey 116's step 3
read one provider request where its Pass read two, because the answer the
step pushes names its category and the categoriser is then asked nothing;
the Pass now reads one and says why. Journey 112's step 3 and journey 115's
step 9 read the first run's fixes for the first time, and held, and the
painted ratios of journeys 113 and 114, all twenty-two, equalled the first
run's. It then re-read the first run's five findings where they were met,
in three languages, and each held fixed; and a sweep at 1280 and 375px, in
English and Japanese, read the empty upload step, Settings, the AI page,
the Goals tab and the forecast. It also read, in three languages, the
budget dialog at the largest text size at 1024 and 1280px, and at 1024px
the dialogs of two rows with no description, written past the rules and
deleted after. It met seven defects, one in this document, one the
branch's own and five older than the branch, and three findings older than
the branch that it recorded as observations, not defects; each but the
document's was fixed on the branch with a spec that failed first
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
*What the browser runs found* records them):

- *fix(a11y): keyboard focus stays on the file list when a file is removed,
  and on Browse once none is left*. A remove took its own focus out with
  its row, and focus fell to the page: after a real click on a remove in
  journeys 87 and 109 and on the only file's in journey 111, and after a
  real Enter on a photo's. Journey 111's step 3 and journey 112's step 4
  read it.
- *fix(ui): the search suggestions never scroll sideways, and each remove's
  touch target stays on its own row*. The filter panel's search suggestions
  measured 690px wide in a 686px box and drew a scrollbar under the last
  row: each remove's 48px touch target reached 4px past its 40px button on
  every side. The first run's shot of the panel shows the same bar, which its
  sweep did not report. Journey 115's step 6 reads it.
- *fix(a11y): keyboard focus lands on the filter toggle after Clear all,
  and back on Save search when the save-search box closes*, and
  *fix(transactions): the save-search box takes focus as it opens, its
  suggested name selected, and closes on Escape*. Focus fell to the page
  after **Clear all**, which goes with the last filter, and after Enter
  closed the save-search box, which had opened without focus; it fell the
  same way after the box's Save and Cancel, and after a suggestion applied
  from the keyboard. The box also closes on Escape now, and a second press
  of the bookmark button, which always closed it, now closes it as Cancel
  does, since a WebKit tap focuses nothing and would leave focus in the box
  it takes away. Journey 115's steps 6 and 9 read it.
- *fix(a11y): a screen reader hears the keep-date and currency-offer
  reasons once, and their tooltips show the whole name*. The keep button's
  tooltip read the not-today sentences alone, the start of its name, so the
  CDK described the button by them and a screen reader heard them twice,
  and the currency offer did the same. Journey 116's step 3 reads it.
- *fix(a11y): every dialog has the dialog role, and the app's dialog
  options keep Material's other defaults*. No dialog carried
  `role="dialog"` or `aria-modal`: the app's dialog options named the
  width, the max width and two focus settings, and Material spreads them in
  place of its own defaults, not over them. Journey 115's step 7 reads it.
- *fix(a11y): a dialog is named by its title alone, its close button beside
  the title and not in it*. Every dialog drawn with the shared header was
  named by its title and *Close*, the note dialog *Note Close*, because the
  close button sat inside the title Material names the dialog by. Journey
  115's step 7 reads it.
- *fix(ui): the budget dialog's period and start date stack whenever their
  row cannot hold the start date's label, at any text size*. At 1024 and
  1280px, with the text size set to *Extra large* for the page alone, not
  saved, the two still sat side by side, and *Start Date (Optional)* ran
  31.6px under the calendar button in English, painting *Start Date
  (Opti*, 29.2px in Traditional Chinese and 7.6px into the button's box in
  Japanese, whose focused hint, 166px wide in a 138px input, was cut under
  the button. The pair now wraps on the room its row has, not on the
  window's width.
- *fix(ui): a tab strip keeps its tab in view when the labels widen or the
  strip narrows after it opens*. A full load of `/budgets?tab=goals` at
  375px left the strip at 25.5 of 65 and Goals painted as *G*: the landing
  reveal ran once, before the Budgets count widened the first tab. The run
  read it in a hidden pane, whose timing can differ, and the budgets page's
  spec failed first on the same path:
  `the "Goals" tab: end edge vs the scroller's, after the Budgets count arrived: Expected 358.65625 to be less than or equal 328.`
- The branch's own: a transaction with no description was named in its
  delete and stop-sharing confirms by the list's stand-in, quoted as if it
  were the row's name, *Are you sure you want to delete "an untitled
  transaction"?*, and by 「名前のない取引」 and 「未命名的交易」 the same
  way. Those confirms now read sentences of their own, unquoted, chosen by
  `isUntitled`: *Are you sure you want to delete this untitled
  transaction?*. The note and share dialogs and the receipt viewer still
  name the row as the list does.

It left as they were the reorder arrows' keyboard focus, Material's own
state layer and no outline, as `styles.scss` leaves Material's controls;
lines that break where they may: Settings' address at 375px, as the first
run saw, *Add Budget* at the largest text size and *Add Goal* at 375px,
each on two lines of whole words, the overrule's tooltip at a hyphen in the
row's description, and a Japanese subtitle before its last two kana; the
tags field's chip input, a transparent box 10px past the field's outline at
375px; the save-search box, named by its placeholder alone, *Name this
search...*, which shows only once the box is emptied, since the box opens
holding the query, the search's suggested name (a caption inside its pill,
*Name for this search*, has named it since
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
and the placeholder is gone); and the share dialog's
**Save** for a row with no description, which it did not press. Its console
held no error the app raised: the one error-level entry was the old
session's 400, and a hook on `console.error`, `onerror` and
`unhandledrejection` over the sweep caught none.

Four pane traps cost it a read, and none is the app's; each step that met
one now says what to do. A success notice was gone before a read could find
it (journey 115's step 4 arms the notice log); **Process with AI** read 40px
lower before a paint than after one, so a click aimed from the first read
missed; a read straight after **Clear all** still gave the old name until
the page was flushed; and a tooltip opened where a click had left the
pointer kept its place when the card scrolled in. And the pane's console
keeps 500 entries, which the development build's injection-context warnings
fill within a few loads, so a count before and after holds only across a
few. It kept its readings, and took a shot of each surface the six journeys
name.

The third run of journeys 111 to 116, on 2026-11-05 and 2026-11-06, drove
the branch with the second run's fixes in and none of its own, in the same
venue, served from the branch's own checkout, with the emulators again
started without the functions emulator. Its pre-flight passed. The origin
still held an earlier session, and the first load's one 400 came this time
from the account lookup, not the token endpoint ([Pre-flight](#pre-flight)
now says either can). Alex was signed in by the same IndexedDB write, his
welcome skipped. The browser reported `en-US`, and the pane was 1024×768 and
hidden, with 375, 500, 540 and 1280px by emulation for reads only; real
clicks and keys were made at the pane's own width. It ran no regressions.
It re-read each of the second run's fixes where the second run had met it,
but the tab strip's, and each held. It read the dialogs in all three
languages, the review card in Japanese and English and the rest in
English, and drove journey 116 whole. Every dialog one click away was a
`dialog` named by its title alone. The delete and stop-sharing confirms of
a row with no description read their own sentences, the offline one from
the catalog alone, since the pane cannot go offline. The budget dialog's
row held at every text size, the start date's label clear of the calendar
button; at the default size the label's box overlaps the button's by
0.1px, 7.9px short of its glyph, which the run read as clear. The search
suggestions measured no wider than their box, 686px at 1024px and 309px at
375px, each remove's touch target exactly on its button. Every focus step
of journey 115's steps 6 and 9 landed on the first read. After each remove
in the upload area, by keys and by clicks, focus went where journeys 111
and 112 say, and the picker was never asked. And the review card's
tooltips read their whole names. It could not judge the tab strip's late
reveal: a hidden pane runs no ResizeObserver callbacks, so journey 30's
late count went unread, and `budgets.overflow.spec.ts` holds it. It met
five findings, one the branch's own and four older than the branch, the
last of which it recorded as an observation; each was confirmed by reading
the code and fixed on the branch with a spec that failed first
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
*What the browser runs found* records them):

- The branch's own: in Traditional Chinese the list's note and receipt
  buttons named a row with no description by the stand-in in quotation
  marks, as though it were the row's name: 查看「未命名的交易」的備註 and
  查看「未命名的交易」的收據. Reading the code found the receipt manager's
  image controls doing the same, and the review card's names with the
  card's own stand-in; the card's announcements and its remove question,
  which quoted it the same way, are older than the branch. The marks are
  now the catalog's, `common.quotedName`, and go round a real description
  only: 查看未命名的交易的備註, where a titled row reads
  查看「Hardware store」的備註. No journey reads an untitled name in
  Traditional Chinese; the list's, the manager's and the card's specs do.
- *fix(a11y): the household overview's goal button names a shared row with
  no description as the list names it*. On the household overview, a shared
  row whose description was spaces had its goal button named *Count toward
  a goal:* and the spaces. It now reads *Count toward a goal: an untitled
  transaction*.
- *fix(a11y): Save search says whether its box is open, and the box's own
  button reads Save*. While the save-search box was open, the bookmark
  button and the box's check were both named *Save search*, though the
  first closes the box unsaved, and the bookmark button said nothing of the
  box's state. Beside it, the branch closed a gap it had recorded: the
  filter panel's two text boxes, which showed no ring of their own, are
  ringed inside their pills (*fix(a11y): the filter panel's search box and
  save-search box draw the focus ring round their pills*). Journey 115's
  step 6 reads both.
- *fix(a11y): the keep-date and currency-offer buttons are named first by
  the words they show, then by why they ask*. The review card's keep button
  showed *Dated Oct 31, 2026 — keep it?* and was named by its reason and
  then *Keep Oct 31, 2026*; the currency offer showed *Looks like South Korea
  — use KRW?* and was named *Use KRW for this row* and then its reason, so a
  speech-input user could not reach either by the words on it (WCAG 2.5.3).
  Each name now opens with its chip's words and then gives the reason, and
  each tooltip is still the whole name. Journey 116's step 3 and journey 8
  read it.
- *fix(a11y): focus goes back to a menu's button when a dialog one of its
  entries opened closes*. After **Cancel** on a delete confirm opened from a
  row's menu, focus fell to the page: the entry the dialog handed it back to
  had left with its menu. Focus now goes back to the menu's button, for
  every dialog a menu's entry opens. Journey 116's step 4 reads it on the
  form the add menu opens.

It found three things that are not defects. Deleting the rows it wrote past
the rules logged one console error each, a 404 from the Storage emulator for
the receipt the row named and never had: the app takes a missing object as
deleted, and Chrome logs the response. A Material icon button with keyboard
focus is marked by Material's state layer alone, as the second run found on
the reorder arrows. And the Smart Search dialog has its Close in its footer
and none in its header, and is named by its title as every dialog is. Its
console held no other error-level entry but the old session's 400, logged
before the clean.

A reading of the whole branch after the run found more, each fixed with a
spec that failed first and recorded in ADR 0187's *What reading found*.
Among them, a key held down across a focus hand-off had the control focus
landed on pressed by every repeat: a held Enter walked down the upload
area's removes to Browse and the picker, sent a photo to one end and back,
folded the filter panel **Clear all** had left open and opened the box a
close had just shut. Journeys 111, 112 and 115 now say what a held key
does, which a pane cannot send.

The hidden pane cost it less than before. Focus had landed by the first
evaluation after every real key, the save-search box held its name selected
on the first read with no flush, and a read straight after **Clear all**
already gave *Filters*, so no step's hidden-pane fallback was needed. After
a real click on a middle row's remove, the first evaluation could still
find the clicked button focused, its row not yet drawn again, and the next
read the settled focus (journey 111's step 3 now says so). A dialog's `role`, `aria-modal`
and `aria-labelledby` arrived one tick after it opened. Journey 116's step 4
met three reads made too early: the menu entry's rect before its panel was
placed, a flush of the form's host before its first tick, which threw
NG01052 into the evaluation, and a read of the reader's request before it
was sent; the step now says what to do with each. The page's own
`document.visibilityState` read `visible` while the pane was hidden, so it
is no test of the pane. The run also read the offered currency's tooltip,
which journey 116 leaves to the spec, on a live card, by giving the card's
row an offer in the page, with no write. In its teardown, the reload after
the clean booted the app again, which wrote its stores back; a second clean
and a move to a static file of the origin left every store empty
([Teardown](#teardown) now says to leave the app). It kept its readings,
and took shots of what it re-read.

The fourth run of journeys 111 to 116, on 2026-11-06, drove the branch with
the third run's fixes in, and those of the reading of the whole branch that
followed it, in the same venue, served from the branch's own checkout, with
the emulators again started without the functions emulator. Its pre-flight
passed. The origin held no session this time, and the first load landed
signed out on `/login` and logged no 400 ([Pre-flight](#pre-flight) now
says a clean origin's console holds none or one). Alex was signed in by the
same IndexedDB write, his welcome skipped. The browser reported `en-US`,
and the pane was 1024×768 and hidden, with 375px by emulation for reads
only; real clicks and keys were made at the pane's own width. It ran no
regressions. It re-read each fix it could reach where the third run or the
reading had met the fault, and each held. In Traditional Chinese the list's
and the receipt manager's names for a row with no description read the
stand-in unquoted, 查看未命名的交易的備註, and a titled row's kept the
marks, 查看「e2e-r4 noted lunch」的備註. The household overview's goal
button named a row of spaces *Count toward a goal: an untitled
transaction*, and in Japanese and Traditional Chinese
目標に計上：名前のない取引 and 計入目標：未命名的交易. The note dialog's
subtitle followed a switch from English to Japanese made with it open,
and the share dialog's followed one on to Traditional Chinese as well,
through journey 101's call. Focus went back to the row's menu button
whenever a dialog an entry of that menu opened was cancelled or closed, by
real keys and by real clicks, over ten paths. Save search read
`aria-expanded` `false`, `true` and `false`, and the open box's buttons
*Save* and *Cancel*, in Japanese 保存 and キャンセル and in Traditional
Chinese 儲存 and 取消. Both pills were ringed, 2px, and 3px under high
contrast, in light and dark. And in Japanese and English the keep-date
and currency-offer names opened with their chips' own words, each tooltip
under a real hover the name whole; in Traditional Chinese it read the
names alone. As the third run did, it read the offer on a live card by
giving the card's row an offer in the page, with no write. The rows it
wrote past the rules named a receipt object it had stored on the Storage
emulator, so the receipt manager drew a thumbnail and deleting the rows
logged no 404.

It could not judge two things. A key held down: the pane sends a key
pressed more than once as separate presses, each with `event.repeat`
`false`, as a listener on the window ahead of the app's guard recorded,
and has no way to hold one. In the upload area and the filter panel each
such press acted as a plain press does, and the picker was never asked. A
probe of the run's own, keydowns marked `repeat` dispatched from the
console, read the guard standing after each hand-off and let go on the
keyup; that shows the guard is in the build and nothing about a real hold,
since an untrusted keydown presses no button. Journeys 112 and 115 now say
so. And the tab strip's late-label reveal: the pane was hidden again, so
journey 30's late count went unread, and journey 30 now says its
hidden-pane fallback cannot judge it. It met three findings, one the
branch's own and two older than the branch, each confirmed by reading the
code
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
*What the browser runs found* records them):

- The branch's own: with the save-search box open, the ring its pill now
  draws ran through the top 1 to 3.5px of the filter grid's floated
  labels, in light and dark and in each language. The row sat flush on the
  grid, and the grid's outlined fields float a filled field's label onto
  their top border, half of it above the grid's own box. The row now
  leaves the grid the 12px the search pill leaves it, one declaration for
  both, as part of *fix(a11y): the filter panel's search box and
  save-search box draw the focus ring round their pills*, and the filters'
  spec failed first:
  `the save-search-row's lower edge and its ring's reach, px, against the top of the floated Type label: Expected 267 to be less than or equal 259.25.`
  Journey 115's step 6 reads it.
- Older than the branch, and left open: with one image to each of three
  rows, every thumbnail in the receipt manager was named *Receipt image 1
  of 1*, the image's number and nothing of its row, while the convert and
  remove beside each name the row. The gap was already recorded (ADR
  0187's *Known gaps*).
- Older than the branch, and left open: the dashboard's five live reads,
  its budgets, goals, categories, recent transactions and upcoming
  schedule, have no error path. Deleting the site's IndexedDB while the app
  runs makes Firestore end itself, and each read then reaches the global
  handler: five `[GlobalErrorHandler] FirebaseError: Firestore shutting
  down` errors, while the household read in `row-sharing.service.ts`,
  which catches the error, logged a warning. It met this in its teardown,
  which cleared the signed-in page ([Teardown](#teardown) now says to leave
  the app first); ADR 0187's *Known gaps* records it.

The hidden pane cost it a few reads, and none is the app's; each step that
met one says what to do. Once, after a real Tab and Enter on Save search,
the first evaluation still showed the box shut and the next showed it open
and focused, which journey 115's step 6 allows for. A dialog's close
completed one evaluation late, so the first read after it still found the
dialog. A burst of presses outran the render: three on the first of three
removes took two files, and two on the first photo's down arrow moved it
once, to the end (journey 112's step 4). A read of the zone's ring
straight after a real Enter gave the outline's transition at its first
frame, until the page's animations were finished (journey 111's step 1).
In journey 116's step 4 the form's date flag lay under the dialog's
actions at 1024×768 and was brought into view before the hover, and in its
step 3 the tooltip already open after **続ける** sat in its place above the
keep button, the card needing no scroll.

In its teardown, the clean of the signed-in page left the Firestore
database and its `firestore_online_state_` key, written back before the tab
moved to a static file; a second pass there read every store empty. Its
console held one error-level entry from the pre-flight on, a 404 for a
probe of its own, until the teardown's clean added the five above. It kept
its readings, and took shots of what it re-read.

Journey 87's other steps stand alone, and each journey's opening paragraph
names what it reads from the ones before it.

The seed writes the households, their members and every shared row's copy
past the rules, as the app's own commits leave them; nothing in this venue
proves those commits pass the rules, which the rules smoke does. A seeded copy
that has drifted from its row — a catalog entry or the projection changed
since the seed was written — is rewritten by the app's sweep the first time
its author opens the app, since a fresh origin holds no record of a full pass.

The run of journey 117, on 2026-11-14, drove the branch with #527, #528 and
#530 in this venue, served from that branch's own checkout, alone on a fresh
seed and a clean origin, with the functions emulator left out; the bundle
named `demo-home-account` only, and the console held no error from the first
load to the teardown. Every step passed as written. Journey 110's steps 1 to
3 were read again after it and held, and the upload area still held its one
button. The run met one defect older than the branch: on every flagged card
the amount's flag stood flush against the amount, 0px between the icon's ring
and the minus that leads the figure, at 1024px and at 375px. It has 4px now,
read again at both widths and in both themes, and
`transaction-preview-table.overflow.spec.ts` holds it at the 288px card. The
session record was fetched by the page from a loopback server that answered
this origin alone, rather than pasted, so no token crossed the console.
[ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md)
records the run.

The run of journey 118, on 2026-11-15, drove the branch with #524, #525,
#526 and #529 in this venue the same way: served from that branch's own
checkout, alone on a fresh seed and a clean origin, the functions emulator
left out, the bundle naming `demo-home-account` only and the console holding
no error from the first load to the teardown. The pane was 1024px wide and
hidden, with 375px by emulation, so every read was flushed first and every
press but the welcome's **Skip** was made from the console. Every step
passed as written. Journey 117's steps 1 and 3 to 7 were read again after it
by state and held. Journey 110's steps 1 and 3 read their amount as before
and now carry the type's grade as well, `"type":0.3`, because a reading that
passes an aside asks about its type; the journey says so. The run met one
defect older than the branch: at 375px the one card of a single receipt,
618px tall with a date question on it, stood in a review list folded at
568px and scrolled inside it, its note and lower edge out of sight. A list
of one card has no fold now, read again at 375px with the card whole, and
`transaction-preview-table.overflow.spec.ts` holds it.
[ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)
records the run.

The run of journeys 119 and 120, on 2026-11-17, drove the branch with #535,
#517, #505 and the last cheap gap of #446, alone on a fresh seed and a clean
origin, served from that branch's own checkout, the functions emulator left
out and the bundle naming `demo-home-account` only. The console held one
error from the first load to the teardown, the Auth emulator's 400 for a
session an earlier run had left on the origin. The pane was 1024px wide and
hidden, with 375px by emulation for reads; the session record was fetched by
the page from a loopback server that answered this origin alone. Every press
the journeys name was a real click or key at the pane's own width, and every
read was the DOM's after the page had settled, since a hidden pane paints
late and its screenshots can show a frame behind. Every step passed as
written and the run found no defect in the app. One reading looked like one:
at 375px a load of `/budgets?tab=goals` left Goals cut at the strip's edge.
The main branch's page read the same, and the cause was the venue: the strip
puts its tab back from a `ResizeObserver`, a hidden pane paints no frame, and
a probe observer on the same elements received no report
([In a hidden pane](#in-a-hidden-pane)). The run did not switch to the dark
theme, and its five and three imported rows went with the emulators.
[ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)
and
[ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)
record it.

The run of journeys 121 to 124, on 2026-11-19, drove the branch with #542,
#543, #544, #545, #546 and #555 in this venue, served from that branch's own
checkout, with the functions emulator left out and the bundle naming
`demo-home-account` only; the pre-flight's clean found nothing named for the
live project on the origin. Alex was signed in by the swap
[Signing in a seeded account](#signing-in-a-seeded-account) describes, his
session record written into the page's local storage, and journey 124's
account with no data was a fourth demo account made on the Auth emulator,
both on the emulators only. The pane was
1024×768, emulated in an 800×600 view, and painted about four frames a
second, as a background page does, so every read followed a flush and
finished animations, and 375px and 320px were reached by emulation. Real
keys gave `:focus-visible` wherever a step reads it, and the pane's own
pointer made the upload area's drag and opened the swipe drawer. The
console held one 404 and three refused connections, the functions emulator
being absent, in the run and again in the re-check below. Two readings
needed more than the page's
flush: the import wizard's stepper and a tab group's open tab are flushed
on their own, and a chip removal's 40px target, drawn by a pseudo-element,
is hit-tested rather than measured
([In a hidden pane](#in-a-hidden-pane) now says both).

Beside the four journeys it walked the screens the branch touched again, at
320px in light, at 375px in dark and at 1024px in both themes, and in
Japanese and Traditional Chinese at 320px, reading each finding of the
branch's audit of those screens, made in this venue on 18 November, where
it had been found; each fix held. Left open
as recorded: the review card at a phone's width, 218 of 320px wide, and the
dashboard cards' two kinds of header link, a Material text button beside a
plain link. An unavailable count on the Data page could not be reproduced,
every count being available. In dark, switched through Settings' theme
control, a sweep of every text against what is painted under it, shown to
fail on a planted grey line at 2.72:1, found nothing under its bar on the
pages the branch touched.

It met five defects, each small and of a kind the branch closes elsewhere,
and each was fixed in a commit of its own with its test beside it:

- On `/ai` the two memory clears were both named *Forget all*, alike in
  English and Traditional Chinese and apart in Japanese only by chance:
  *fix: the AI page's two Forget all buttons say what they forget*.
- The filters' two calendar buttons were both named *Open calendar*, and so
  were the pairs in the recurring rule's dialog and the household budget
  dialog: *fix: the filters' two calendar buttons name their date field*,
  then *refactor: the filters' calendar buttons take the one slotted name*.
- The period chip's clear was named *Close*: *fix: the period chip's clear
  button says what it clears*, which also hands focus to the checked
  quick-range toggle when the clear held it.
- The category manager's Expenses / Income group had no name: *fix: the
  category manager's type group has a name*, which named seven more
  single-choice groups beside it; `icon-labels:check` gained a tenth rule,
  that such a group carries a name.
- The sign-in page had no heading: *fix: the sign-in page's title is its
  heading*.

A re-check the same day, on the fixed tree, in the same venue, in dark and
in English, Japanese and Traditional Chinese, read each where it had been
met, and each held (journey 121's steps 8 and 10 to 12, journey 124's step
5). It read the sign-in title in the app at 22px, weight 400, a 28px line
and no margin, since the card's own sheet loads after the utilities, where
Karma, loading them the other way round, gives the utilities' 24px bold
with a 16px top margin; the title's look was left as it was. The run saw
two more things it did not count as defects, both left for a follow-up: the
boxes of the desktop row menu and the form's two dismissals read 32px,
though the row menu's overhang takes its target to 40px and each dismissal
keeps Material's 48px touch span, unmeasured; and after **Continue** Material
moves focus to the review step's header, whose focus state layer reads as a
grey block in dark. It did not drive the hand-offs of a split purchase's
parts or of the note lens, since the seed holds no split purchase and no
note is translated without a provider, nor a key held down across a
hand-off, which the pane cannot make and `focus-when-rendered.spec.ts`
holds.
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
records the first four defects and
[ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)
the fifth, and each of ADRs 0192 to 0197 records what the run read of its
own screens.

A second run of journeys 121 to 124, on 2026-11-20, drove the branch at
26.11.186, at *docs: the records and references follow the last fixes*, in
this venue, served from that branch's own checkout, with the functions
emulator left out and the bundle naming `demo-home-account` only. The
Auth, Firestore and Storage emulators started from the data the first
run's re-check had exported, and Alex was still signed in from the
re-check's session record, by the swap
[Signing in a seeded account](#signing-in-a-seeded-account) describes;
journey 124's account with no data was the first run's fourth demo account,
signed in the same way from its own record, both on the emulators only. It
made its own three rows with receipts, *r2 one image*, *r2 two images* and
*r2 three images*, and read the first run's two goals and import record.
The pane was 1024×768, every read followed a flush and finished animations,
375px and 320px were reached by emulation, and the account's own theme was
light; dark was switched through Settings' theme control, as the first run
switched it. It drove all four journeys and read journeys 111 and 112 again,
whose pass lines had been rewritten from the code, and it read, where each
shows, the six user-facing fixes made after the first run's re-check that a
browser can show: *fix: a review row's split is named in the Chinese
sentence order its merge uses*, *fix: each AI provider's avatar stands at
the top of its header again*, *fix: the save-search pill's padding follows
the reading direction*, *fix: a notice stands above the phone's bottom nav
on iOS 15's first WebViews too*, *fix: undo while choosing rows on a phone
gives focus to the row's checkbox* and *fix: the Goals tab's Add Goal keeps
its label on one line on a phone*. Every step it drove passed, journeys 111
and 112 held, and so did each fix; it met no defect in the app. It did not
read again what no commit since the first run or its re-check had touched:
the two dialogs of journey 121's step 10, its steps 11 and 12, and six of
journey 123's eleven indicators, the five it read giving the first run's
ratios.

Two rows were lost to the driver, not to the app. In journey 123's steps 2
and 3, on the first run's *e2e two images*, a **Tab** sent with the menu
keys reached the list before the confirm had taken focus, and the reads
between the confirm and **Undo** ran past the ten seconds, so the row was
deleted for real by its timer, its receipts with it; the **Enter** meant for
Undo opened *Parking garage*'s menu, closed with Escape with nothing chosen,
and the announcer's log, armed twice in that load, logged every line twice.
After a reload the two steps were made again on *r2 two images*, the log
armed once, and passed. In step 9 the account menu's two real clicks took
longer than the ten seconds in the pane, so *Farmers market* was deleted for
real by its timer before the sign-out, and the **Sign Out** click, aimed
from a rect read before the menu was laid out, landed on the sidebar. The
step was made again on *Hardware store*, the confirm by real keys and the
menu's two clicks from the console in one evaluation, and passed: `/login`
0.16 s after the sign-out started, the document 404 by then.

The rest was not the app's either. Journey 122's step 1 read `lifts` `[]`
and journey 124's step 3 counted 0 rules, since the flatten both steps gave
dropped every plain rule in the pane's Chrome; with the flatten corrected,
the first read its one rule and the second 889 rules, and both steps now
give the corrected flatten. Journey 121's step 8 read the AI page's labels
cut at 320px after a live resize and after a live language switch, and
whole on a page loaded at that width in each language, which the step now
asks for. In journey 123's step 7 the driver's first three drags started on
a row's category strip, where a press starts no swipe, and each became a
tap that opened the edit form, closed by **Cancel** with nothing changed;
from the description line the drawer opened, and the step now says where to
press. Journey 124's step 4 met no welcome, the first run having skipped it
on that account, and the step now says when the welcome shows. In journey
121's step 5 the driver's script did not find the second **Continue**, so
its two rows were not imported. Journey 122's held slot read 6.30 in the two
light palettes and 11.6 in the two dark ones against the list's first
opaque fill, where the first run's 6.58 and 6.72 were read against another
fill; each is over 3:1, and step 2 now gives both.
[In a hidden pane](#in-a-hidden-pane) now holds the pane's lessons.

### Pre-flight

Journeys 79 to 124 call no function, and neither do 72 and 73. A run of only
those skips checks 2 and 3 and starts the emulators without the functions
emulator, `--only auth,firestore,storage` in check 4 — which is also how they
start in a checkout without `functions/.secret.local`, whose functions that
emulator would not load (check 2).

1. **The ports are free.** `npm run smoke` takes the same ports, and a
   standing `emulators:start` is invisible to `pgrep -f emulators:exec`, so
   both checks run, and both print nothing:

   ```bash
   pgrep -f emulators:exec
   lsof -nP -iTCP:8080 -iTCP:9099 -iTCP:9199 -iTCP:5001 -iTCP:4400 -iTCP:4500 -iTCP:4300 -sTCP:LISTEN
   ```

2. **The emulator secrets exist.** `functions/.secret.local` (gitignored)
   gives the five feedback secrets emulator-only values: the feedback trigger
   declares all five and the invite callable four of them, and the functions
   emulator loads neither while a secret either declares has no value. Its
   SMTP host is `127.0.0.1` and its port `1`, where nothing listens, so every
   send fails fast and no mail leaves. Read the key names, never the values:

   ```bash
   grep -o '^[A-Z_]*=' functions/.secret.local
   ```

   `FEEDBACK_SMTP_HOST=`, `FEEDBACK_SMTP_PORT=`, `FEEDBACK_SMTP_USER=`,
   `FEEDBACK_SMTP_PASS=` and `FEEDBACK_EMAIL_TO=`. The host and the port are
   not secrets, and the promise that no mail leaves rests on them, so read
   those two lines whole:

   ```bash
   grep -E '^FEEDBACK_SMTP_(HOST|PORT)=' functions/.secret.local
   ```

   It prints exactly `FEEDBACK_SMTP_HOST=127.0.0.1` and
   `FEEDBACK_SMTP_PORT=1`, with no quotes. Anything else — the Ethereal recipe
   in [feedback.md](feedback.md) leaves a real server there — stops the run
   before journey 68.

3. **The functions are built.** The emulator loads `functions/lib`:
   `npm --prefix functions run build`. Once the emulators run (check 4), the
   log names `inviteToHousehold`, `onHouseholdMemberDeleted` and
   `onHouseholdDissolved` as initialized: journeys 74 and 75 read the
   triggers' work.

4. **The emulators run, functions included**, in the background, with their
   log kept outside the repository:

   ```bash
   npx firebase emulators:start --only auth,firestore,storage,functions \
     --project demo-home-account > <scratch>/emulators.log 2>&1 &
   ```

   Wait for the log to say every emulator is ready. For a run that calls no
   function (above), the same command with `--only auth,firestore,storage`.

5. **The app is served from the checkout under test.** `npm run
   start:emulators`, which serves on port 4300 — in a second terminal, or as a
   background job like the emulators — then check 1 above:
   `lsof -a -p <pid> -d cwd` names this checkout.

6. **The served bundle is the demo one.** Check 2's script, run at
   `http://localhost:4300`, returns exactly `["demo-home-account"]`, and no
   script the page loaded names the live project:

   ```js
   const live = [];
   for (const entry of performance.getEntriesByType('resource')) {
     if (!new URL(entry.name).pathname.endsWith('.js')) continue;
     if ((await fetch(entry.name).then(r => r.text())).includes('home-accounter')) live.push(entry.name);
   }
   live;  // []
   ```

7. **The accounts are seeded.**

   ```bash
   node docs/ui-audit/tools/seed-household.mjs <scratch>/sessions.json
   ```

   It prints each account's uid, the two households — `chen-home` and
   `trip-fund`, the ids the journeys use — and which rows each account shares
   and keeps private, and writes the three session records, `alex`, `sam` and
   `kai`, to a file only its owner can read. The path must be outside the
   repository, and the script refuses one inside it: the records carry live
   emulator tokens. [The harness README](ui-audit/tools/README.md) lists
   what it seeds.

8. **The origin starts clean.** At `http://localhost:4300`, unregister the
   service worker, delete the caches and every IndexedDB database, and clear
   `localStorage`, which holds the session once a page has loaded it
   ([Signing in a seeded account](#signing-in-a-seeded-account)), each
   account's household selection and the ledger sweep's journal and stamps.
   Clearing it signs out every other page open on the origin, and each
   reloads onto `/login`. Then reload, before any session record is written:
   a delete waits while the page holds its database open, and a record
   written meanwhile waits behind it.

   ```js
   for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
   for (const k of await caches.keys()) await caches.delete(k);
   const names = (await indexedDB.databases()).map(d => d.name);
   names.forEach(name => indexedDB.deleteDatabase(name));
   const kept = Object.keys(localStorage);
   localStorage.clear();
   ({ names, kept });
   ```

   Read both lists before they go. The first run found a Firestore cache named
   for `home-accounter` on this origin, left by an earlier serve on the port —
   a production cache under a demo session, the mix check 2 exists to prevent;
   a later check found that project's Firestore keys in `localStorage` too.
   Journey 74 uses a second origin, `http://127.0.0.1:4300`: clean it the
   same way before signing anyone in there. An origin that kept an earlier
   run's session logs one error on its first load, a 400, since the fresh
   emulators no longer know that account. The Auth SDK checks a kept session
   as it boots, and the 400 comes from whichever endpoint it asks: the token
   endpoint of `securetoken.googleapis.com` where the kept token has expired
   and is refreshed, or `identitytoolkit.googleapis.com`'s `accounts:lookup`
   where it is still live and is looked up. The second run of journeys 111
   to 116 met the token endpoint's 400 and their third run the lookup's,
   one error either way. An origin that kept no session logs none: the
   fourth run's origin held no session record, so its first load landed
   signed out on `/login` and asked neither endpoint. The console therefore
   holds none or one such error once the origin is clean, and neither is a
   finding; start check 3's count after this clean.

   The reload boots the app signed out, and that boot opens four databases
   again, `firebase-heartbeat-database`, `firebaseLocalStorageDb`,
   `homeaccount-offline-queue` and `homeaccount-share-intake`, writes
   `home-account.exchangeRates` back and registers the share-target worker
   again. It can also open the Firestore database and write its
   `firestore_online_state_` key: in its pre-flight, the third run of
   journeys 111 to 116 read both gone after this reload, and in its
   teardown, which cleared a signed-in page with the same script and
   reloaded, it read both back. Either is a clean origin: neither
   `localStorage` nor `firebaseLocalStorageDb` holds a session, and nothing
   is named for `home-accounter`.

### Signing in a seeded account

The run does not sign in. It writes the account's session record where the
Auth SDK keeps it, at the page's **exact** origin: `http://localhost:4300`.
`http://127.0.0.1:4300` is another origin with its own storage and Firestore
cache, so a record written at one is never read at the other; journey 74 uses
that on purpose, to keep a second account signed in beside the first. Paste
the record inline from the seed's file.

On the web the SDK keeps the session in local storage, with IndexedDB second
([ADR 0163](ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)).
A page that loads looks in both, and a session it finds in IndexedDB it
writes to local storage and removes from IndexedDB. A seed record is an
IndexedDB record, `{ fbase_key, value }`, so it can go into either store.

**The first sign-in, on a clean origin,** can still put the record into
IndexedDB and load the app: that load carries it across. Start the write,
and read its flag in a **second** console evaluation — a pane script that
awaits the IndexedDB transaction can hang:

```js
const record = /* sessions.json's "alex", "sam" or "kai" object, pasted whole */;
sessionStorage.setItem('e2e.session', 'writing');
const open = indexedDB.open('firebaseLocalStorageDb', 1);
open.onupgradeneeded = () =>
  open.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
open.onsuccess = () => {
  const tx = open.result.transaction('firebaseLocalStorage', 'readwrite');
  tx.objectStore('firebaseLocalStorage').put(record);
  tx.oncomplete = () => { sessionStorage.setItem('e2e.session', 'written'); };
  tx.onerror = () => { sessionStorage.setItem('e2e.session', 'failed'); };
};
'started';
```

Then `sessionStorage.getItem('e2e.session')` reads `'written'`. Navigate to
the page the journey starts on: the open page is signed out, so it watches
local storage alone and never sees a record put into IndexedDB, and only a
full load reads it. A load that still opens on the sign-in screen raced the
write; the next one picks the record up.

**A swap, on a page that is open,** writes the record into local storage,
the way the SDK itself keeps it:

```js
const record = /* sessions.json's "alex", "sam" or "kai" object, pasted whole */;
localStorage.setItem(record.fbase_key, JSON.stringify(record.value));
'written';
```

The browser announces that write to every other page of the origin, and
each one that has finished booting reloads at once, as the account the
record names, where it stood: a page that was signed in keeps its address,
and the guards move one that was signed out off `/login` onto the dashboard
([auth.md](auth.md#an-account-change-this-page-did-not-start)). Wait for
each to reload itself onto the account rather than navigating it there. The
page that made the write is told nothing — a browser raises no storage event
in the document that changed the store — and goes on as the account it was
until the run reloads it: straight after the write, as a separate console
evaluation or with the browser's reload. The same write signs in a page
that is signed out, and the run reloads that one the same way.

A value the run needs after a reload goes in `sessionStorage`, which a
reload of the same tab keeps; a `window` flag dies with the page it was set
on. Switch to a tab before reading it: a background tab paints nothing and
runs its timers late, so a page that has reloaded can hold its new account
with none of it on screen ([In a hidden pane](#in-a-hidden-pane)). The console
keeps its entries across reloads, and a swap reloads every page of the
origin, so judge each tab's console by the difference, as check 3 of
[Before every run](#before-every-run) says.

The accounts share this origin's Firestore cache and its `localStorage`,
whose household entries are keyed by account. A seeded account has not
finished the welcome, so its first boot opens it, and every tab that loads
as that account before it is skipped shows its own — the guard against a
second welcome is per page (`OnboardingService`'s `attemptedFor` signal,
read by its `shouldShow`, in `onboarding.service.ts`): **Skip** it in each,
a write to the emulators only.

### In a hidden pane

Everything in [Panes and viewports](#panes-and-viewports) applies, and these
journeys are the likeliest to be driven with the pane out of view. Angular
does not paint there, so after each action drain the microtasks and render
what the model holds before reading the page. The selector is the routed
page's own root component — `app-household` on `/household`,
`app-transactions` on `/transactions`, `app-data-hub` on `/data`,
`app-import-wizard` on `/import/file`, `app-import-history` on
`/import/history`, `app-budgets` on `/budgets`, `app-settings` on
`/settings`, `app-ai-settings-page` on `/ai`, `app-reports` on `/reports`,
`app-search-answer-history` on `/search-history`, and `app-dashboard` where
a guard has landed the page on `/dashboard` — as in
[Panes and viewports](#panes-and-viewports):

```js
for (let i = 0; i < 20; i++) await Promise.resolve();
ng.applyChanges(ng.getComponent(document.querySelector('app-household, app-transactions, app-data-hub, app-import-wizard, app-import-history, app-budgets, app-settings, app-ai-settings-page, app-reports, app-search-answer-history, app-dashboard')));
document.querySelectorAll('mat-stepper, .mat-mdc-tab-body-active *')
  .forEach(el => { const c = ng.getComponent(el); if (c) ng.applyChanges(c); });
document.querySelectorAll('.mat-mdc-dialog-component-host')
  .forEach(host => ng.applyChanges(ng.getComponent(host)));
```

The middle line is for the views the page's own flush can pass over: the
import wizard's `mat-stepper`, whose steps hold the upload area and the
review card, and the components of a tab group's open tab, on `/budgets` and
`/reports`. `ng.getComponent` answers `null` for an element that hosts no
component, so the line flushes each component it finds there. The first run
of journeys 121 to 124 added both to its flush.

Nor is a `ResizeObserver` told anything there. Its reports are delivered
with a frame, and a hidden pane paints none: an observer set on a page in
view of nothing receives not even its first report, and
`requestAnimationFrame` never runs. So what a page corrects from an observer
stays uncorrected, and reads as a defect. The tab strips are the case met: a
`?tab=goals` load at 375px leaves Goals cut at the strip's edge, because
the strip puts its tab back from an observer once the Budgets count has
widened the first label (journey 120's run). Before calling such a reading a
finding, set a probe observer on the same element and see whether it is told
anything; if it is not, the reading is the venue's, and the spec that holds
the behaviour is the evidence.

The last line is for an open dialog. A dialog is a view tree of its own,
attached to the application beside the page's, so the page's flush never
reaches it: a plans dialog left unflushed reads with empty button labels
and no form fields, which looks exactly like a broken dialog. Material marks
every dialog's own component with `mat-mdc-dialog-component-host`, stacked
ones included. A dialog also opens on an animation frame, which a hidden
pane throttles: until its `mat-dialog-container` carries `mdc-dialog--open`,
the surface is still at its opening `scale(0.8)` — a 320px dialog measures
256 — and its content at opacity 0. Read the class as a separate console
evaluation, and again in later evaluations until it is there; then finish
the animations and measure. A dialog that is closing lingers the same way,
and keeps `aria-hidden="true"` on `app-root` until it is gone, so an axe
pass on the next page can report an `aria-hidden-focus` that is the pane's;
a screenshot lets it finish. And a scripted `focus()` under emulation does
not set Material's `mat-focused`, so a placeholder shown only on focus
cannot be painted there: measure it instead.

State only, diagnostic-grade, and never a timer in a pane script. Inline every
probe in the evaluation that uses it: a helper left on `window` does not
survive a navigation.

**A real drag works there.** A drag made with a real pointer at the pane's
own width moves a CDK drag in a hidden pane: the first run of journeys 111
to 116 pressed on a photo's handle, moved twice and released above the CSV,
and the list started the drag and dropped it (journey 112, which aims at
the other photo's row now that the CSV's row is no drag item). Read the
outcome from the list's `dropped` event and the component's own list, not
from a screenshot.

**Reading a name.** Read a control's name from the DOM: its `aria-label`,
the text of each element its `aria-labelledby` names, or its text with
every `aria-hidden` subtree left out. The emulators build is a development
build, which leaves a comment where a template's control flow or a
container stood, and the comment's text is the word `container`: a walk
over a button's `childNodes` that takes each node's `textContent` puts
*container* into Browse's name. `Element.textContent` skips comments, and
Material keeps a button's own words in `.mdc-button__label`, so read that
(journey 111).

**Reading a target a pseudo-element draws.** A control can keep a small box
and take its 40px target from an `::after` that overhangs it: the review
card's chip removals, `.extra-remove`, are 28 by 20 with an `::after` at
`inset: -10px -6px`. The button's rect reads the box, never the target, so
hit-test the target instead: a point inside the overhang answers the button
itself.

```js
const button = document.querySelector('app-transaction-preview-table .extra-remove');
const r = button.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
[[x - 19, y], [x + 19, y], [x, y - 19], [x, y + 19]].map(([px, py]) => button.contains(document.elementFromPoint(px, py)));
```

**Pass:** four `true`s, the target 40px both ways. The first run read the
box 28 by 20 and hit-tested the target 19px each way from its middle, at a
320px page. Bring the button into view first: `elementFromPoint` answers
only inside the window.

**Reading a notice.** A snackbar stays up for a few seconds — three for a
success, five for an error, two more for each further sentence of an
import's notice — and a hidden pane's evaluations can sit further apart than
that, so a notice can come and go between two reads and leave nothing in the
page to find. The journeys that judge a notice, 93 to 95 and 99, read it
where it is raised instead: they wrap the methods of the app's one
`NotificationService`, which each of their pages holds as its
`notifications`, and log each call before passing it on. Arm the log on
the page's component, after each load and before the action; the selector
here is journey 93's list:

```js
const notices = ng.getComponent(document.querySelector('app-recurring-transactions')).notifications;
window.e2eNotices = [];
for (const tone of ['success', 'info', 'error']) {
  const raise = notices[tone].bind(notices);
  notices[tone] = (message, options) => {
    window.e2eNotices.push([tone, message, options?.durationMs]);
    return raise(message, options);
  };
}
'armed';
```

Then read `window.e2eNotices` as a separate evaluation. The service has
those three tones, and one notice with an action, `withAction`, which a
deleted transaction raises to offer Undo. That notice has no duration of
its own: it stays for the Undo window, ten seconds, held while the pointer
or focus is on it, and this log does not catch it; read it from the page,
as journey 123 does. Arm the log once per load: a second arming on the
same page wraps the wrapper, and the first run's journey 94 logged its one
notice twice that way. The service is the root one, so the same object is
wrapped whichever component it is reached from: arming on `/budgets` and
again on `/data` in one load logs every notice from then on twice, as the run
for #500 saw on journey 93's step 7. A page load drops the log and the
wrappers with the page; a navigation inside the app keeps both. The log is evidence of the
call, the sentence and its duration, not of the paint, which a pane in view
shows.

**The pane's pace, and where a press lands.** The second run of journeys 121
to 124 met four more traps, none of them the app's:

- **A delete's ten seconds must hold the keys, the confirm and the reads.**
  A deleted row's Undo window does not wait for the pane: a **Tab** sent
  with the menu keys can land before the confirm has taken focus, and reads
  made between the confirm and **Undo** can outlast the window, which then
  deletes the row for real. Send the menu keys, focus the confirm's
  **Cancel** from the console and press **Tab** and **Enter**, real keys;
  then read once, and focus **Undo** at the end of that same evaluation,
  which holds the window (journey 123's step 2).
- **Arm the announcer's log once per load.** It wraps `announce` as the
  notice log above wraps a notice, and a second arming on the same page
  wraps the wrapper and logs every line twice.
- **A 320px read of a Material floating label follows a reload, in each
  language.** The field measures its label's notch from an observer, so
  after a live resize or a live language switch the first read finds the
  label cut; load the page at 320px in each language, then read (journey
  121's step 8).
- **A swipe starts on a row's description line.** The row's category
  strip, `.row-category`, scrolls sideways on its own, and a press on it
  starts no swipe by design: a drag from there is a tap, and opens the edit
  form (journey 123's step 7).

### Reading past the rules

The journeys read back — and in places write — documents past the rules,
through the Firestore emulator's REST API with the owner token: journey 75
writes a copy no client can reach, 84 a layout, 85 rules, 88 a row and a
sign-in, 90 two rules that cannot advance and one's row of the old shape, 91
two import records, 92 rows that tie and a stored answer, 93 a rule outside
its ranges, which no client can write since ADR 0178, 95 a stored answer,
98 an expense and a rule in a category no catalog holds, which it deletes
the same way with any row the rule posted, 100 a goal, 101 the account's
language and date format and 103 its name, which each puts back the same
way, 102 a yen row it deletes, and 77 clears the database at its end; the
superseded 60 and 63 wrote a quota and a name. Journeys 104 to 110 write and
delete nothing there: 104 to 108 only read back the rows and the import
records the app itself wrote, and 109 and 110 read nothing there. Journey
113 writes a goal there, 114 a rule and 115 a row with a note and a
receipt, each left for the teardown, and 113 and 116 read back the language
they put back; 111 and 112 read nothing there. Journey 123 reads back the
rows it deletes and one row's receipt addresses, lists the Storage
emulator's objects with the same owner token, and, in a run without
journeys 92 and 95, writes a stored answer as journey 92 does; 121, 122 and
124 read nothing there.
The seeded households are `chen-home` and `trip-fund`; one made in a journey
is listed under its owner's index, `users/<uid>/households`. A copy's id is
`<author-uid>_<row-id>`, and the seeded rows this month are `tx-hh-1` onwards
under each account.

```bash
FS='http://127.0.0.1:8080/v1/projects/demo-home-account/databases/(default)/documents'
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/households"
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/transactions/<row-id>"
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/recurring/<rule-id>"
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/imports"
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/searchAnswers"
curl -s -H 'Authorization: Bearer owner' "$FS/users/<uid>/searchAnswers/<answer-id>"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/members"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/ledger"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/budgets"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/goals"
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/goals/<gid>/contributions"
curl -s -H 'Authorization: Bearer owner' "$FS/householdInvites"
```

A document that is gone answers 404; a collection with nothing in it answers
`{}`. To read a ledger by author, list the ids:

```bash
curl -s -H 'Authorization: Bearer owner' "$FS/households/<hid>/ledger?pageSize=300" |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).documents??[]).map(d=>d.name.split("/").pop()).join("\n")))'
```

### A provider that answers from the page

The venue holds no provider key, and none is ever typed or sent from it, so
no cloud reader runs here by itself. Journeys 104, 105 and 108 need one,
since a refund the cloud reads is what they drive, so they arm Gemini in the
page, through the seam journey 97 holds OpenAI at. The key read is patched
to answer a made-up value, `e2e-not-a-key`, and Gemini's SDK import is
replaced by an in-page `GoogleGenerativeAI` whose models answer from a queue
the run fills and log every request they are sent. Everything above the SDK
runs as it would for a real key: the prompt the registry renders, Gemini's
transport and its choice of handle, the answer's reader, the mapper, the
consolidation, the converter, the grader, the duplicate check, the card and
the form. State only, diagnostic-grade, and recorded as such.

Journey 96's `available.set(true)` is not enough here. It marks Claude up,
and the same flag set on Gemini builds no model: `assertVisionTransport`
throws while both handles are null (its
`if (!this.textModel && !this.visionModel)` in `gemini.service.ts`). Nor is a
fake import alone: the strategy brings the providers up again on a change of
connectivity, the drain's `cloudProvidersReady` waits on such a bring-up,
and each one reads the keys and clears Gemini when they name none
(`initializeProviders` in `cloud-llm-provider.service.ts`).

**Arming.** Only on a full load of `/import/file`, once the wizard holds its
catalogue: `ng.getComponent(document.querySelector('app-import-wizard')).categories().length`
above 0. The arm's source is kept in the tab's `sessionStorage`, under
`e2e.arm`, because a helper left on `window` dies with the page
([Signing in a seeded account](#signing-in-a-seeded-account)), and a journey
that loads a page arms again from the same text:

```js
sessionStorage.setItem('e2e.arm', `(async () => {
  const llm = ng.getComponent(document.querySelector('app-import-wizard')).importService.cloudLLMProvider;
  window.e2eProvider = { requests: [], answers: [] };
  const reply = text => ({ response: { text: () => text, candidates: [{ finishReason: 'STOP' }] } });
  let made = 0;
  const model = handle => ({ generateContent: async request => {
    const parts = request.contents[0].parts;
    const inlineDataCount = parts.filter(part => part.inlineData).length;
    window.e2eProvider.requests.push({ handle, inlineDataCount, text: parts[0].text });
    return reply(inlineDataCount > 0 ? (window.e2eProvider.answers.shift() ?? '{}') : '[]');
  } });
  llm.providerKeys.resolve = () => Promise.resolve({ gemini: 'e2e-not-a-key' });
  llm.geminiService.loadSdk = () => Promise.resolve({ GoogleGenerativeAI: class {
    getGenerativeModel() { return model(made++ % 2 === 0 ? 'text' : 'vision'); }
  } });
  await llm.initializeProviders();
  return [llm.providerStatus(), llm.resolveProvider('receiptScanning'), llm.geminiService.capabilities.vision];
})()`);
await eval(sessionStorage.getItem('e2e.arm'));
```

**Pass:** `[{ gemini: true, openai: false, claude: false }, 'gemini', true]`:
Gemini up alone, the receipt reader resolved to it, with vision.
`importService`, `cloudLLMProvider`, `providerKeys` and `geminiService` are
private and `loadSdk` protected, TypeScript's words, which the running page
does not enforce, as journey 14 says. After a load inside a journey, arm
again on `/import/file` with the last line alone.

**What answers.** A request carrying an image takes the next answer the run
pushed onto `window.e2eProvider.answers`, a JSON string in the shape its
prompt asks for, and `'{}'` once none is left; so push each answer before
its photo goes in. A request with no image is answered `'[]'`, which names
nothing: the categoriser's rows fall to their side's catch-all at 0.3, and
the form's description suggestion offers nothing.

**The log.** Each request lands in `window.e2eProvider.requests` as
`{ handle, inlineDataCount, text }`.

- `handle` is `'text'` or `'vision'` by which of the two
  `getGenerativeModel` calls built the model, the text handle's first
  (`initializeGemini` in `gemini.service.ts` builds `this.textModel`, then
  `this.visionModel`), and never by the model id: both defaults are
  the same model. A receipt read tries the text handle first and moves to
  the vision handle only past a rate limit (`visionModelsFor`, whose list
  for a receipt is `[this.textModel, this.visionModel]`), so
  a single-photo `receiptParse` logs `'text'` with an image, while Gemini's
  itemizer, `receiptItems`, asks the vision handle alone
  (`extractWithPositionMetadata`).
- `inlineDataCount` counts the `inlineData` parts of
  `request.contents[0].parts`. A *vision request* is one whose count is
  above 0.
- `text` is the first part, the rendered prompt. Match it by substring and
  never by equality: Gemini puts `JSON_ONLY_PREAMBLE` ahead of every JSON
  prompt (`renderedText` in `gemini.service.ts`).

The receipt markers come in a pair, each in one render function of
`receipt.prompts.ts`, so a request names its prompt by carrying one and not
the other: `"receiptCount": number of distinct receipts` is `receiptParse`'s
alone, and `Return each item as a SEPARATE JSON object` is `receiptItems`'s
alone. Every receipt prompt carries `money given back to the customer`, the
clause on the direction the four share. The categoriser's two prompts open
*Categorize these transactions* (an import's rows) and *Given this
transaction description* (the form's one row), each with its list under
`Available categories:` (`categorization.prompts.ts`). Grep the markers again
when a prompt changes.

**The pages it must not reach.** While armed, move only through the
header's router, among `/import/file`, `/transactions` and `/import/history`:

```js
await ng.getComponent(document.querySelector('app-header')).router.navigateByUrl('/transactions');
```

Never `/ai`: the page reads the keys through the same patched read
(`loadApiKeys`'s `await this.providerKeys.resolve()` in
`ai-settings-page.component.ts`), so its Gemini key field would show
the made-up value, and a blur there would save it to the emulator account.
Never `/dashboard`, `/reports`, `/settings` or `/search-history` either, nor
any other page whose components inject the weekly recap, the AI summary or
the insight narrative: they ask a provider as soon as one is up, or on a
press, and the fake would answer them `[]`, which they would show, cache or
store.

**A page load ends it.** The patched read, the fake SDK, the queue and the
log go with the page, and the load's own bring-up finds no key, as it always
did. A step that must reload — a 375px layout read at its size, for one —
arms again afterwards, or reads with nothing armed.

**Ending.** Every armed journey ends with the vendor read, on the page that
was armed, since a load empties the resource list:

```js
performance.getEntriesByType('resource').map(e => e.name)
  .filter(name => /anthropic|openai\.com|generativelanguage/.test(name));
```

**Pass:** `[]`, as journey 96's step 3 reads it. The fake has no transport,
so nothing could have gone; the check is that nothing did. Then
`sessionStorage.removeItem('e2e.arm')` and a reload. The made-up value lived
in the page's memory and in that one entry, and it goes with them.

### Teardown

Leave the app first, and then clear each origin the run used,
`http://localhost:4300` and, where journey 74 ran, `http://127.0.0.1:4300`,
with pre-flight check 8's script, so no session outlives the emulators that
issued it. Move one tab of each origin to a static file of it, such as
`/assets/i18n/en.json`, which boots nothing, close or move every other tab
of the app there, and run the script on the static page. A delete waits
while a page holds its database open, and a running app writes its keys
back: the fourth run of journeys 111 to 116 cleared a signed-in page and
then moved its tab, and the static page still listed the Firestore
database and held its `firestore_online_state_` key, until a second pass
there read every store empty. The delete also makes Firestore end itself
under a running page. On `/dashboard` that logged five
`[GlobalErrorHandler] FirebaseError: Firestore shutting down` errors
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
*Known gaps*) until *fix: a dashboard read that fails no longer reaches the
global error handler*, since which its five live reads stop quietly
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md));
other pages' reads were not all given that path, and a static page has
nothing to end. Nor reload the app to
leave it: check 8 reloads because a sign-in follows, and here a reload
boots the app again, signed out, and that boot opens its databases and
writes its keys back. Cookies are out of scope: one set on `localhost` is
shared by every port on it, and the session is not kept in one. Close the
tabs, stop the 4300 server and the emulators — nothing is imported or
exported, so they keep nothing — delete the sessions file, the file holding
the empty account's session record where journey 124 made one, the note of
journey 85's test PIN where one was kept, and the emulator log, and run the
ports check again, both of pre-flight check 1's commands: they print
nothing. Emulators started with their output left to firebase-tools,
rather than sent to check 4's log, write `firebase-debug.log` and
`firestore-debug.log` into the checkout's root instead; a clean stop
removes the first, and the second is deleted here. Both are gitignored.

## The journeys

| # | Journey | What only a real browser can show | Screenshots |
|---|---|---|---|
| 1 | Boot | The app starting against a real session | `01-boot.png` |
| 2 | Note lens, desktop, from the icon | The real prompt reaching the real provider and coming back parsed | `02-note-dialog.png`, `02-translating.png`, `02-translated.png`, `02-restored.png` |
| 3 | The same note from the menu | The session cache surviving a second opening of the dialog | `03-cached.png` |
| 4 | Note lens, phone | The Material overlay stack at 390px | `04-note-dialog-phone.png` |
| 5 | The lens in the edit form | The router crossing from list to form, and the lens resetting under a live control | `05-form-lens.png`, `05-form-translated.png`, `05-form-reset.png` |
| 6 | Weekly recap | A real preference write, and the card reading real last-week rows through the deployed rules | `06-recap-desktop.png`, `06-recap-phone.png` |
| 7 | Translation provider select | The preference surviving a reload as a real document read | `07-provider-select.png` |
| 8 | Review: a receipt dated before today | A real receipt read by the real provider, and the date question that holds Continue | `08-date-question.png`, `08-date-kept.png`, `08-date-picker.png` |
| 9 | Review: inline corrections | The card's editors under a real pointer, and the duplicate re-check a correction fires | `09-inline-edits.png` |
| 10 | Review at phone width | The review card at 390px with a question standing and an editor open | `10-review-phone.png` |
| 11 | Review: a tag and a location | The browser's own suggestion list behind the tag field, and the country menu over a real receipt's address | `11-tag-added.png`, `11-country-menu.png` |
| 12 | Review: a row added by hand | A blank card arriving under a real pointer with the caret already in it, and Continue held until it is filled | `12-row-added.png` |
| 13 | Review: a backup row without a date | A restored backup going in through the picker that takes one since ADR 0113, and the date question its dateless row raises | `13-backup-date.png` |
| 14 | Reminders through the worker | A real registration raising a real OS notification, and the permission state the pane reports | `14-worker-notification.png` |
| 15 | Review: split and merge | Two cards born under a real pointer from one, both wearing the receipt badge, and the merge menu folding one back | `15-split-parts.png`, `15-merge-menu.png` |
| 16 | Review: a row removed | A card leaving under a real pointer, focus landing on its neighbour, and the empty review step with Continue held | `16-row-removed.png`, `16-empty-review.png` |
| 17 | Review: a fraction from a file | A CSV's fraction landing whole under a real parse, the Split trigger it earns, the confirm step's per-currency summary, and the snackbar a bulk currency switch raises over the row it blanks | `17-csv-fraction.png`, `17-confirm-summary.png`, `17-bulk-blanked.png` |
| 18 | Camera: the capture status line | The dialog's own step line resolving from the catalogs while a real provider reads a real photo, and the thumbnail's bound `alt` | `18-camera-analyzing.png` |
| 19 | Settings: which rate rung is loaded | Which rung a real boot actually lands on, what the account is told about it, and the two failed-fetch rungs rendered in a real browser under both themes | `19-rate-line.png`, `19-expired-light.png`, `19-expired-dark.png`, `19-fallback-light.png`, `19-fallback-dark.png` |
| 20 | The wizard's processing step on a backup | The step line and the bar as a real render sequence, with no gap where a deleted step was, and nothing left standing afterwards | `20-processing-step.png`, `20-confirm-summary.png` |
| 21 | Receipt lens, desktop, from the list icon | A real stored photo decoded and laid out under the dialog's cap, and the real vision prompt coming back as a receipt rather than a summary of one | `21-viewer-open.png`, `21-translating.png`, `21-translated.png`, `21-cached.png` |
| 22 | The viewer at phone width | The only door a phone has to a receipt, and a photograph fitting a 375px viewport with its controls still reachable | `22-viewer-phone.png` |
| 23 | The viewer over the edit form | Two Material dialogs stacked by a real router-free overlay, and the form surviving underneath unsubmitted | `23-form-thumbnail.png`, `23-viewer-over-form.png` |
| 24 | Dashboard: the account's arrangement | One DOM order painting as computed desktop grid areas and as a single phone column, with no divergence between the two | `24-desktop-areas.png`, `24-phone-stack.png` |
| 25 | The dashboard layout editor: hide, move, reset | A hidden card composing nothing in the running page, a keyboard move landing with the announcer's own words, a real reload holding the arrangement, and Reset deleting the account's preference rather than freezing today's default | `25-hide.png`, `25-moved.png`, `25-reset.png` |
| 26 | The dashboard layout editor at phone width, in both themes | Every row, switch and move control inside a 390px viewport, and the selected and disabled states distinct in light and dark | `26-phone-editor.png` |
| 27 | The transaction form: a purchase split across categories | A held submit while the split cannot stand, a remainder that recomputes with every part, three real rows sharing one group id, the badge reaching assistive technology, and the dashboard chart crediting each category | `27-split-form.png`, `27-parts-listed.png`, `27-part-confirm.png` |
| 28 | Settings: the accessibility toggle-groups share their row | The font-size group's three segments distributed as evenly as the theme toggle beside them, at the group's own capped width | `28-font-scale-toggle.png` |
| 29 | The repaired grids at tablet and desktop | Declarations a browser was silently dropping now producing real columns, on the widths a 756px Karma window cannot see | `29-reports-grids-768.png`, `29-reports-grids-1280.png`, `29-settings-ai-grids-1280.png`, `29-filter-grid-1280.png` |
| 30 | The tab strips scroll | A strip driven by a real scroll, a real click and real arrow keys, with no chevrons anywhere in it | `30-budgets-strip-375.png`, `30-reports-strip-375.png`, `30-reports-strip-1280.png` |
| 31 | Every route at the account's own font scale | The layouts at 1.3 as the account actually renders them, against the same page at 1.0 | `31-nav-labels-375.png`, `31-amounts-375.png`, `31-model-selects-375.png`, `31-period-picker-375.png` |
| 32 | The papercuts: targets, floors and a fallback | Tap targets and a table floor measured in a real layout, and Material's own touch target underneath two of them | `32-table-floor-768.png`, `32-sidebar-nav-1280.png`, `32-budget-menu-375.png`, `32-avatar-fallback.png` |
| 33 | Import review: the duplicate check reads the account | A twin outside anything this session browsed, found by a real import against a real cache | `33-duplicate-banner.png` |
| 34 | Recurring: the day the dialog offers | A real rule's own day standing in the select under the new first option, and a Cancel proving that opening the dialog rewrites nothing | `34-day-select.png` |
| 35 | Recurring: a resume the rule refuses | A real rejection reaching the screen as its own sentence instead of an unhandled rejection, over a rule whose stored fields do not move | `35-resume-refused.png` |
| 36 | A receipt queued offline drains with its photo | A real receipt taken by the queue with no connection and written on the way back, arriving in the list carrying the photo that was queued | `36-queued-offline.png`, `36-drained-row.png` |
| 37 | Dashboard: the Upcoming card counts what it left out | The card's own line rendered in both plural forms and beside the empty state, in the page the account actually sees | `37-older-note.png` |
| 38 | A queue closed for an upgrade says so | A tab told to close its queue reporting it on the page rather than only in the console, with the drain control disabled behind it | `38-queue-closed.png` |
| 39 | The backup file carries what erasure takes | A real export of a real account, read back as JSON, holding the five sections the cascade used to remove without offering | `39-restore-preview.png` |
| 40 | The deletion dialog says what the backup covers | The sentence shown at the point of no return, naming what the file carries and the three kinds it cannot | `40-delete-gate.png` |
| 41 | A scanned field's verification flag is announced | An attribute Material writes at construction, which only a rendered page can show: the flag's own `aria-hidden` on a real scanned transaction | `41-verify-flag.png` |
| 42 | Each split part's remove button names its row | Two buttons in one real form reading different names, and a type change dropping a part with the live region carrying the count | `42-remove-names.png`, `42-dropped-announced.png` |
| 43 | The theme toggle's checked segment carries no empty strip | Material's reserved checkmark space, measured in a real layout at the width the container query answers | `43-toggle-padding-375.png` |
| 44 | The dropzone speaks the account's language | Two messages that were English literals in the source, resolved from the catalogs in the page | `44-dropzone-message.png` |
| 45 | The three chips read in dark mode | A contrast ratio a script computes from tokens, checked against what the browser actually composites on a real card | `45-chips-dark.png`, `45-chips-light.png` |
| 46 | A receipt is graded and offered its own type's categories | The categoriser's real request body for a real receipt — or its absence — and the card's flags against the grades the provider returned | `46-review-card.png` |
| 47 | The backup door checks the category | A backup naming a category this account lacks landing on each row's own side's catch-all, flagged for review | `47-backup-catch-all.png` |
| 48 | The review card announces | The live region's own text after each change on a real card, and one voice where a snackbar already speaks | `48-announced.png` |
| 49 | The held Continue reveals | A press on a button that reads disabled, scrolling to the row that holds it and putting the caret in its empty field | `49-revealed-row.png` |
| 50 | The sealed steps | The lock on every step header while a real write runs | `50-sealed-headers.png` |
| 51 | An off-list currency | A code typed into a real dialog reaching a review row and the form's select, and a closed select's arrow key opening nothing | `51-code-dialog.png` |
| 52 | Remove asks for an edited row | The question over a row carrying work made on the card, and Cancel keeping it | `52-remove-question.png` |
| 53 | The CSV round trip | A real export's header, and a file in that shape imported with its categories and a tag containing the separator | `53-csv-preview.png`, `53-csv-rows.png` |
| 54 | One figure, one rate | Two surfaces agreeing over the account's real rows, and the caption on the figures that cannot read a snapshot, at phone width | `54-rate-caption.png` |
| 55 | The rate line tells the time | The time a table was fetched, in the account's own clock format | `55-rate-line.png` |
| 56 | Progress indicators and the row button | Accessible names in the rendered tree, and a row's keyboard and pointer paths at phone width | `56-row-focus.png` |
| 57 | The colour pairs where they are painted | Computed colours against the backgrounds actually behind them, in both themes | `57-pairs-dark.png`, `57-pairs-light.png` |
| 58 | Boot as Alex (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. A seeded session on the committed emulator serve, landing on the household setup with its navigation in place | `58-setup.png` |
| 59 | Create and rename (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. A household formed through the rules in one commit, its figures against the account's own Transactions page, and the longest name the rules take | `59-member-view.png`, `59-renamed.png` |
| 60 | Invite (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. The real callable in its region answering with its reasons, the mail that cannot go, and the inviter's cap | `60-pending.png`, `60-refused.png`, `60-cap.png` |
| 61 | Join as Sam (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. A second account joining through the disclosure and reading the first one's rows through the rules, in its own currency, with nothing to press | `61-disclosure.png`, `61-joined.png` |
| 62 | Plans (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. Every member's budgets and goals as cards with no control left in them | `62-plans.png` |
| 63 | Widths and themes (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. The household page at phone and desktop width in both themes with the longest names the rules take, and the period selector's segments and strip at 375px | `63-phone-light.png`, `63-phone-dark.png`, `63-desktop-dark.png`, `63-period-375.png` |
| 64 | Leave, rejoin, remove, decline (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. Each way a membership ends, seen from both accounts and read back past the rules | `64-left.png`, `64-removed.png`, `64-held.png` |
| 65 | Dissolve (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. The typed confirmation, and nothing of the household left in the database | `65-typed-confirm.png`, `65-setup.png` |
| 66 | Offline and regression (emulators) | **Superseded by 68–77**: it drove the household design of PRs #462 and #463, whose members read each other's whole records. The offline note and refusal, and the personal pages unchanged beside the household | `66-offline.png` |
| 67 | A household formed and dissolved live (production, after the merge) | **Superseded by 78**: it formed a household of the design merged in PRs #462 and #463 (ADRs 0152–0156). The deployed rules admitting a real household, the deployed callable answering in its region, and the account left as it was | `67-member-view.png`, `67-setup.png` |
| 68 | The switcher (emulators) | One account in two households: the header's switcher, an address that follows the choice, focus landing on the view that came in, and only the rows each household was given | `68-chen-home.png`, `68-trip-fund.png` |
| 69 | Sharing from the row menu and the form (emulators) | A private row shared and unshared through the real controls, and the copy another member reads holding the basics and nothing of the note, tags or place | `69-shared-chip.png`, `69-copy-for-sam.png`, `69-form-chips.png` |
| 70 | Bulk select (emulators) | Rows chosen in select mode, shared and unshared in one run each, with its progress and one notification per run | `70-selected.png`, `70-shared.png` |
| 71 | Offline share and unshare (emulators) | The offline messages on every sharing path, a bulk share that writes its copies only once the device is back, and the reconnect sweep writing them | `71-offline-stop.png`, `71-offline-bulk.png` |
| 72 | A household budget excludes a private row (emulators) | A budget in its own currency counting another member's shared row at today's rate and no member's private row, from both members' views | `72-food-budget.png` |
| 73 | A goal with a linked copy and contributions (emulators) | *Count toward…* on one's own copy, contributions added and deleted, and the progress both members read | `73-holiday.png` |
| 74 | Remove and leave (emulators) | Two accounts signed in at once on two origins: a removal the owner's page purges while the removed member's page shows the loss and moves on, and a member leaving | `74-removed.png`, `74-loss.png`, `74-left.png` |
| 75 | Dissolve (emulators) | The typed confirmation, the household's plans and copies gone, and the backstop trigger removing a copy no client could reach | `75-typed-confirm.png`, `75-setup.png` |
| 76 | Erasure (emulators) | An account in two households erased from Your Data (`/data`), and nothing of it left in either | `76-before-erase.png`, `76-after-erase.png` |
| 77 | Widths, themes and axe (emulators) | The switcher, the bulk bar and the plans dialogs at 320px, 375px and desktop in both themes, and axe over each | `77-switcher-320-light.png`, `77-bulk-bar-320-dark.png`, `77-budget-dialog-375-dark.png` |
| 78 | Two households live (production, after the merge) | The deployed rules and indexes admitting households, a copy and its removal, the deployed callable answering in its region, and the account left as it was | `78-switcher.png`, `78-shared-row.png`, `78-setup.png` |
| 79 | Review: a refund's type flag and the category that follows the toggle (emulators) | The flag on a real review card's type toggle and the name it gives the button, a flip filing the category on the new side with the live region saying so, the card at a real 375px phone width, what the import writes past the rules, and the form's own flag inside its checked type segment, the group unmoved | `79-type-flags.png`, `79-category-followed.png`, `79-review-375.png`, `79-form-flag.png` |
| 80 | Another tab changes the account (emulators) | Two tabs of one origin sharing a session on `/transactions`: another tab's swap, sign-out and sign-in each reloading this one onto the new account with nothing reported on the way out, and a tab's own sign-out reloading nothing | `80-reloaded-as-sam.png`, `80-signed-out.png`, `80-dashboard-as-alex.png` |
| 81 | Colours follow the theme (emulators) | Every surface the theme tokens reach measured as painted, in both themes and with high contrast on, the chart's edges following a theme switch, and seven routes at a real 375px width with nothing scrolling sideways | `81-dashboard-light.png`, `81-dashboard-dark.png`, `81-budgets-dark.png`, `81-dropzone-375-dark.png` |
| 82 | A category's colour on every surface (emulators) | A category's glyph on each surface it is drawn on — tiles, a legend, select panels at rest and active, a dialog's icon grid, a household dialog — in both themes switched through the service the chip and the pipe read, a paused rule at full strength, and row menus that name their rows | `82-recurring-paused-dark.png`, `82-category-select-light.png`, `82-category-dialog-dark.png`, `82-household-select-dark.png` |
| 83 | The papercuts: bounds, Retry, a lost share, a neutral zero, landmarks (emulators) | A year view refusing the years outside the account's own bounds, a Retry over a real failed count with focus and the live region after it on desktop and phone, a share flag gone from a real URL, a zero in no colour, and the names a screen reader lists the landmarks by | `83-year-bounds.png`, `83-totals-retry.png`, `83-share-lost.png`, `83-recap-zero.png` |
| 84 | The card menu (emulators) | A card moved and hidden from its own menu, focus and the announcement after each, the stored layout read back past the rules holding only what changed, ids from a later build surviving an edit, and the rail's titles kept whole | `84-card-menu.png`, `84-chart-hidden.png`, `84-rail-1024.png` |
| 85 | The links a reminder opens (emulators) | A bill link landing on its focused row from a cold cache, a rule past the fortnight sent to the rules, the recap's region focused, and a link that comes through the lock screen | `85-bill-focused.png`, `85-not-upcoming.png`, `85-recap-focused.png`, `85-after-unlock.png` |
| 86 | Shortcuts and the install offer (emulators) | `?`, the header's palette button and the one-time hint in a real header at three widths, chords that never split, and the install card raising a held prompt once | `86-hint.png`, `86-shortcuts-first.png`, `86-install-card.png` |
| 87 | The removal sweep (emulators) | A menu, a dialog, a select and a datepicker still moving under the real providers with the animations runtime gone, the one worker a real origin registers, a scan queued offline whose drain on `online` starts and fails for want of a provider, and the page-cap notice at a real 375px | `87-queued-offline.png`, `87-page-cap-375.png` |
| 88 | The folds (emulators) | An exact tie between two categories on the real dashboard in id order, the times one formatter writes on two pages in two languages, the report chart's figures, and a file over the intake's ceiling refused out loud below the zone | `88-category-tie.png`, `88-history-ja.png`, `88-refused-11mb.png` |
| 89 | Opaque row ids (emulators) | Postings the claim wrote at 32-hex ids, read back past the rules and one recomputed outside the app from its rule's salt, a shared posting's copy at `{uid}_{hex}` the rules took and the household page renders, and a queued scan's seed | `89-shared-posting.png`, `89-household-copy.png` |
| 90 | Salted postings, stalled rules and one read (emulators) | Each posting's id rebuilt outside the app from the salt its rule holds, read as the owner, with the unsalted digest naming no row; a shared posting's copy naming the salted id; two rules that cannot advance, one already posted under an old id, left unwritten across two loads; and one read of a queued entry between its two status writes | `90-stalled-rows.png`, `90-queued-offline.png` |
| 91 | Import History in the reader's language (emulators) | Two whole-import failures written past the rules, read as sentences about the record in Japanese, Traditional Chinese and English with none of their stored English, and a drain that failed for want of a provider read in the third language | `91-whole-import-ja.png`, `91-whole-import-tc.png`, `91-whole-import-en.png` |
| 92 | One tie rule (emulators) | A tie in category id order on the Categories tab, in its accordion and legend on both sides of the real toggle; the new-category chip naming the lower id; and a stored answer refreshed on the history page to its groups in id order, rolled up and named | `92-categories-tie.png`, `92-income-tie.png`, `92-new-chip.png`, `92-answer-refreshed.png` |
| 93 | A schedule out of range (emulators) | A rule stored outside its ranges taking a pause, refusing a resume with a sentence about its schedule in English and Japanese that asks for a save, opening in the edit dialog on a day the dialog can show, saved into range through the rules and then resumed with nothing posted, and a hand-built backup restored through the data page's real input that skips one | `93-resume-refused-en.png`, `93-resume-refused-ja.png`, `93-edit-day-unset.png`, `93-edit-day-unset-r3.png`, `93-resumed-after-save.png` |
| 94 | A refused import (emulators) | A refusal before the record opened leaving the reviewer on Confirm with every row, one after it reading in Japanese and leaving for Import History with no way Back to Confirm, its card showing no figures, and a finished import's review gone from the real history | `94-not-started-en.png`, `94-refused-after-rows-ja.png`, `94-whole-import-card-fixed.png`, `94-refused-after-rows-ja-r3.png` |
| 95 | A cold catalog (emulators) | A Refresh on the history page over an emptied catalog signal reading the stored categories once, a built-in child rolled into its parent in what it stores, and the groups the emptied signal cannot name read in the reader's language | `95-cold-refresh.png`, `95-cold-refresh-unknown-ja.png` |
| 96 | The Claude list (emulators) | Claude Sonnet 5.5 in a real model select beside one Recommended, and one switch on a fresh origin storing every model id, with no request to a vendor | `96-claude-list.png` |
| 97 | The page's own sign-out during a bring-up (emulators) | The header's real Sign Out, landing on `/login` with no reload while a bring-up is held at OpenAI's import, and that import, released only after the reset, arming nothing for the account that left | `97-signed-out.png` |
| 98 | An unknown category in Japanese (emulators) | A category no catalog holds named 不明 where a Japanese reader meets it: the dashboard's legend and its spoken name, the Recurring tab, both report tabs and the donut, the three CSVs from Reports, and the data page's own CSV read back through its real preview | `98-legend-unknown-ja.png`, `98-recurring-unknown-ja.png`, `98-breakdown-unknown-ja.png`, `98-csv-preview-ja.png` |
| 99 | A key saved while Sync Now drains (emulators) | A real press of Sync Now during a held key save leaving the scan processing, its retries unspent, until the save lands; a double press raising one notice for one sync; and a refused save's own sentence in Japanese and in English | `99-history-no-provider-ja.png`, `99-key-save-refused-ja.png`, `99-key-save-refused-en.png` |
| 100 | The filters read All (emulators) | The five filter selects reading *All*, floated and whole, in a real layout in English and Japanese, a choice and *All* putting the list back, and the resting labels inside their boxes at 1024px and at a real 375px | `100-filters-all-en.png`, `100-filters-375.png`, `100-filters-all-ja.png` |
| 101 | The datepicker and the bottom bar in the account's language (emulators) | A Japanese account read in an English browser: both filter dates, their toggles and the open calendar in the account's words and date format, a switch of language or format re-rendering them with no reload and through the same adapter, a typed date read in each order, quick add following a switch made with it open, a household goal's dialog refusing a day that does not exist and a recurring rule's cleared start holding Save, and the dashboard tab on one line in a real 375px bar | `101-filters-ja.png`, `101-calendar-ja.png`, `101-quick-add-tc.png`, `101-bottom-bar-375.png` |
| 102 | Material's words and the reports' amounts (emulators) | The import wizard's finished step and the sortable headers' description spoken by the catalog in Japanese, and a yen row and a dollar total in the reports written by the account's formatter in Japanese and in Traditional Chinese | `102-stepper-ja.png`, `102-category-panel-ja.png` |
| 103 | An account with no name (emulators) | An empty name read as a catalog word on each page that shows one — the dashboard, the header menu, Settings and the household's chips — in three languages, a typed name greeting by its first word, a stored *User* left alone, and the member document the household page rewrites | `103-settings-no-name.png`, `103-household-a-member.png` |
| 104 | A refund the cloud reads, in the form (emulators) | The form's own Scan Receipt strip with a provider up, a real `receiptParse` request carrying the direction, a refund filling the form as Income with its flag inside the checked segment and the group unmoved at 1024px and at a real 375px, and real clicks on the toggle saying what each did to the category | `104-form-refund-flag.png`, `104-form-toggle-375.png`, `104-form-restored.png` |
| 105 | A refund the cloud reads, through the camera and the wizard (emulators) | Gemini's itemizer carried through the real camera and wizard onto a flagged Income card on its side's catch-all, the categoriser's real request offering that side alone, and an import whose photos the page refused, counted on its record and in one notice | `105-camera-refund-card.png`, `105-wizard-refund-card.png` |
| 106 | A second flip, a same-side merge, and a late catalogue (emulators) | Rows handed over before the catalogue loaded filed on their sides when it arrives, said once; a row flipped twice on a real card landing back on its category at its grade; a merge re-filing a survivor that stays on its side; and the counts the import records | `106-second-flip.png`, `106-merge-refiled.png` |
| 107 | Import History counts what the review saw (emulators) | Every count a record carries on a tile of its own on a real card, in three languages, and the cards whole at a real 375px with axe finding nothing | `107-history-counts-en.png`, `107-history-counts-ja.png`, `107-history-counts-tc.png`, `107-history-375.png` |
| 108 | A queued refund drains onto its own side (emulators) | A scan queued offline and drained on a real `online` through the page's provider over an emptied category signal, written as income on the income side's catch-all | `108-drained-refund.png` |
| 109 | A shared file lands in the upload area (emulators) | Stash rows written as the share-target worker writes them, drained on a real load into the dropzone's row and thumbnail and the wizard's selection alike; kept through a pick and a real Remove named for its file; a second share joining the open wizard; the shares the gate refuses named in one alert, rewritten in a live switch of language; two photos of one name each keeping its own preview; and a photo row's name column at a real 375px | `109-shared-row.png`, `109-after-remove.png`, `109-second-share.png`, `109-refused-share.png`, `109-same-name.png` |
| 110 | The shipped parser on a rendered review card, diagnostic-grade (emulators) | The device's reading of a total over a regular price in parentheses and of a priced line over its total, built in the page by the shipped parser and carried through the camera's converter onto a real review card, the aside's amount flagged by a sentence that names the scan | `110-aside-flag.png`, `110-priced-line.png` |
| 111 | The upload area's one control (emulators) | One tab stop on the empty upload area under a real Tab, the ring its zone draws round Browse inside a real clip in both contrasts, and the picker asked once for a real key or a real click anywhere on the zone and never from its list | `111-browse-ring.png`, `111-csv-dropped.png`, `111-ring-high-contrast.png`, `111-ja.png` |
| 112 | Photos numbered among photos (emulators) | Badges, arrows and names that count photos among photos in a real pick with a CSV in it, in three languages, and a real drag on a handle and a real click on an arrow stepping a photo past the CSV, which keeps its place | `112-csv-then-two-photos.png`, `112-after-handle-drag.png`, `112-ja.png`, `112-tc.png`, `112-a-csv-b.png`, `112-after-up-click.png` |
| 113 | A goal card at rest, and its names (emulators) | Every resting line of a real goal card and the Goals tab's hint painted in the muted token at full opacity in four palettes, and the card's Edit and Delete named for their goal in three languages | `113-goal-light.png`, `113-goal-dark.png`, `113-goal-dark-hc.png`, `113-goal-light-hc.png`, `113-goal-ja.png`, `113-goal-tc.png` |
| 114 | The forecast's notes (emulators) | The forecast's note, its bucket note over a long range and its rate caption painted in the muted token at full opacity in four palettes, beside a chart drawn in the palette the page is in | `114-forecast-30d-light.png`, `114-forecast-year-90d-light.png`, `114-forecast-year-90d-dark.png`, `114-forecast-year-90d-dark-hc.png`, `114-forecast-year-90d-light-hc.png` |
| 115 | Names that tell items apart (emulators) | A slider and a switch named by their words, Sign out named at a real 375px, a review card's fields and overrule, the search removes, the list's note and receipt buttons and a goal's item deletes each named for its item, and the filters' toggle saying what it opens and Save search whether its box is open, all read in a real layout | `115-budget-slider.png`, `115-ai-auto-sync.png`, `115-settings-375-sign-out.png`, `115-review-two-rows.png`, `115-not-a-duplicate.png`, `115-save-search-ring.png`, `115-search-suggestions.png`, `115-list-note-receipt.png`, `115-goal-item-deletes.png`, `115-filter-toggle.png` |
| 116 | Sentences end in the reader's stop (emulators) | A Japanese reader's date sentences joined by 。 on a real review card and on the form's scan flag and its tooltip, read through the provider's real prompt answered from the page, the keep button named first by the words it shows, and focus back on the menu's button once the form its entry opened is cancelled | `116-card-keep-date-ja.png`, `116-form-verify-tooltip-ja.png` |
| 117 | Totals read by where their figures are printed (emulators, diagnostic-grade) | A coupon, round cash, an unmarked change and a bare total over its parts each reach a real review card as the total with the scan's flag on the amount, in three languages; a spaced sign and a subtotal with its tax reach it unflagged; and the flag stands clear of the figure it asks about | `117-coupon-flag.png`, `117-round-cash.png`, `117-spaced-sign.png` |
| 118 | Dates that take no price, a total with no mark, asides and a code-only receipt (emulators, diagnostic-grade) | A date printed after a spaced price, wrapped onto two lines or year first with two digits leaves the total its own; a total printed with no currency mark reaches a real review card as the total, asked about; a lost parenthesis and a refund printed as an aside ask about the type; a model that reads the cash on a receipt with a code and no sign is disputed; and a lone card is shown whole at phone width | `118-bare-total.png`, `118-aside-type.png`, `118-lone-card.png` |
| 119 | Review sentences that name where a grade came from (emulators) | The review card's category dot naming what graded the category — the file, the reviewer, memory, a backup — and quoting no percentage for them, with an unsourced answer saying so, on a real review card in three languages | `119-file-and-unresolved.png` |
| 120 | The reader's language, late: a sort, a filter date, an open calendar and a tab link (emulators) | Descriptions sorted as the account's language orders them and again after a switch, From refused with a reason a reader can see and hear, an open calendar's close button in the new language, and a budgets tab link followed while the page is open | `120-sort-tc.png`, `120-from-refused.png` |
| 121 | Names per item and per sibling, holding the words they show (emulators) | Controls stamped once per item and siblings that show together each named by their item or by what they act on, holding the words they show, on real goal cards, a real review card, import record, insight cards and receipt manager, the dashboard and the AI page, in three languages; the save box's caption on its pill in four palettes; and focus on the checked toggle after a real Enter clears the period chip | `121-goals-1024.png`, `121-review-names.png`, `121-ai-names.png`, `121-save-caption.png`, `121-thumbnails.png` |
| 122 | The upload area: a CSV that holds still, a slot where a photo will land, and measured chips (emulators) | A CSV's row unmoved while a photo is held past it and a real pointer's drag, the empty slot and the lifted row as a browser paints them in four palettes and at two widths, the handle's and arrows' targets, and the receipt-or-statement chips scored in four palettes, a second press keeping the pick | `122-mid-drag.png`, `122-real-drag.png`, `122-phone-drag.png`, `122-chips.png` |
| 123 | A focus indicator inside every button, focus and Undo after a delete, and a quiet dashboard (emulators) | Material's indicator inside eleven kinds of button after a real Tab, scored in four palettes; a row deleted by real keys and a real swipe leaving at once with focus on the row now in its place, its notice above a real bottom bar, and Undo bringing it back; the delete made real when the window ends, on leaving and before a sign-out, with no request for an emptied receipt slot; and a real Firestore shutdown under the dashboard reaching no global handler | `123-indicator-fab.png`, `123-deleted-notice.png`, `123-phone-notice.png`, `123-swipe-drawer.png` |
| 124 | Headings one level apart, focus handed on, and a stylesheet without spec-only rules (emulators) | Every page's and tab's headings one level apart, as Alex and as an account with no data, at two widths and in both themes; the shared focus hand-off after real keys on the layout editor and the receipt viewer; and a served stylesheet with no spec-only rule, its alias utility painting its token, beside the sign-in page's one heading | `124-outline-dashboard.png`, `124-empty-dashboard.png`, `124-login.png` |

Screenshot names are the journey number and what is on screen; a re-run
overwrites rather than accumulating. A partial re-check after a fix adds
`-r` and its run's number, `-r3` for a third run, so its shot sits beside the
one it re-checks rather than replacing the evidence of what was found; a
shot whose content is new takes a name of its own, as
`95-cold-refresh-unknown-ja` does.

### 1. Boot

Open `http://localhost:4200`. The dashboard renders signed in, with real
figures rather than a loading state that never resolves. Reload once.

**Pass:** no new `error`-level console entries across the reload, counted as
described above.

### 2. Note lens, desktop, from the icon

Desktop width — at least 1024px. The list swaps to the table at
`min-width: 768px`, so anything wider is safe and a narrower window silently
runs journey 4 instead.

Transactions → a row whose note is in a script the app's current language does
not read → the note button on that row (the notes icon, named *View note for
{description}*, journey 115) → the note dialog: the transaction's description
as a subtitle, the note at full length, line breaks intact → **Translate**.

**Pass:** the spinner appears, then the panel: the marker reading *Translated
from …* with the source language named, a translation that keeps every line of
the original, and the original itself hidden — the dialog steps its own copy
aside while the lens is showing a translation, rather than stacking two copies
of the same text. **Show original** puts it back and removes the panel.

Four shots, in that order: the dialog before, the spinner, the translation,
the original restored. The spinner is the one that has to be caught live.

### 3. The same note from the menu

The same row's actions menu (⋮) → **View note** → the same dialog → Translate.

**Pass:** the translation appears immediately, with no spinner. The service
caches by note text for the session, so the second ask costs nothing. A
spinner here means the cache is not being hit and the account is paying twice
for the same answer.

### 4. Note lens, phone

A 390px-wide viewport (device emulation, or a window narrowed to 390 CSS
pixels). Below `min-width: 768px` the table is replaced by the mobile row
list, and the note is reached through the row's trailing overflow menu →
**View note**. Prefer a genuinely narrow window to emulation where the choice
exists — see [Panes and viewports](#panes-and-viewports).

**Pass:** the dialog fits — with it open, in the console:

```js
document.documentElement.scrollWidth === document.documentElement.clientWidth;
```

`true`. A long unbroken note in a foreign script is the case that has pushed
dialogs wide before, so use one.

### 5. The lens in the edit form

Desktop. Click the row itself → the edit dialog → the lens sits beneath the
note field → Translate → the panel appears. Now append one character to the
note.

**Pass:** the panel resets to the Translate button. The lens watches the note
it was handed, and a translation of text that no longer exists must not be
left standing beside the edited note.

Three shots: the lens under the note field, the panel after Translate, the
panel reset after the edit.

Leave by **Cancel**. Never Save: the note has been altered by this journey, and
saving would write the run's stray character to a real transaction.

### 6. Weekly recap

Settings → Profile → **Weekly recap**, between the bill reminders and the
usage statistics → switch on.

**Pass, in order:**

- No permission prompt appears. On the web the card needs nothing from the
  operating system; the Monday nudge is a notification, and notifications are
  the installed app's business ([reminders.md](reminders.md)).
- Dashboard: the card sits directly under the budget alert banner, showing
  last week's spend, the change against the week before, up to three leading
  categories, the budgets line and the bills line — and the narrative
  paragraph when a provider key exists and the account's grounding level is
  not `off`. The card is whole without the narrative; a missing paragraph is
  not a failure ([rag-insights.md](rag-insights.md)).
- Close the card (×) → it goes → reload → it stays gone. The dismissal is
  device-local and keyed by the recapped week's Monday.
- Settings → switch off → Dashboard → no card.

**Precondition:** the card only appears when last week had something to say —
at least one transaction in it, or spend in the week before. On a genuinely
quiet week nothing renders and the journey proves nothing; run it on a week
with data, or record it as skipped and say why.

Take the card at desktop and at 390px.

### 7. Translation provider select

Settings → **AI Processing** (`/ai`) → the **Provider Preferences** card → the
fifth select, **Note Translation**. Choose another configured provider →
reload → the choice is still there → set it back → reload → confirm the
original value.

**Precondition:** the Provider Preferences card only renders when more than
one provider is configured. With a single key there is nothing to choose and
the journey is skipped rather than faked.

### 8. Review: a receipt dated before today

Open the wizard: the Add menu's **Import from File**, or `/import/file` typed in.
The route is a child of the layout route, a page of its own — `/ai` is the
sibling settings page, not a parent of it.

Feed `jp.png` to the dropzone as [Fixtures](#fixtures) describes → *What are
these images?* appears with **Receipts** already chosen (a statement would
keep one row per line instead of collapsing the receipt into one transaction)
→ **Process with AI** → the processing step runs against the real provider →
**Continue** → Review.

**Pass:** the row's date button is amber, reading *Aug 14, 2026* — the date in
the app's own language — with the warning glyph in place of the calendar one
and no caret: it opens a modal picker and says so on `aria-haspopup="dialog"`,
while the currency chip beside it is the one that wears a caret for its menu.
The question chip *Dated Aug 14, 2026 — keep it?* sits in the card's extras,
bordered amber; hover the flag and the reason reads *This receipt is dated
Aug 14, 2026, not today. A wrong day files it where you will not see it —
keep it, or pick another day.* Hover the chip's Keep half and its tooltip
reads *Dated Aug 14, 2026 — keep it?*, the chip's own words, and then the
same two sentences: the button's whole name. The button carries no
`aria-describedby`: the CDK adds none for a tooltip that says what the name
says. The name used to open with the reason and end in *Keep Aug 14, 2026*,
so a speech-input user saying the words on the chip did not reach it;
before that, the tooltip showed the reason alone and the button was
described by it, so a screen reader heard the reason twice. Below the card
the hint *Check 1 date before continuing* stands where Continue is
disabled.

Tap **Keep**: the chip goes, the date button turns green and swaps the glyph
for a check, its name now leading with *Date checked*, the hint goes, and
Continue enables. The header's **Keep all dates** answers every row still
asked in one tap; it is there only while a question is, so on a single
receipt it leaves with the first Keep.

On a re-run, take the picker first: the chip's calendar button — and the date
button itself — opens the touch picker on August 2026 with the 14th active.
Pick today: the button reads today's date, checked, and the question is
settled the same way Keep settles it, because a picked day and a kept day
clear the same marks.

Three shots: the question standing, the row after Keep, the picker open.

The confirm step has a *Dates to check* card for the same count, but it is
reachable only through the camera hand-off's non-linear stepper. A run that
starts at the dropzone never sees it, and its absence is not a failure.

**When the provider is down.** This has already happened once: the model
answered 503 twice across every feature, and the wizard classified it
correctly — the error-server card, *Service Unavailable*, the
temporary-unavailability copy, Try Again and Back. That is an upstream
outage, not a branch defect, and it blocks the journey rather than failing it.

The rest of the journey can still be driven without the wire, by handing the
wizard a result through the camera hand-off door it already reads on entry
(`history.replaceState` with the hand-off state, then reload) — the same door
the smoke spec uses, driving the real card in a real browser. Everything below
the extraction was proved that way on the first run: the button, the question
chip, the hint, both disabled states, the seeded picker, Keep, and the
editors.

What that substitute does **not** prove is the one thing only this journey
can: a real prompt, a real key, a real answer parsed by the real client, and a
real receipt's date arriving on the card. Record the run as blocked, and
re-run journey 8 in full on the final pass, when the model answers.

### 9. Review: inline corrections

The same review, on the same row. Every editor here is a trigger that swaps
itself for an input and swaps back on the way out, so nothing is committed by
the act of opening one.

- **The amount.** Tap it → the field opens with the caret already in it and
  the sign left outside, where the type toggle owns it → type `540` → Enter →
  the row reads *-¥540*, an amount flag beside it is gone (a hand-typed
  figure settles the reading), and focus is back on the amount trigger, which
  now names the new value. Escape leaves the figure alone.
- **A fraction on a yen row.** Type `538.4` → Enter → the row reads
  *-¥538*: the figure is rounded to what the currency stores before it
  lands, and the trigger names the rounded value. `0.4` is refused — the
  field stays open, marked invalid, *Enter an amount — at least ¥1* beside
  it, and Escape is the way out.
- **The description.** Tap it → edit → Enter. An emptied field is a reviewer
  starting over, not a row that reads as nothing: it closes and changes
  nothing.
- **The category.** The chip beside the currency opens the category menu →
  pick another → the chip's icon, name and confidence dot all follow the
  choice, the dot going green because the reviewer's own pick is the confident
  one.
- **Notes.** This row came with the reader's own note, so its box is already
  on the card — a row with none shows a **Notes** button that opens the same
  box. Extend the note, then click away: it is filed on the way out, not
  keystroke by keystroke, and the box stays up as a filed note with the row's
  editing slot empty.
- **A currency switch.** The currency chip's menu → **USD** → the row reads
  *-$538.00*: the figure is whole in both currencies, and the dollar renders
  the two places the yen does not. Type `12.34` into the amount → *-$12.34* →
  the menu again → **JPY** → *-¥12*. The figure follows the currency it is
  stored in, and a switch rounds it to what the new one holds rather than
  converting it — nothing on this card converts anything. A switch that moves
  the amount — `12.34` to `¥12` here — sends the row back through the
  duplicate check on the same rule an amount edit follows; a switch between
  figures already whole in both currencies fires nothing. Type `538` back
  before leaving, so journey 15 finds the printed total on the row it splits.

An edit to the date, amount, type or description sends that row back
through the duplicate check, and so does a currency switch that moves the
amount. A verdict of *Duplicate* deselects the row and the badge's × (*Not
a duplicate — import* and the row's description) overrules it; a re-check
that cannot reach history says so once, in a snackbar — *Couldn't re-check
for duplicates — the earlier verdict stands.* Neither is guaranteed with a
one-receipt fixture against a real account: they are what to recognise if
they appear, not part of the pass.

Leave by the review step's **Back**, then the wizard's own back arrow to
Transactions. The processing step behind the review offers Continue and
nothing else once it has succeeded, so the stepper's header is the only way
further back — and neither route imports anything.

**Pass:** every correction shows on the card, and nothing reached the account
— Transactions is unchanged and `/import/history` has no new run. Import is
never pressed.

One shot: the card carrying the corrections.

### 10. Review at phone width

390px, or the pane's own width where it is already narrower — see
[Panes and viewports](#panes-and-viewports). The same review, with the
question chip standing and an editor open — the tag editor, whose field
stands in the extras row beside the chips already on it.

**Pass:** nothing spills sideways. With the editor open, in the console:

```js
document.documentElement.scrollWidth === document.documentElement.clientWidth;
```

`true`. At phone width the meta row wraps: the date chip, the currency chip
and the type toggle take as many lines as the card's width leaves them.
Below 600px the wizard trims the 24px a side Material pads each step's
content with to the 5px the upload area's focus ring needs at its widest,
3px and its 2px offset under high contrast, drawn round the zone while
Browse has keyboard focus (journey 111), and takes those back out of its
own gutter (`import-wizard.component.scss`), so at 375px the card is about
273px wide and its content column (`.card-main`) about 189px; before that
rule the column was 141px, and every chip stood on a line of its own
([ui-overflow.md](ui-overflow.md), where journey 79's 375px step measures
it). How the row wraps is the meta row doing what it is built to, not a
failure; no threshold for it is pinned anywhere, so do not read one off a
single run. The chips and the editors keep their 40px tap targets at every
width.

Two more readings, in journey 15's order: with the split field open on the
card, and — once the split has made two — with the merge menu open over
the part. What is pinned is what these controls own: every **Split**,
**Merge…** and **Remove** trigger inside its own card's box and 40px
tall, and the open split field inside that box too — the 288px probe's own
reading of them, taken here at the wizard's real width:

```js
[...document.querySelectorAll('.transaction-card')].every(card => {
  const c = card.getBoundingClientRect();
  const inside = el => {
    const b = el.getBoundingClientRect();
    return b.left >= c.left && b.right <= c.right;
  };
  return [...card.querySelectorAll('.split-input')].every(inside) &&
    [...card.querySelectorAll('.split-trigger, .merge-trigger, .remove-trigger')]
      .every(t => inside(t) && t.getBoundingClientRect().height >= 40);
});
```

`true` both times. The card's own `scrollWidth` inside its `clientWidth` is
the pass here now, on every card:

```js
[...document.querySelectorAll('.transaction-card')]
  .every(c => c.scrollWidth <= c.clientWidth + 1);
```

`true`. The pixel of slack is the 288px probe's own, for a sub-pixel width
that reads one over with nothing hiding. The category suggestion chip that
used to push a real receipt's card wider than that no longer can: its
section now shrinks with the card instead of sizing itself to the label's
own width, and the label scales down through `appFitText`, wrapping rather
than overflowing once it reaches the 12px floor. *Groceries* at 185px reaching
12px past a 240px card is what the first run recorded against a follow-up
of its own — closed now, and history.

The chip's caret is gone at this width. From the chip's menu, pick the
account's longest category name for the row under test — a local change to
a row that is never imported, and the original is picked back before
leaving. Then, in the console:

```js
getComputedStyle(document.querySelector('.transaction-card .dropdown-icon')).display;
```

`'none'` — the caret yields the width to the name, which is the only place
the name can get any: the chip stays beside the other extras, so what it
has is the card's row share. And the label's own line count, read from its
text rather than its height:

```js
const label = document.querySelector('.transaction-card .category-name');
const r = document.createRange(); r.selectNodeContents(label);
r.getClientRects().length;
```

**at most 3**, on a name of about thirty characters — the probe's own
reading, taken here at a real phone's width. Three is what the caret's
width bought: the probe measured five lines with the caret standing and
three without it, and two lines would need the chip on a line of its own, a
layout this wave did not take. A run at a real 375px phone viewport, made
while Material's step padding still stood at that width, saw the pass
criterion met exactly, not just under it: the card **225px**, the label's
box **68px** at the 12px floor, and the account's longest category name,
*Hotels & Accommodation* (22 rendered characters), at **3** lines. The card
is about 273px there now, its content column about 189px, so the column the
label sits in is wider than that run's: record the label's box and line
count afresh, against the same bound, rather than against those figures.

Take that reading with the card on screen. A card read before it scrolls
into view answers a collapsed **34px**, with a **0px** label, under
viewport emulation — that is the pane's width, not the card's, so scroll
the card into view before measuring it.

One shot: the review card, question chip and open tag editor together.

### 11. Review: a tag and a location

The same review as journey 8, on the same `jp.png` row, with the date
question already answered by Keep. Everything below is in the card's extras
row, where the date chip stood.

**Add tag** is the last control in that row, after whatever tags the reader
suggested, named *Add tag to* the row's description around the words it
shows, as **Add location** and **Notes** name their row
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
Tap it → the field opens in its place, placeholder *New tag*,
pointed at a list of the tags the account already files by, so the browser
offers them itself and narrows them as the letters go in. Type `lunch` →
Enter → the tag renders as a chip of its own, its remove button named
*Remove tag lunch*, a 40px target round its smaller box, as every chip
removal on the card is ([In a hidden pane](#in-a-hidden-pane) says how to
hit-test one), and focus is back on **Add tag** for the next one. The
field spells what it takes the way the account already spells it — trimmed,
lowercased, cut at 30 characters — so a capital typed here comes back
lowered, which is the spelling the transaction filter finds the row by.
Escape leaves the row alone, and so does a tag it already carries.

Then the location, on the same row. `jp.png` prints its shop's address, so
the chip arrives with a name in it and the country beside it, and both are
corrected in place:

- **The name.** Tap it → the field opens on the name as it stands → edit →
  Enter → the chip reads what was typed. Emptying it withdraws the name
  rather than the location: a country under it keeps the chip, in the
  country-only shape a receipt with no printed address arrives in.
- **The country.** The button beside the name reads the country in the app's
  own language, or shows a globe when the row has none, and opens a menu of
  countries named and ordered in that language. Pick another → the button
  reads it. Open it again → **No country** at the top → the button falls
  back to the globe. A country picked here replaces the one the reader
  concluded, so the reader's answer cannot come back once the picked one is
  withdrawn.

**Pass:** every change shows on the card, and nothing reached the account —
Transactions is unchanged and `/import/history` has no new run.

**Precondition:** the list behind the tag field is the account's own
vocabulary — the tags on its transactions from the last six months, plus
what the tag memory remembers, plus the tags the batch itself arrived with.
The first of those three is empty while the account's grounding level is
`off` ([rag-insights.md](rag-insights.md)), which leaves only what the memory
has learned — nothing, on an account that has never kept a suggested tag, and
that is how the list came back empty on the first run. A bare field still
takes a typed tag, so the tag half of the journey stands either way; the
list half is recorded as skipped rather than faked. **No country** is
likewise there only while the row has a country: if this receipt's row
arrived without one, pick a country first and withdraw it after.

Two shots: the new tag on the card, and the country menu open.

Leave the way journey 9 leaves — the review step's **Back**, then the
wizard's own back arrow.

### 12. Review: a row added by hand

The same review. **Add a row** sits under the whole list rather than in any
row: it adds one instead of editing one, and the notice that tells a
reviewer to add what the reader was cut short of has to point at a control
they can reach without scrolling a batch of twenty.

Tap it → a blank card appears at the end of the list with the description
editor already open and the caret in it, the hint *Fill in 1 row before
continuing* stands under the list, and Continue is disabled. Type a
description → Enter → the hint stays, because the amount is still nothing:
the card reads *Add an amount* where a figure belongs, and the description
now reads what was typed. Tap *Add an amount* → type `120` → Enter → the
hint goes and Continue enables.

The row takes the day and the currency of the row above it, which is what it
is missing from — on this review, August 14th and ¥, so the filled row reads
*-¥120*. That day was copied rather than read off anything, so the row asks
no date question of its own; its category is the fallback offered to a row
nothing suggested one for, wearing the low-confidence dot that says so. While it
was blank its extras carried **Remove**, **Add location** and **Add tag** and
nothing else — no Split on a row with no amount, no Merge… on a blank
one; filled, it gains **Split**. **Merge…** joins it only while the
scanned row shares its currency and carries no duplicate badge of its own —
a flagged row takes part in no merge, on either side. The location trigger
is what a row with no location shows in place of the chip journey 11 edits.

**Pass:** the added row shows filled, Continue enabled, and nothing reached
the account. Leave by the review step's **Back** and the wizard's back
arrow, as journey 9 does; Import is never pressed.

One shot: the added card filled, with the hint gone.

### 13. Review: a backup row without a date

Open the wizard as journey 8 does — the Add menu's **Import from File**, or
`/import/file` typed in. This journey's file is a `.json` backup, which the
picker takes since
[ADR 0113](ADR/0113-the-wizards-picker-takes-a-backup-and-grades-the-category-it-defaulted.md)
— the share sheet still takes images, PDF and CSV only — so it goes
in through the hidden input like every other file, the recipe and the rows
under [Fixtures](#fixtures). The zone shows it the way it shows a CSV:
the file's name, its size, the `backup` icon and the label *JSON*. There is
no *What are these images?* question, because nothing here is an image, and
**Process with AI** enables.

**Process with AI** → the processing step, which makes no provider call here
— the door parses the file itself, and only the duplicate check leaves the
browser → **Continue** → Review.

**Pass:** three rows, the header reading *3 / 3*. The two whose `date` was a
`{ seconds }` timestamp read *Mar 15, 2026* with the ordinary calendar glyph
and no question, which is the whole point of the journey: the shape a stored
date arrives in is read as a date. The one with no `date` at all reads today
and carries the question chip *Date set to today — keep it?*; its date button
wears the plain glyph too, because nobody graded these rows and the chip is
that row's only mark. Continue is enabled with the question standing — a date
question holds Continue only on a row a receipt reader produced, and these
came off a file — and the header shows no **Keep all dates**, which counts the
same rows. **Keep** settles the chip the way journey 8's Keep does: the chip
goes and the button takes the check.

Every row's category chip reads *Other* and wears the low-confidence dot,
tooltip *Low confidence (30%) — please review and select the correct
category*. Nobody named a category in this file, so the door says as much
instead of vouching for the one it fell back to. A `categoryId` the backup
did name would keep the full grade and the green dot, which is a case this
fixture deliberately does not carry — three rows, one reading.

Then **Back**, and out by the wizard's back arrow. Nothing is imported.

One shot: the three rows together, with the question chip on the dateless
one.

### 14. Reminders through the worker

Any page, from the console:

```js
const reg = await navigator.serviceWorker.getRegistration();
[reg.active.scriptURL, Notification.permission];
```

The script URL ends in `/share-target-sw.js`: the share-target worker the
app registers at scope `/` on every web boot is the registration a reminder
is now raised on. Record the permission with it.

**Precondition for the OS half:** `granted`. The pane may not prompt — the
only prompt in the app is the reminders switch's, and the same click writes a
preference and sweeps the account ([Panes and viewports](#panes-and-viewports))
— and `granted` comes from the browser's own site settings for the origin,
never from the app. A `default` or `denied` state is recorded, and the OS half
of the journey is skipped rather than faked. The registration half still
stands on either: the wrapper below still sees the call arrive with the
sweep's own arguments, the constructor is never touched, and the seam resolves
`false` on the platform's own refusal (*No notification permission has been
granted for this origin*). That is what the first run proved, in a pane that
reported `denied`; the notification itself waits for a profile that grants.

Then Settings → Profile, the page `app-reminder-settings` is on — the bill
reminders block journey 6 walks past — and, in the console, wrap the
registration's method so the call's arguments are kept, then raise one
through the service's own seam:

```js
const orig = reg.showNotification.bind(reg);
reg.showNotification = (...a) => { window.__shown = a; return orig(...a); };
await ng.getComponent(document.querySelector('app-reminder-settings')).reminders
  .showWebNotification('Home Account', 'Journey 14', 'e2e-14');
```

**Pass, on a granting profile:** the call resolves `true`; `window.__shown` is
`['Home Account', { body: 'Journey 14', tag: 'e2e-14' }]` — the title, then
the body and the tag as one options object, which is the shape the sweep
hands over; `(await reg.getNotifications()).map(n => n.tag)` contains
`e2e-14`; and the operating system shows it, *Home Account* over
*Journey 14*. That the wrapper saw the call is what says it went through the
registration and not the constructor, which touches no registration at all.
Nothing was written, and the switch is untouched.

Close it with the restore in [What a run may touch](#what-a-run-may-touch)
before leaving the page — by its tag, never every notification the
registration holds, since a bill reminder the account's own sweep raised in
this profile may be standing beside it. Clicking it instead is the worker's
`notificationclick`, which closes the notification and focuses an open tab,
or opens one at `/` — fine to try, and not part of the pass.

One shot: the notification, where the pane can see the operating system's
notification surface; otherwise the console with the three readings above,
and say so beside the shot.

What this journey does not prove is the Android device. Desktop Chromium
exercised the same registration API here, and Android Chrome is where the
constructor throws and the registration is the only way through — but the
device is a check on the deployed site after the merge, not something a
pane reaches, and it is recorded as that rather than assumed from this run.

### 15. Review: split and merge

The same review as journey 8, on the same `jp.png` row, fed the same way,
with the date question answered by **Keep** first: Continue is then held by
nothing, so whatever holds or frees it below is this journey's own doing.

**Split** is in the card's extras, ahead of **Add location** and **Add
tag**, on any row worth at least two of its currency's minor units — ¥2 on a
yen row, $0.02 on a dollar one; below that the trigger is not offered at
all, since no figure would leave both halves above the floor. Tap it → the
field opens in its place, empty, placeholder *Split amount*, with
the caret in it → type `179`, a third of the printed ¥538 → Enter → two
cards. The original now reads *-¥359*, and directly under it stands the
part at *-¥179* with its description editor already open and the caret in
it: it was born holding the original's description, which a line item taken
out on its own rarely keeps. Enter with the copied name left standing closes
the editor and keeps it, the way journey 9's description editor keeps an
unchanged one. A fractional figure typed here — `179.4` — rounds the same
way, ¥179 off and ¥359 left. Escape leaves the row alone and so does an
emptied field, while a figure the row cannot spare — the whole ¥538, or
more — holds the field open, marked invalid, with *Enter an amount smaller
than the row's — at least ¥1* next to it, the way the amount editor refuses
a figure it cannot read.

Both cards wear the receipt badge, *Receipt 1 (photo 1)*: one photo, two
transactions, each of which would attach its own copy at an import this run
never reaches. An amount flag, if the row wore one, goes with the split the
way a hand-typed figure clears it. Continue stays enabled — the part is born
filled, and the kept date travels with it — and both halves go back through
the duplicate check, the original for its new amount and the part because
it is new; a part is exempt from reading as its original's twin within the
batch, so the batch half of that re-check flags neither.

Then **Merge…** in the part's extras, after **Split**. The trigger
exists only while another filled row shares the currency, which until the
split none did. Open it → the menu lists the original alone, as
*description · amount · date* — the row's description, *¥359*, *Aug 14,
2026* — since the two are the only rows. Pick it → one card again, at the
printed total *-¥538*, the badge still reading photo 1, and focus on the
survivor's description trigger: its own **Merge…** left with the last
other row. The survivor is the original — its description, its date and the
marks the review put on it stand, and the amount is the one thing summed.
That new figure sends it back through the duplicate check alone, the row
that merged away owing no verdict, and once that settles there is no
duplicate badge. A *Duplicate* verdict from either re-check is journey 9's
case — what to recognise against a real account, not part of the pass. A run
that strays onto the confirm step sees an *Items merged* card reading 1 after
the merge: the survivor is marked merged and that card counts it — not a
defect, and not on this journey's path.

A blank row and a flagged one are kept off both sides: a card still reading
*Add a description* or *Add an amount*, or wearing the duplicate badge,
offers no **Merge…** and is listed in no other row's menu, so a merge
never answers a question the reviewer was not shown; a row in another
currency is not listed either, because nothing here converts.

**Pass:** the split shows two parts and the merge shows one, and nothing
reached the account — Transactions is unchanged and `/import/history` has
no new run. Leave by the review step's **Back** and the wizard's back arrow,
as journey 9 does; Import is never pressed.

Two shots: the two cards after the split, and the merge menu open over the
part.

### 16. Review: a row removed

The same review as journey 8, on the same `jp.png` row, with the date
question already answered by **Keep**.

**Add a row**, journey 12's mechanics: the blank card lands at the end of the
list with its description editor open and the caret in it, the hint *Fill in
1 row before continuing* stands under the list, and Continue is disabled.
**Remove** in the blank card's extras → the card goes, the hint goes with it,
Continue enables, and focus lands on the scanned row's own **Remove** — the
previous row's, since the removed one was last.

Then **Remove** on the scanned row, the list's last one left. **Keep** was an
answer made on the card, so this row carries the user's own work and Remove
asks first — *Remove this row?*
([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)); journey 52
reads that question, and here it is answered **Remove**. The card goes, the
empty state stands in its place — *No transactions to import* — the
header reads *0 / 0*, Continue is disabled again with nothing left to select,
and focus lands on **Add a row**. Both landings are focus readings left to
the specs, where the pane cannot show them.

**Pass:** both removals show on the card, and nothing reached the account —
Transactions is unchanged and `/import/history` has no new run. Leave by the
review step's **Back** and the wizard's back arrow, as journey 9 does; Import
is never pressed.

Two shots: the list after the first removal, and the empty review step after
the second.

### 17. Review: a fraction from a file

Open the wizard as journey 8 does — the Add menu's **Import from File**, or
`/import/file` typed in. This journey's file is `fraction.csv`, in through
the hidden input like every other ([Fixtures](#fixtures)); the zone shows it
with the table icon and the label *CSV*, and there is no *What are these
images?* question, because nothing here is an image.

**Process with AI** → the processing step. Its line under the heading now
reads the catalog's own text for the app's locale rather than an English
sentence the service set — it moves too fast to be certain of catching, the
unit and smoke specs pin which key it renders, and what a runner confirms is
only that nothing English appears there under a non-English locale. The
parse is local, and then the ladder asks the configured provider to
categorize the three descriptions the category memory does not know — one
real call under the account's own key, and, where the account's grounding is
on and it has a tag vocabulary to offer, a second for tag suggestions: both
are named by the row [What a run may touch](#what-a-run-may-touch) records —
before the duplicate check reads history → **Continue** → Review.

The yen row reads *-¥179*, the cent row *-$4.13*, and the sub-unit row
*-$0.40*. The file says `179.33`, `4.126` and `0.4`; what the card shows is
what each currency can hold, rounded where the row was built rather than on
the way to the screen — the same figure a reviewer would type by hand and
the same one an import would write. None of the three is asked a date
question: nobody graded these dates, so *Mar 15, 2026* stands on all three
with the plain calendar glyph, and Continue is held by nothing. Whatever
category the provider picked is not part of the pass — it is a real answer
to a real description, and it is allowed to be anything. All three rows
carry **Split** in their extras, each worth at least two of its own minor
units (journey 15's floor). The cent row and the sub-unit row also carry
**Merge…** now, since a second filled row shares each one's currency;
the yen row carries none — nothing else in the batch is in JPY, and nothing
here converts between currencies.

**Continue** → the confirm step. The summary counts **3** transactions and
the Import button reads *Import 3 Transactions*, enabled, with no date
question and no unfilled row to hold it — and no progress bar under the
cards, which is shown only while a write runs. The expense card now reads
two lines, *-¥179* and *-$4.53*, one per currency in the batch; the income
card reads a single zero line in the account's own currency, since nothing
here is income. A batch is totalled per currency now, and nothing here
converts.

**Back** to Review, with all three rows still ticked, then
**Currency for selected** → **JPY**: a snackbar reads *1 amount rounds to
nothing in JPY — add it again*, the sub-unit row's amount is replaced by
its *Add an amount* placeholder, and Continue is held by it. Nothing is
switched back and nothing is written — the batch is memory — and the
journey leaves by the wizard's back arrow without pressing Import. Then, on
`/import/history`, the records already there read their totals in the
account's own currency, and none of them in dollars it never had.

**Pass:** all three figures whole on the card, **Split** standing on the
rows that clear the floor, the confirm step's per-currency summary, the
snackbar's count on the bulk switch, and Import History showing no `$` on a
record that was never in dollars — and nothing on the account: Transactions
is unchanged and `/import/history` has no new run.

Three shots: the review card with its three rows, the confirm step's
summary, and the snackbar over the blanked row.

### 18. Camera: the capture status line

The other import door, and the one whose status line the wizard's specs say
nothing about. Add menu → **Import from Camera** opens the capture dialog.

Feed `jp.png` to the dialog's **library** input rather than its camera one —
the capture area holds two hidden inputs and only the second omits
`capture="environment"`, which is what lets a desktop browser answer at all:

```js
const blob = await (await fetch('http://127.0.0.1:8123/jp.png')).blob();
const file = new File([blob], 'jp.png', { type: 'image/png' });
const dt = new DataTransfer(); dt.items.add(file);
const input = document.querySelectorAll('app-camera-capture input[type=file]')[1];
input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

The thumbnail appears with its number. Read its `alt` before going on: it is
*Receipt image 1 of 1*, bound through `receiptImages.imageNumber` with both
numbers placed by the catalog rather than by the template.

The line itself is on screen for as long as the provider takes and then
leaves with the dialog, so **arm an observer before pressing anything**:

```js
window.__j18 = [];
const host = document.querySelector('app-camera-capture');
new MutationObserver(() => {
  const p = host.querySelector('.processing-overlay p');
  const text = p ? p.textContent.trim() : null;
  const last = window.__j18.at(-1);
  if (!last || last.text !== text) window.__j18.push({ t: Math.round(performance.now()), text });
}).observe(host, { childList: true, subtree: true, characterData: true });
```

Then **Process with AI**, and read `window.__j18` once the dialog has gone.

**Pass:** the recorded sequence is one line and one disappearance — the
catalog's own sentence for the app's locale (*Analyzing receipt…* in
English, `ai.scanning`, the single-photo branch) standing from the moment the
overlay appears until it goes, and `null` after. Nothing English appears
under a non-English locale, and nothing names a processing *mode*: the five
English mode labels that used to be interpolated into this line are gone,
not translated. The overlay leaves with the processing flag, **before** the
dialog closes onto the wizard's Review step — one provider call, no error
card, and no new `error`-level console entry.

One shot: the overlay with its line, while the provider is reading.

The dialog hands off to `/import/file` at Review. Leave from there the way
journey 9 does, by the wizard's back arrow; **Import is never pressed**, so
the scan costs one provider call and, when analytics consent is on, one
analytics event, and writes no document
([What a run may touch](#what-a-run-may-touch)).

### 19. Settings: which rate rung is loaded

Settings → **Preferences** → the base-currency field, labelled *Currency*.
The line under the select is the rate marker.

#### The read half

Read the line, and read the rung behind it from the page console:

```js
ng.getComponent(document.querySelector('app-rate-status')).rateSource();
```

**Pass:** on any boot that follows another within twelve hours — which is
nearly every boot — the rung is `'cached'` and the line still reads
*Exchange rates updated {{date}}*, in the user's own date format, with no
warning styling. That is the decision, not a slip: the ladder's first rung is
the device cache, a fresh one is at most twelve hours of market data, and it
makes the same claim about the table's age a live fetch does. A line that
said *saved* there would report an ordinary boot as a degraded one.

#### The write half

**It runs only on the user's explicit word**, and every write in it is on the
device: `localStorage['home-account.exchangeRates']` on this browser profile,
nothing on the account ([What a run may touch](#what-a-run-may-touch)). Read
the string first and keep it **outside the page** — copied down beside the
run's notes, because every reload below clears anything left on `window`, and
the restore at the end needs it verbatim.

**A fresh cache.** Stamp the kept table with the current clock and reload:

```js
const kept = localStorage.getItem('home-account.exchangeRates');  // copy it down
localStorage.setItem('home-account.exchangeRates', JSON.stringify({
  ...JSON.parse(kept), lastUpdatedMs: Date.now()
}));
```

The ladder's first rung takes it: the rung reads `'cached'` and the line reads
the same sentence with today's date. That the boot asked for nothing is not
read off the network log — that log may record same-origin requests only
([Panes and viewports](#panes-and-viewports)), so the absence of a rates
request there proves nothing.

**No cache.** Remove the key and reload: the ladder misses the cache, fetches,
and the rung reads `'live'` — with the *same sentence* on screen, which is the
thing being confirmed. That boot costs one extra provider fetch.

**The restore.** Write the copied string back verbatim with `setItem`, reload,
and confirm on screen that the line and the rung are the ones they were at the
start.

#### The two rungs a boot cannot reach

`expired` (a cache past the twelve-hour window and a failing fetch) and
`fallback` (no cache and a failing fetch) both need the rates request to fail,
and no arrangement of the cache alone makes it fail — an expired cache simply
goes to the network and succeeds.

Neither mechanism the issue offered reaches them:

- **Request blocking on `open.er-api.com`.** The pane the protocol runs in
  exposes no request blocking and no offline mode, so a fetch cannot be failed
  on its own from outside the app — taking the machine's interface down fails
  every request and demotes the app's own online signal with it, which is not
  the isolated failure this rung needs.
- **The seeded harness under [`docs/ui-audit/tools/`](ui-audit/tools/).** It
  can stub `fetch` before the service is constructed, and since
  [ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md)
  the committed `emulators` build configuration points the app at the
  emulators with no hand edit. But it renders a demo account: there is no real
  session and no deployed rules behind it — which is the whole reason this
  protocol's production venue exists beside it.

The app offers no seam of its own either: the endpoint is a module constant,
`fetch` is the global, there is no environment field naming it and no service
worker sees it. What it does offer is the ladder. `CurrencyService` is
root-provided, `RateStatusComponent` holds it as `private currencyService`,
and `initializeRates()` is the exact method a boot runs — so the ladder can be
re-entered on the running page with the fetch failing underneath it, and the
line repaints through the same signal a boot writes.

The access is journey 14's class, and it is worth naming rather than glossing:
`private` is TypeScript's word, which the running page does not enforce, and a
private method called from the console is diagnostic-grade. What it proves is
the rung the ladder chooses and the line the component renders for it — not
the boot sequence, which is why the journey ends with a real reload.

The ladder's logic stays where it belongs: `currency.service.spec.ts` walks
all four rungs and `rate-status.component.spec.ts` pins `rate-line-stale` on
the two that failed. What this half adds is the one thing neither can — the
line as a browser paints it, in the warning colour each theme gives it.

**Keep the string, the real `fetch` and the theme preference, and fail only
the rates host.** This half reloads nothing until it is over, so a page global
holds all three across it:

```js
window.__j19 = {
  cache: localStorage.getItem('home-account.exchangeRates'),
  fetch: window.fetch,
  theme: ng.getComponent(document.querySelector('app-header')).authService.themeService.theme()
};
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input
    : input instanceof URL ? input.href : input.url;
  return url.startsWith('https://open.er-api.com/')
    ? Promise.reject(new Error('journey 19'))
    : window.__j19.fetch.call(window, input, init);
};
```

Selective for the reason `currency-fallback.smoke.spec.ts` fakes it the same
way: the Firestore transport and the auth token exchange ride `window.fetch`
too, and a blanket rejection takes the session down with the rates.

**`expired`** — age the kept table past the twelve-hour window and re-enter:

```js
const line = () => document.querySelector('app-rate-status .rate-line');
const rates = ng.getComponent(document.querySelector('app-rate-status'))
  .currencyService;
localStorage.setItem('home-account.exchangeRates', JSON.stringify({
  ...JSON.parse(window.__j19.cache), lastUpdatedMs: Date.now() - 13 * 3600e3
}));
await rates.initializeRates();
[rates.rateSource(), line().textContent.trim(), line().className,
  getComputedStyle(line()).color];
```

`'expired'`, the line reading *Could not update exchange rates — using saved
rates from …* with the cache's **own** date in the user's date format, the
class list carrying `rate-line-stale`, and the colour `rgb(180, 83, 9)` —
`--color-warning-text` in light. In a pane the host is not showing, flush with
`ng.applyChanges(ng.getComponent(document.querySelector('app-rate-status')))`
before reading the text ([Panes and viewports](#panes-and-viewports)).

**Dark**, for the same line, switched through the service as
[Switching the theme](#switching-the-theme) says:

```js
ng.getComponent(document.querySelector('app-header')).authService.themeService.setTheme('dark');
```

Then, in a later console evaluation, once the root carries `dark-theme`:

```js
document.getAnimations().forEach(a => { try { a.finish(); } catch {} });
[document.documentElement.className, getComputedStyle(line()).color];  // …, 'rgb(252, 211, 77)'
```

And back, with the preference the page global kept:

```js
ng.getComponent(document.querySelector('app-header')).authService.themeService
  .setTheme(window.__j19.theme);
```

Neither the root's classes alone, which leave the chip, the glyph pipe and
the chart palette on the theme the page booted in, nor the Settings theme
control, whose click writes `preferences.theme` on the user document: this
journey has no account write in it.

**`fallback`** — remove the key and re-enter, with the fetch still failing:

```js
localStorage.removeItem('home-account.exchangeRates');
await rates.initializeRates();
[rates.rateSource(), line().textContent.trim(), line().className,
  getComputedStyle(line()).color];
```

`'fallback'`, the line reading *Could not fetch exchange rates — using
built-in approximate rates* with **no date on screen**, and the same warning
colour — read in dark the same way, for `rgb(252, 211, 77)`.

**Do not read `lastUpdated()` here.** `setDefaultRates()` installs the
constants and names the rung, and it leaves that signal alone on purpose, so a
re-entry that has already been through `expired` still carries the cache's
date in it. Nothing on screen is wrong — the template's `fallback` branch
takes no date and says *approximate* in words — so the criterion here is the
sentence and the rung, never a null stamp. The null belongs to a service built
with no cache at all, and that is where `currency-fallback.smoke.spec.ts` pins
it, beside the `1/149.5` constant a real write converted through.

**The restore.** Put the real `fetch` and the kept string back, and re-enter
once more:

```js
window.fetch = window.__j19.fetch;
localStorage.setItem('home-account.exchangeRates', window.__j19.cache);
await rates.initializeRates();
[rates.rateSource(), line().textContent.trim()];
```

The rung and the line are the ones the journey started on. Then **reload**:
the wrapper goes with the page, the boot walks the ladder the ordinary way,
and the line reads the same — which is what says the restore is real rather
than a signal that was told so.

**Pass:** both unreachable rungs read on screen, each with its own sentence,
`rate-line-stale` and `--color-warning-text` in both themes; the theme and the
cache back as they were; and the starting rung and line confirmed
after a real reload, with no new `error`-level console entry across it.

Five shots: the line under the currency select at the start, and each warning
line in light and dark.

### 20. The wizard's processing step on a backup

Journey 13's fixture, read for what happens *before* the review step. Open
the wizard and feed it `backup.json` as [Fixtures](#fixtures) describes.

The processing step's line moves once and the card then leaves, so arm an
observer on the wizard before pressing **Process with AI** — recording the
line and the bar together, since the two are the pair that has to agree:

```js
window.__j20 = [];
const host = document.querySelector('app-import-wizard');
new MutationObserver(() => {
  const p = host.querySelector('.processing-card .processing-status');
  const bar = host.querySelector('.processing-card mat-progress-bar');
  const text = p ? p.textContent.trim() : null;
  const value = bar ? bar.getAttribute('aria-valuenow') : null;
  const last = window.__j20.at(-1);
  if (!last || last.text !== text || last.value !== value) window.__j20.push({ text, value });
}).observe(host, { childList: true, subtree: true, characterData: true });
```

**Pass — the sequence.** Three entries and nothing else: *Reading the file…*
at 20, *Checking for duplicates…* at 80, then the card gone with a null bar.
The JSON door has two steps, and there is **no third entry between them** —
that is the deleted `converting` step, which was set and overwritten inside
one synchronous block and never had a frame of its own. No English sentence
from the service appears at any point.

**Continue** → Review: three cards, the header reading *3 / 3*. The dated
row carries *Mar 15, 2026* and *-$12.50*; the dateless row landed on today
and is asked about; the third is the categoryless one. **Continue** → the
confirm step: *3 Transactions*, one expense line of *-$20.50* (all three
rows are USD) and a single income line of zero in the account's own
currency, since nothing here is income. No importing section, and

```js
document.querySelectorAll('mat-progress-bar').length;   // 0
```

— a bar belongs to a run in flight, and there is none: no door left one
standing behind it and the confirm step has not begun.

**Import is never pressed.** Leave by the wizard's back arrow, then read
`/import/history`: the record count is what it was before the journey, no
record names `backup.json`, and no card anywhere on the page contains the
text `NaN` — a record that carries no totals of either kind renders a zero
in the account's own currency.

Two shots: the processing card mid-run, and the confirm step's summary.

### 21. Receipt lens, desktop, from the list icon

Desktop width — at least 1024px, for the reason journey 2 gives: the receipt
icon lives in the table, and below `min-width: 768px` it does not exist.

A row with a stored receipt **printed in a script the app's current language
does not read** — the whole point is a photograph the account holder cannot
read off the paper.

Transactions → the row's receipt icon (`.receipt-icon-button`, `receipt_long`,
with the image count as a badge past one) → the viewer.

**Pass — what opens.** A dialog, not a tab: the transaction's description as
a subtitle, the stored photo itself, and *Translate receipt* enabled. A
one-image transaction shows no arrows. The photo is the stored one at its own
resolution, laid out inside the dialog's cap — read both from the page:

```js
const img = document.querySelector('.receipt-image');
[img.naturalWidth, img.naturalHeight, img.getBoundingClientRect().height,
  innerHeight * 0.6];
```

the natural size is the upload's, and the rendered height is at or under
`60dvh`. The actions row still carries *Open in new tab* with
`rel="noopener"`.

**Translate receipt** → the spinner → the panel.

**Pass — the wire.** The marker reads *Translated from …* naming the language
the receipt was printed in, the panel is `role="status"`, and the reading is
the **receipt**, not a summary of one: every printed line in order, as
`white-space: pre-wrap`, with every figure intact — item prices, the
discount, the amount paid and the printed timestamps all identical to the
photo beside them. Count the lines and read a few figures back rather than
eyeballing it. The photo is still in the DOM: nothing was replaced.

A provider call does not have to appear in the network log — it goes to a
third-party host, and the log may record same-origin requests only
([Panes and viewports](#panes-and-viewports)). The translated text is the
proof it answered.

**Pass — focus.** After the answer, `document.activeElement` is the
**Hide translation** button, not `<body>`. That matters more here than on the
note lens: this is a modal, and focus on `<body>` inside one leaves a keyboard
reader with no way back to the dialog short of tabbing the whole surface.

**Hide translation** → the panel goes, *Translate receipt* is back, and focus
is on it. Press it again.

**Pass — the cache.** The panel returns in well under a second with **no
spinner**: the service caches by transaction, slot, locale and answering
provider for the session, so a second look at the same photo costs nothing. A
spinner here means the account is paying twice for one answer.

Close through the dialog's own **Close** button — the pane's Escape key
reaches no dialog, which is a pane artefact and not a finding
([Panes and viewports](#panes-and-viewports)). The list underneath is
unchanged: same row count, same row.

Four shots: the viewer as it opens, the spinner, the translation beside the
photo, and the cached second answer.

### 22. The viewer at phone width

375px wide, at the pane's **own** width where possible — pointer input stalls
under emulation, and this journey is a menu and a dialog
([Panes and viewports](#panes-and-viewports)). Take every measurement
immediately, in the same step that sets the width: a pane can drop the
emulation on its own.

Below `min-width: 768px` the table is gone and the list is
`app-transaction-row` elements. The row's receipt mark is an **indicator**,
not a control, so the door is the trailing overflow menu (⋮) →
**View receipt** — this is the only door a phone has to a stored receipt.

**Pass — the menu.** With a receipt on the row and a note on it, the menu
reads *View note*, *View receipt*, *Edit*, *Delete*, in that order.

**Pass — the fit.** With the viewer open, from the console:

```js
const r = sel => document.querySelector(sel).getBoundingClientRect();
[r('.receipt-image'), r('mat-dialog-container'),
  r('.translate-button').height, innerWidth];
```

The image's box and the dialog's both sit inside the viewport width with
nothing negative and nothing past the right edge; the Translate control is at
least 40px tall. Then the page-level check journey 4 uses:

```js
document.documentElement.scrollWidth === document.documentElement.clientWidth;
```

`true`. A tall receipt photographed in portrait is the case that pushes a
dialog wide, so use one.

Leave by **Close**.

One shot: the viewer at 375px with the photo and the Translate control both
on screen.

### 23. The viewer over the edit form

Desktop. Click a row **with a stored receipt** → the edit dialog → the
receipt strip under the receipt controls.

**Pass — the thumbnail is a control.** Each stored image is a
`<button type="button">` with a bound `alt` reading *Receipt image n of N*,
and there is no `target="_blank"` anchor left anywhere in the strip:

```js
document.querySelectorAll('.receipt-strip a[target="_blank"]').length;   // 0
```

Click a thumbnail → the viewer opens **over** the form.

**Pass — the stack.** Two dialog containers on the page, the form still
mounted underneath, and the viewer showing that thumbnail's own slot — not
the transaction's first image. **Close** → the viewer is gone and the form is
still open, still unsubmitted, with the values it had.

Leave the form by **Cancel**. Never Save.

**Pass — nothing left behind.** No dialog containers remain, the list has the
row count it started with, and the row is the one it was: the viewer reads a
transaction and writes nothing to it.

Two shots: the receipt strip in the form, and the viewer stacked over it.

### 24. Dashboard: the account's arrangement

`/dashboard`, desktop width — at least 1024px, the breakpoint the grid areas
below apply from.

Read the stored preference and the rendered order together, from the
console:

```js
ng.getComponent(document.querySelector('app-dashboard')).authService.currentUser()
  ?.preferences?.dashboardLayout;
[...document.querySelectorAll('.dashboard-grid > *')].map(el => el.tagName);
```

**Pass — the default account.** `dashboardLayout` is `undefined` and the DOM
order is Recent Transactions, Upcoming Bills, Spending by Category, AI
Insights, Budget Progress — `DASHBOARD_CARD_IDS`' own order, unmodified.
Then, in the console:

```js
const grid = document.querySelector('.dashboard-grid');
[grid.style.getPropertyValue('--dashboard-areas'),
  getComputedStyle(grid).gridTemplateAreas.replace(/'/g, '"')];
```

Both read `"chart recent" "insights upcoming" "insights budgets"` (quotes
normalised per [Panes and viewports](#panes-and-viewports) — the computed
value comes back double-quoted). That is `dashboardGridAreas()` fed the
default order: `chart` and `insights` form the main column, the rail is
`recent`, `upcoming`, `budgets`, and the areas pair main row *i* with rail
row *i*.

At 390px, or the pane's own width — see
[Panes and viewports](#panes-and-viewports):

```js
document.querySelector('.dashboard-grid').style.getPropertyValue('--dashboard-areas');
document.documentElement.scrollWidth === document.documentElement.clientWidth;
```

**Pass — the phone.** No named areas apply below the desktop breakpoint (the
custom property is still set, but nothing in the mobile stylesheet reads it),
the grid is one column, and the card elements appear in the same order top to
bottom as the DOM order read above — reading order and drawing order are the
same list. `true` on the width check.

Two shots: the desktop grid with its computed areas, and the phone stack.

### 25. The dashboard layout editor: hide, move, reset

The one journey in this section with a real write:
`preferences.dashboardLayout` on the account, restored to what it held
before the run — absent, for an account that has never customized the
dashboard, which is the case this journey is written against. An account
that already has a stored layout should read and keep that value aside first,
the way journey 19 keeps the exchange-rate cache, and write it back verbatim
at the end instead of relying on Reset to reach the same absent state.

Open the editor from the dashboard's own **Customize dashboard** link, or
`/settings?panel=dashboard` directly. The Dashboard panel is expanded and
Preferences is not.

**Pass — the starting rows.** Five rows in default order, each named by its
own title (`aria-labelledby`, not a bound `aria-label` — the house idiom),
all five switches on, **Reset** disabled (nothing stored yet).

**Hide.** Turn the **AI Insights** switch off.

**Pass — the write, and what it does not do.** The switch's own row reads
`aria-checked="false"`, the other four stay `true`, and **Reset** enables.
On `/dashboard`, `app-ai-summary` is gone from the grid, the remaining four
cards keep the account's order, and the areas recompute: a shortened main
column now repeats `chart` down the rows the rail still has, per
`dashboardGridAreas()`'s own rule. Read `sessionStorage`'s key count before
and after navigating to the dashboard with the card hidden — unchanged: a
hidden AI Insights card never ran the query that would have cached an
answer, which is the whole point of "a hidden card composes nothing."

**Move.** Back on the editor, press **Move up** on Upcoming Bills once.

**Pass — order, focus and the announcement.** The row moves ahead of Recent
Transactions; the live region reads *Upcoming Bills moved to position 1 of
5* (or the account's language for it); and because that press disabled
*that* row's own **Move up** (nothing left above it), focus lands on the
*same* row's **Move down** rather than staying on a button that just
disappeared under the pointer.

**Reload**, and read the stored preference again.

**Pass — persistence.** `preferences.dashboardLayout` survived the reload
with the order and the hidden set the two steps above produced, and the
dashboard renders that same arrangement.

**Reset.** Back on the editor, press **Reset**.

**Pass — a delete, not a write.** `dashboardLayout` is a document read that
comes back `undefined` — not the default order written out — **Reset**
disables again, and every row and switch is back to where journey 24 found
them. Reload once more and confirm the same absence.

Three shots: the AI Insights switch off with the dashboard beside it, the
moved row with its live-region text visible in the accessibility tree, and
the editor after Reset.

### 26. The dashboard layout editor at phone width, in both themes

390px, or the pane's own width where already narrower — see
[Panes and viewports](#panes-and-viewports). `/settings?panel=dashboard`.

**Pass — the fit.** Every row sits inside the viewport with no horizontal
page overflow (`scrollWidth === clientWidth` on the document element, as
journey 4 checks it); each row's drag handle, each **Move up**/**Move
down** and **Reset** measure at least 40px tall; each switch's touch target
does too.

**Pass — the themes.** Switch the theme through the service, as
[Switching the theme](#switching-the-theme) says — never the root's classes
alone, and never the Settings theme control, which writes
`preferences.theme` — and read a selected switch's track and handle colour
against an unselected one's, and an enabled move button's colour against a
disabled one's, in both dark and light. Selected reads distinctly from
unselected, and enabled distinctly from disabled, in both themes. Put the
noted preference back when done.

One shot: the editor at 390px, with every control's box visible.

### 27. The transaction form: a purchase split across categories

`/transactions`, the add-transaction dialog, any width. Expense, amount
NT$3, category Food & Drinks, description `e2e-27 split` — a description
nothing else in the account uses, so the restore step below can search on it
safely.

Press **Split across categories**.

**Pass — the first row.** One part row appears with its category unset and
its amount blank; the Goal field below the category picker is no longer
rendered, and the footer under the split section reads *"Every part needs a
category"* with `role="alert"`.

Set the row's category to **Home & Garden** and its amount to **1**.

**Pass — the remainder.** The footer switches to *"NT$2 stays on the main
category"*.

Press **Split across categories** again and set the second row to
**Transport**, amount **1**.

**Pass — the remainder recomputes.** The footer now reads *"NT$1 stays on
the main category"*.

Change the second row's amount to **3**.

**Pass — the invalid state, and the held submit.** The footer switches to
the invalid line, `role="alert"`, and the dialog's primary button disables
— a split that would leave nothing on the main category cannot be saved,
whole-purchase math or not.

Set the second row's amount back to **1**, then remove both rows.

**Pass — the goal field returns.** With no parts left, the Goal field is
back where it was and the footer is gone.

Add the two rows again — Home & Garden 1, Transport 1 — leaving NT$1 on
Food & Drinks, and press the dialog's submit.

**Pass — the write** (the one this journey is authorised to make; see
[What a run may touch](#what-a-run-may-touch)). The three new rows read
back — from the list or the console — as three NT$1 transactions: the
remainder row on Food & Drinks and two parts, all three sharing one
`splitGroupId` (the remainder row's own id) and one `createdAt`. The list
shows three new entries, each carrying the split badge next to its category
— `aria-label` *"Part of a split purchase"*, with `aria-hidden="false"`
written literally on the icon rather than only bound, which is the only way
`MatIcon` lets that label reach a screen reader. The dashboard's Spending
by Category chart credits Food & Drinks one more unit and shows a new Home
& Garden slice for the amount just added.

Open one of the parts for edit.

**Pass — the notice.** The row reads *"One part of a split purchase. Its
other parts are edited on their own,"* and the rest of the form still edits
that one row's own fields normally.

Delete each of the three rows through the list, one at a time. Each leaves
the list at once under a notice offering **Undo**, and its delete waits ten
seconds for it
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md));
each next delete makes the one before it real. After the third, either
leave its notice alone, the pointer off it, until it goes ten seconds on,
or leave the page by the app's own navigation, which makes the delete real
at once. Read nothing back before then: a row inside its window has left
the list but is not yet deleted. Nor reload or close the tab inside the
window, which can keep the row.

**Pass — the confirmation, and the restore.** Each delete reads *"Delete
this part of \"e2e-27 split\"? Its other parts stay,"* naming the purchase
rather than the ordinary delete message. Once the third delete is real,
the list shows no row for the description, the dashboard chart reads what
it did before the journey started, and the console shows no errors.

Three shots: the split section mid-entry with the remainder line showing,
the list with all three parts and their badges, and one delete confirmation
with its part-specific message.

### 28. Settings: the accessibility toggle-groups share their row

`/settings?panel=preferences`, the Accessibility group, default account,
default font scale.

Read the three `mat-button-toggle` segments of `.font-scale-toggle` and the
group itself from the console:

```js
const group = document.querySelector('.font-scale-toggle');
[...group.querySelectorAll('mat-button-toggle')].map(el => el.getBoundingClientRect());
group.getBoundingClientRect();
```

**Pass — the distribution.** The three segments' widths agree to within
about a pixel of each other — the sub-pixel remainder a shared divider
border leaves between adjacent `flex: 1` segments, not a gap in the fix —
and the last segment's right edge sits at the group's own right edge. Read
`scrollWidth` against `clientWidth` on the group: equal, so no label is
clipped or pushed onto a scrollbar.

**Pass — the theme toggle beside it.** The same measurement taken on
`.theme-section`'s own `mat-button-toggle-group` shows the same equal
distribution — both toggle-groups this app has share their row identically,
not only the one this fix touched first.

This journey is not where the Extra-large label wrap and the checkmark's
removal below 420px are proven — a pane resized that narrow is exactly the
case [Panes and viewports](#panes-and-viewports) warns is unreliable under a
hidden pane, and both groups' container queries need a container width no
ordinary run reaches. `accessibility-settings.overflow.spec.ts` measures
that case directly, at the two host widths the group has to fit inside
across all three font catalogs — see [docs/accessibility.md](accessibility.md)
and [docs/ui-overflow.md](ui-overflow.md) for what it pins and why a spec
rather than this protocol is where it belongs.

One shot: the two toggle groups side by side at their default width.

### 29. The repaired grids at tablet and desktop

Any account. Eleven grid declarations were invalid and dropped at parse time,
so six pages rendered one column wherever the rule applied. The rules start at
600, 768 and 1024px; Karma's window is 756px, so three of them cannot be read
as layout in a spec at all — this is where the render is proved.

The pane is narrower than 1024px, so set the width and read the DOM
immediately, in the same step ([Panes and viewports](#panes-and-viewports)).
For each grid:

```js
getComputedStyle(document.querySelector('.summary-cards')).gridTemplateColumns;
```

**Pass — Reports.** At 768px: `.summary-cards` 3 tracks, `.stats-grid` 4,
`.summary-stats` 2. At 1280px: 3, 4 and 4 — the last is the one whose 1024px
rule no spec can see.

**Pass — Settings and AI.** At 1280px, `/settings` `.settings-grid` reads 2
tracks; `/ai` reads 3 on `.provider-preferences-grid` and 2 on
`.info-cards-grid`.

**Pass — Transactions.** The filter panel opens through its own signal
(`ng.getComponent(document.querySelector('app-transaction-filters'))
.expanded.set(true)`) rather than a click, because the grid is what is being
read, not the trigger. `.filter-grid` reads 4 tracks at 768px and 6 at
1280px. Its tracks follow the panel's width, as many as hold a date beside
its calendar button, rather than a rule at a viewport width, so the count
also falls at a larger font scale: these are the default scale's.

A track count of 1 anywhere above is the defect: the declaration was dropped
and the mobile default is what is painting.

Four shots: Reports at both widths, the two settings pages at 1280, and the
open filter panel.

### 30. The tab strips scroll

`/budgets` (three tabs) and `/reports` (five) at the pane's own 375px width
where the pane is that narrow. Where the pane is wider, as the 1024px pane
of the emulator runs of journeys 111 to 116 was, 375px is an emulated
width, set before a full load and read back from `innerWidth`.
Pointer input stalls under emulation ([Panes and viewports](#panes-and-viewports)),
so the scroll itself is set by script; the keys are real and are sent from the
focused tab, because Material's keydown listener sits on the label container
and an event dispatched on the header element never reaches it.

```js
const strip = document.querySelector('.mat-mdc-tab-label-container');
getComputedStyle(strip).overflowX;                         // 'auto'
getComputedStyle(document.querySelector('.mat-mdc-tab-header')).transform;
document.querySelectorAll('.mat-mdc-tab-header-pagination').length;
```

**Pass — no pagination.** The chevrons compute to `display: none` and the
header carries no pagination class; the header's own `transform` reads `none`,
so nothing is being paged. `scrollbar-width` is `thin`, not `none`.

**Pass — it scrolls, and a selection is revealed.** Setting `scrollLeft = 200`
on budgets stops at the strip's own maximum, `scrollWidth - clientWidth`
within a pixel (183.5 when this journey was written, 65 in the second run of
journeys 111 to 116) — it really is a scroller with a real end. Selecting the
last tab (Goals) brings it into view, and a click on the last tab after
scrolling to the end leaves it in view rather than snapping back to 0. On
reports, selecting Forecast reveals it at 405.5.

**Pass — a late count leaves the tab in view.** A full load of
`/budgets?tab=goals`, with the pane in view. The strip opens on Goals; the
Budgets tab's count, which widens the first tab, comes with the first
snapshot and can land after the strip has opened. As soon as the strip
shows, read the page's own scroll,
`[scrollY, document.querySelector('.main-container').scrollTop]`, and once
the count shows:

```js
const strip = document.querySelector('.mat-mdc-tab-label-container');
const room = strip.getBoundingClientRect();
const goals = strip.querySelectorAll('.mat-mdc-tab-labels > .mat-mdc-tab')[2].getBoundingClientRect();
[strip.scrollLeft, strip.scrollWidth - strip.clientWidth,
  goals.left >= room.left - 1 && goals.right <= room.right + 1,
  [scrollY, document.querySelector('.main-container').scrollTop]];
```

**Pass:** the third value `true`, and the first within a pixel of the
second: Goals, the last tab, is whole, and the strip rests at its end. The
last, the page's own scroll, equals the read before the count: the reveal
moves the strip and never the page. With the strip in view at the top of a
fresh load, that shows only that nothing moved; the case it guards, a
count landing while the reader is down the page, is the directive's spec's,
`tab-strip-scroll.directive.spec.ts`, *never moves the page around the
strip to reveal a tab*. The second run of journeys 111 to 116 met the late
count in its sweep at 375px, before *fix(ui): a tab strip keeps its tab in
view when the labels widen or the strip narrows after it opens*, and read
25.5 of 65, Goals painted as *G*: the landing reveal ran once, before the
count. The strip now watches its labels and its own width with a
ResizeObserver and reveals that tab again, unless the reader has scrolled
the strip since. A hidden pane runs no ResizeObserver callbacks
([Panes and viewports](#panes-and-viewports)), so there the count lands and
nothing moves the strip, which reads exactly like the defect.
Where the pane cannot be shown, flush `app-budgets` as
[In a hidden pane](#in-a-hidden-pane) says, reveal the tab by script, and
read again:

```js
const d = ng.getDirectives(document.querySelector('mat-tab-group')).find(x => 'revealed' in x);
d.reveal(d.revealed.index);
```

That is state only, diagnostic-grade, as the fit-text flush is, and it
needs the development build, whose `ng` it is; `reveal` and `revealed` are
private, TypeScript's word, which the running page does not enforce. It
cannot judge this Pass: it calls the reveal by hand, and what this Pass
reads is the ResizeObserver calling it once the count lands, which a
hidden pane never runs. So a run in a hidden pane records the Pass
unjudged, as the third and fourth runs of journeys 111 to 116 did, and does
not count the fallback's read as a pass. `budgets.overflow.spec.ts` holds
the real path, *keeps the tab a ?tab= link names in view when the Budgets
count arrives after the strip opened*. The fix's other half, the strip
narrowing after it opens, has no Pass here:
`tab-strip-scroll.directive.spec.ts`, *keeps the landing tab whole when the
strip narrows*, holds it.

**Pass — the keyboard.** Four `ArrowRight` presses from the focused tab move
focus 1 → 4, each landing tab inside the strip's box, with `scrollLeft`
0 → 111 → 258 → 406. This is the case Material's own focus reset breaks: it
writes `scrollLeft = 0` after every focus change, so without the microtask
correction the strip would return to the start on each press.

**Pass — desktop at the account's scale.** Reports at 1280px and scale 1.3:
the label list measures 1170px inside a 968px container — genuinely
overflowing — with still no chevrons, and the strip scrolls.

Three shots: both strips at 375px mid-scroll, and the reports strip
overflowing at 1280.

### 31. Every route at the account's own font scale

The account's own `--app-font-scale` is 1.3, which is what a reload renders.
Compare against 1.0 by overriding the inline variable on `documentElement`
in the same step as the readings that use it — it persists nothing:

```js
document.documentElement.style.setProperty('--app-font-scale', '1.0');
```

Walk `/dashboard`, `/transactions`, `/budgets`, `/reports`, `/settings`, `/ai`
and `/import/history` at 375px, at both scales, in both themes.

**Pass — the nav labels keep a gutter.** At 1.3 the three gaps between the
bottom nav's labels measure 8, 61.3 and 20.1px, with every label inside its
own item's box and one of them fitted down to 14.7px by `appFitText`. At 1.0
the gaps are 18.4, 73 and 37.4px and no label is fitted. The number that
matters is that the smallest gap is not zero: before the gutter, two fitted
labels sat flush.

**Pass — a four-digit amount stays on the row.** Four rows carrying
four-digit amounts render them unwrapped beside their descriptions at both
scales. A wrapped amount here means the description's floor is in `rem` again.

**Pass — the model names wrap whole.** On `/ai`, all four select triggers wrap
to two lines with no ellipsis, each value's `scrollWidth` equal to its
`clientWidth` (227/227).

**Pass — the period picker keeps its row.** On `/dashboard` at 1.3 the toggle
group (271px), the 8px gap and the calendar button (56px) total 335 and share
one row; at 1.0 the toggle sits at its own content width (240px) rather than
stretching to fill.

Four shots: the nav at 375/1.3, a list of four-digit amounts, the AI selects
wrapped, and the period row at 1.3.

### 32. The papercuts: targets, floors and a fallback

`/transactions` at 768px, `/budgets` and `/settings` at 375px, the sidebar at
1280px. Read boxes, not pictures.

**Pass — the desktop table fits.** `.table-scroll` reads `scrollWidth` equal to
`clientWidth` (712/712). The 712 is the *pane's* number, not the app's: the
pane's `.main-container` is 760px of a 768px viewport, an 8px scrollbar. The
stylesheet's floor is 704, which leaves room for a classic 16px scrollbar too,
so it fits here and on the platforms that draw a wider one.

**Pass — the sidebar does not scroll sideways.** At 1280px the nav reads
255/255 with each row 239px wide. Before `width: auto`, Material's own
`width: 100%` sized the row to the nav *plus* its margins.

**Pass — the targets.** The budget card's menu button measures 52×52 at the
account's 1.3 (`w-10` is rem-based, so 40 at 1.0) — met by its own box. In the
table, the note button and the actions trigger each have a 32px glyph box and
a 40px `::after` hit box, *and* a `.mat-mdc-button-touch-target` span that
Material ships at 48×48 with `display: block` — so those two already had a
target and the overhang is belt-and-braces. The receipt icon is the real gain:
an 18px glyph on a plain `<button>` with no Material target at all.

**Pass — the avatar falls back.** Dispatch an `error` event on the photo in
the header and again on the settings card: each swaps to its placeholder,
and resetting the source signal puts the image back. Flush each component
(`ng.applyChanges(ng.getComponent(el))`) before reading — a hidden pane paints
nothing on its own.

Four shots: the table at its floor, the sidebar at 1280, the budget card's
menu button at 1.3, and both avatars fallen back.

### 33. Import review: the duplicate check reads the account

`/import`, with the session deliberately *not* having browsed the window the
twin lives in. Build a one-row CSV in the page that copies a real expense from
three months back — the same date, description and amount — and hand it to the
dropzone's hidden input as a `File` ([Fixtures](#fixtures)); a pane cannot open
a file picker.

The point is the cache. A listener's first emission holds whatever this
session browsed, and the twin is outside it — so before #427 this row came
back clean and the import would have written a second copy.

**Pass — the banner stands and Continue is held.** Processing resolves one
row, and the review step raises the duplicate banner with **Exclude all
duplicates** and **Include anyway**, holding Continue until one is chosen.

**Pass — nothing is written.** Leave by the back arrow, not by continuing; no
confirmation dialog appears. `/transactions` still shows the same count it did
before the journey, and `/import/history` still shows its previous record
count with the same newest entry. Like every other import journey this one
leaves before Import, so what it costs the account is the CSV door's own
categorization call and nothing else — see
[What a run may touch](#what-a-run-may-touch).

One shot: the review step with the duplicate banner standing.

### 34. Recurring: the day the dialog offers

`/budgets?tab=recurring`, a monthly rule, its card menu → **Edit**.

Read the rules before the dialog opens, from the list's own live signal:

```js
const el = document.querySelector('app-recurring-transactions');
const rules = () => ng.getComponent(el).recurringTransactions();
rules().map(r => [r.name, r.frequency.dayOfMonth ?? null,
  r.nextOccurrence.toMillis(), r.isActive, r.updatedAt.toMillis()]);
```

Open the **On day** select and read what it offers:

```js
const options = [...document.querySelectorAll('mat-option')];
const chosen = options.find(o => o.getAttribute('aria-selected') === 'true');
[options.length, options[0].textContent.trim(), chosen?.textContent.trim()];
```

**Pass — the option list.** Thirty-two entries: *Same day as the start date*
first, then 1 to 31. The selected entry is the day this rule names, so the
select opens on the rule's own value rather than on a default. The new first
option is the point of the journey: a rule that names no day has something to
sit on, where the field used to arrive pre-filled with 1 and any unrelated
edit saved that — moving a schedule the user never touched onto the 1st.

Leave by **Cancel**.

**Pass — nothing moved.** Read the first block again: the day, the pointer,
the active state and `updatedAt` are the figures read before the dialog
opened. A dialog left by Cancel writes nothing, and what changed here is what
the field offers, not what the document holds.

One shot: the open select, with its first option above the rule's own day.

### 35. Recurring: a resume the rule refuses

`/budgets?tab=recurring`, against a paused rule whose end date has passed —
the account's own one is monthly and ends 2026-03-18, months before today, so
it can never post again. Its card wears the *Paused* chip and shows no
next-occurrence line: the template prints that line for an active rule only.

Read it first, the end date with it:

```js
const el = document.querySelector('app-recurring-transactions');
const rule = () => ng.getComponent(el).recurringTransactions()[0];
const shape = r => [r.isActive, r.nextOccurrence.toMillis(),
  r.endDate?.toMillis() ?? null, r.updatedAt.toMillis()];
shape(rule());
```

The card menu → **Resume**.

**Pass — the refusal is on screen.** A snackbar reads *Cannot resume: this
rule's end date has passed. Edit the end date first.* — the ended rule's own
copy, not the generic *Failed to resume recurring transaction* that an
unreadable schedule still falls back to. Nothing new at `error` level in the
console either: the toggle had no catch at all before this branch, so a
rejected resume was an unhandled rejection and the screen said nothing.

**Pass — the journey writes nothing.** `shape(rule())` reads back identical
to the millisecond: still inactive, the same pointer, the same `updatedAt`.
That is the whole journey, and it is why it is listed among the runs that
touch nothing. The same press used to report success and leave an Active rule
whose next occurrence lay beyond its own end date — a date nothing would ever
post, on a rule the list showed as live.

One shot: the snackbar over the list, with the card's Paused chip behind it.

### 36. A receipt queued offline drains with its photo

The one write in this set, and the only journey here that lets a scanned
receipt reach the ledger — see [What a run may touch](#what-a-run-may-touch).
It needs a receipt file and starts at `/import`, with `/transactions`' own
row count read beforehand.

**Offline — to the device, not only to the page.** Take the machine's own
connection down (wifi off, or the cable out) rather than dispatching an
`offline` event at the page. The app does not trust a flag: it re-checks
reachability, `refreshOnlineStatus()` runs whenever the tab becomes visible
again, and the probe is a HEAD on the app's own origin, which answers happily
on a locally served page whatever the network is doing. A dispatched event
therefore holds only until something looks again — the first switch back to
the pane puts the app online underneath the run. With the interface actually
down the probe can only demote: `navigator.onLine` is false, there is nothing
to verify, and the signal stays where it is for the whole journey.

Read it before handing anything over:

```js
const wizard = ng.getComponent(document.querySelector('app-import-wizard'));
[navigator.onLine, wizard.importService.pwaService.isOnline(),
  wizard.importService.offlineQueue.pendingCount()];
```

`false`, `false`, and the queue's count as the journey starts.

Hand the receipt to the dropzone's hidden input ([Fixtures](#fixtures)), with
the image kind left on **Receipt**. The wizard asks which kind it has, and
only the receipt kind is kept: a statement page is refused with *Cloud AI
could not be reached…* instead, because the drain reads every stored image as
a receipt and would land the page in the ledger as one lumped row.

**Pass — the wizard keeps the capture.** With no connection there is no
provider to read the photo, so the receipt door stores it instead of scanning.
The processing step ends on a card carrying the offline cloud icon and the
count of what was kept — *1 image queued for processing when online*, the
camera dialog's own message — with **Done** and **Back** under it and no retry
to press: a retry would only store the same photo again. The capture also leaves
the picker, so neither Back nor a second **Process** can queue it twice:

```js
[wizard.queuedOfflineCount(), wizard.selectedFiles().length,
  wizard.importService.offlineQueue.pendingCount()];
```

`1`, `0`, and one more than the figure read above. Before this branch the
wizard's image doors had no offline branch at all: the same drop walked
straight into a request that could not be sent, and the photo went into the
bin with the paper.

**Online.** Bring the connection back up. The browser fires its own `online`
event, which the queue listens for and drains on when it has pending items;
where it has not started by the time the page settles, **Sync Now** on `/ai`
runs the same drain by hand.

**Pass — the row arrives with its photo.** One notice: *1 transaction
imported* — the partial copy, *1 transaction imported, 1 skipped*, is what a
refused row or a dropped photo would read instead. On `/transactions` at
desktop width, where the receipt icon lives in the table the list swaps to at
`min-width: 768px`, the new row carries `.receipt-icon-button`, and opening it
shows the photograph that was queued. The drain used to write the row bare:
the ledger refused receipt files together with a caller-chosen id, and every
row a drain writes is written at an id of its own.

**Pass — the queue's own record.** On `/ai` the drained entry reads
`completed`, which is what is new here; the card counts only what is pending
or failed, so its own figure is the restore's evidence rather than this step's.

**The restore.** Delete the row through the list, which takes the stored
receipt object with it, then clear the completed entry from the AI settings
page. The row leaves the list at once, but its delete waits ten seconds for
the notice's **Undo**
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)):
go to the AI settings page by the app's own navigation, which makes the
delete real as the list's page goes, or wait for the notice to go first;
never by a reload or a typed address inside the window, which can keep the
row. That page's **Clear Queue** control is disabled while nothing is
pending, so the completed record goes through the queue's own seam from the
page's console:

```js
await ng.getComponent(document.querySelector('app-ai-settings-page'))
  .offlineQueue.clearCompleted();
```

**Pass — the restore.** The Transactions list, opened again, shows the
count it did before the journey, the Offline Queue card reads the pending
figure it started at — the completed record is the one thing that card
never counted, which is why it is cleared by name — and no new
`error`-level console entry across the whole journey.

Two shots: the wizard's queued notice with the app offline, and the drained
row in the list carrying its receipt icon.

### 37. Dashboard: the Upcoming card counts what it left out

`/dashboard`. The card is fed by a walk that starts at a floor — the start of
the day the window reaches back to — and counts everything older than that
instead of listing it.

**Pass — the account's own schedule.** Nothing older is being held back, so
there is no line: `document.querySelector('app-upcoming-bills .older-note')`
is `null`.

The count is an input on the card and a field on the dashboard's schedule, so
it is driven from the page:

```js
const dash = ng.getComponent(document.querySelector('app-dashboard'));
const kept = dash.upcomingSchedule();
dash.upcomingSchedule.set({ ...kept, olderCount: 3 });
ng.applyChanges(dash);
document.querySelector('app-upcoming-bills .older-note').textContent.trim();
```

**Pass — both plural forms.** *3 older occurrences are overdue and not
shown*, and with `olderCount: 1`, *1 older occurrence is overdue and not
shown*.

Then the case the line exists for — an empty window over a rule that stalled
years ago:

```js
dash.upcomingSchedule.set({ occurrences: [], olderCount: 3 });
ng.applyChanges(dash);
[document.querySelector('app-upcoming-bills app-empty-state') !== null,
  document.querySelector('app-upcoming-bills .older-note').textContent.trim()];
```

**Pass — the line beside the empty state.** *Nothing scheduled* with its
hint, and the older line underneath it. An empty card on its own says there
is nothing to pay; the line is what turns that into *there is, and it is
behind you*.

**The restore.** Reload. The override lives in the page's signal only, the
schedule listener answers again with the account's own walk, and the card
reads what it did at the start.

One shot: the older line under the card's rows.

### 38. A queue closed for an upgrade says so

`/ai`, the **Offline Queue** card.

A second tab opening a newer database version is what closes this tab's
handle, and no run arranges that from inside one page. What it leaves behind
is one signal, and the page reads it:

```js
const page = ng.getComponent(document.querySelector('app-ai-settings-page'));
page.offlineQueue._closedForUpgrade.set(true);
ng.applyChanges(page);
[document.querySelector('.queue-note')?.textContent.trim(),
  [...document.querySelectorAll('mat-card-actions button')]
    .map(b => [b.textContent.trim(), b.disabled])];
```

**Pass — the note.** The card carries *The queue was closed so another tab
could update it. Reload this page to see it again.* under its pending figure,
and **Sync Now** is disabled: nothing this tab does can reopen the handle, so
offering the drain would be offering a no-op. Before this branch the close was
a `console.warn` and nothing else — every read and write after it, the status
writes that record a drain's outcome included, did nothing in silence.

**Read the disabled control where it means something.** An empty queue and a
missing connection disable that same button, so on an idle queue its state
proves nothing. Drive it with something pending and the connection up: with
journey 36's receipt queued, bring the signal back with
`await page.pwaService.refreshOnlineStatus()` rather than the `online` event —
the probe sets the signal, the event is what the queue's own drain listens
for — and **Sync Now** is enabled until the flag above is set. Otherwise read
the three terms the binding is made of and watch which one moved:
`[page.pendingQueueCount(), page.isOnline(), page.queueClosed()]`.

Clear it again:

```js
page.offlineQueue._closedForUpgrade.set(false);
ng.applyChanges(page);
```

**Pass — it reverts.** The note is gone and **Sync Now** is governed by the
pending count and the connection alone again.

One shot: the note beside the queue's figures, with the disabled control
under it.

### 39. The backup file carries what erasure takes

`/data`. Read the restore-preview panel's counts first, then **Export full
backup** and read the downloaded file back in the page. This is the one
journey that puts a file on disk; it writes nothing on the account.

The point is that the offer and the cascade finally agree. Six sections used
to travel while fourteen stored kinds were erased, and the dialog called the
file a full backup.

**Pass — eleven sections, and the version says so.** The parsed JSON's
`version` reads `1.5`, and its top-level keys carry `savedSearches`,
`searchAnswers`, `categoryMemory`, `tagMemory` and `imports` beside the six
that were always there. `secrets`, `securityEvents` and `feedback` are absent.

**Pass — the preview counts what the file holds.** Hand the same file back to
the restore picker and read the preview panel without confirming: one count
per section, eleven of them, each matching the array length in the file.
**Leave by Cancel** — a restore is a write and none is authorised here.

Delete the downloaded file at the end of the run.

One shot: the preview panel with its eleven counts.

### 40. The deletion dialog says what the backup covers

`/data` → **Delete account**. Read gate 1's sentence and gate 2's warning, and
**Cancel at gate 1**. Nothing is typed into the confirmation field, and the
third gate is never reached.

**Pass — the offer no longer overstates itself.** Gate 1 does not say "full
backup"; it names what the file carries and names the stored provider keys,
the feedback already sent and the sign-in history as the three kinds it
cannot give back.

**Pass — the warning matches the cascade.** Gate 2 lists what erasure removes
without omitting goals, stored answers, merchant memory, the import history
or feedback, which the old wording did.

One shot: gate 1 with the sentence readable.

### 41. A scanned field's verification flag is announced

`/transactions`, on a transaction whose amount or date was read by a scan and
doubted. If the account holds none, set `scanFieldConfidence` on the open
form from the page rather than scanning a receipt — the attribute under test
is written by Material at construction and does not care how the flag was
raised. **Leave by Cancel.**

Only a rendered page shows this. `MatIcon` sets `aria-hidden="true"` on itself
in its constructor unless the template carries a *literal* `aria-hidden`, so
the source reads correctly, the template type-check passes, a screenshot looks
right, and the icon is announced to nobody.

**Pass — the flag reads its own label.** The `.verify-flag` beside the field
reports `getAttribute('aria-hidden') === 'false'` and a non-empty
`aria-label`, in the account's own language.

**Pass — the deliberately silent ones stay silent.** On the import review card
the date and currency flags sitting inside an already-labelled button still
report `aria-hidden === 'true'`, so the button is announced once rather than
twice.

One shot: the form with the flag, and the attribute read beside it.

### 42. Each split part's remove button names its row

The transaction form, **Split**, two parts. Nothing is saved; **Cancel** at the
end.

**Pass — two buttons, two names.** The remove buttons' accessible names differ
by position — part 1 and part 2 — where every row used to read the same
sentence and a screen reader heard it twice with nothing to tell the rows
apart.

**Pass — a dropped part is spoken.** Flip the type so a part's category is no
longer offered. The row disappears, as it always did, and now the live region
carries a sentence with the number of parts removed. Read it out of the
announcer's own live element rather than assuming it fired.

Shots: the two names, and the live region carrying the announcement.

### 43. The theme toggle's checked segment carries no empty strip

`/settings`, profile section, at **375px**. The container query the two
toggle-groups share answers below 420px.

**Pass — the three segments are padded alike.** `getComputedStyle(...).paddingInlineStart`
is the same on all three segments of the theme toggle, checked or not, and
matches the font-size group beside it. Before this branch the checked segment
carried a **30px** strip of space Material reserves for a checkmark that the
container query had already hidden.

One shot: the two toggle-groups at 375px, selected options visible.

### 44. The dropzone speaks the account's language

`/import/file`. Hand the dropzone's hidden input a file of an unsupported type
and an oversized one ([Fixtures](#fixtures)); a pane cannot open a file picker.
Nothing is imported and nothing is written.

**Pass — both messages come from the catalogs.** The rejection text renders in
the account's own language, not as the English literals the component used to
push into `errorMessage`, and neither message contains a raw catalog key.

One shot: the message under the dropzone.

### 45. The three chips read in dark mode

`/dashboard` and `/transactions`, in the dark theme, then again in light. The
income, expense and warning chips are the three pairs the new contrast gate
found below WCAG AA — 4.09, 3.00 and 4.10 against their own tinted
backgrounds.

A script computes a ratio from two token values. This is the other half:
what the browser actually composites on a real card, with the card's own
background behind the chip and the account's font scale in force. Switch
between the themes through the service, as
[Switching the theme](#switching-the-theme) says, and put the noted
preference back at the end.

**Pass — every chip clears 4.5:1 where it is actually painted.** Measure each
chip's text against everything painted under it, as
[Reading a painted colour](#reading-a-painted-colour) does; all three are at
or above 4.5:1 in dark, and the light theme is unchanged from before the
branch.

**Pass — the fix did not cost legibility elsewhere.** The same chips in light
mode, and the stat cards that share the tokens, still read as they did.

Shots: the three chips in dark, and the same three in light.

### 46. A receipt is graded and offered its own type's categories

`/import/file`, with `jp.png` fed as journey 8 feeds it, and a `window.fetch`
wrapper armed before the file goes in. This journey's review step is shared:
journeys 49, 48, 51 and 52 run on it in that order, journey 57 reads its
receipt badge there, and journey 50 watches its Import. Read them first — the
step is left only once. The Import at the end is the one receipt write this
run is authorised to make ([What a run may touch](#what-a-run-may-touch)).

**Arm the wrapper.** The pane's network log may record same-origin requests
only ([Panes and viewports](#panes-and-viewports)), so it is no evidence about
a provider request either way. Record the bodies bound for the three provider
hosts and pass every call through — journey 19's shape, recording rather than
failing:

```js
window.__j46 = { fetch: window.fetch, bodies: [] };
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input
    : input instanceof URL ? input.href : input.url;
  if (/^https:\/\/(generativelanguage\.googleapis\.com|api\.openai\.com|api\.anthropic\.com)\//.test(url)) {
    window.__j46.bodies.push(typeof init?.body === 'string' ? init.body : '');
  }
  return window.__j46.fetch.call(window, input, init);
};
```

**Know which provider will be asked.** The Gemini client looks `fetch` up on
every request, so the wrapper sees its calls. The Claude and OpenAI clients
keep the `fetch` they found when they were built, which is before any wrapper
a run can arm, so a request to either never reaches the list. Two requests
matter here, and each has its own select in `/ai`'s **Provider Preferences**
card: the extraction goes to the provider **Receipt Scanning** names
(`llmProviderPreferences.receiptScanning`), and the categoriser to the one
**Categorization** names (`llmProviderPreferences.categorization`). Read both
first. The card renders only when more than one provider is configured; with
one key, both requests go to it. The first criterion below is about the
categoriser, so it needs **Categorization** on Gemini — under Claude or OpenAI
it is left to the specs, and the run's report says so — and its opening
check, that the list holds the extraction request, needs **Receipt Scanning**
on Gemini as well.

**Process with AI** → the processing step → **Continue** → Review.

**Pass — the categoriser is offered one side of the ledger, or not asked.**
`window.__j46.bodies` holds at least the extraction request. Either a body
carrying *Categorize these transactions* lists, under *Available categories:*,
no income parent — no line beginning `employment:`, `self_employment:`,
`investments:`, `rental:`, `government:` or `other_income:` — or there is no
such body at all. A row whose extraction already named a category on its own
side of the ledger is not sent to the categoriser. A row the extraction left
unnamed, or named for the other side, goes to the ladder, whose first rung is
category memory: a merchant it remembers on the row's side is answered there,
with no provider call either, and only a row that rung cannot answer is sent,
and then the body is there to read. So for this purchase an absent body is
itself the evidence, and the row's `categoryConfidence` says which answered
it — 0.8 for the extraction's own category, 0.95 for memory's
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).

**Pass — the flags match the grades.** Read the row's grades off the wizard,
`ng.getComponent(document.querySelector('app-import-wizard')).extractedTransactions()[0].fieldConfidence`.
The amount carries its `.verify-flag` exactly when `amount` is under 0.7, and
the date button carries `needs-verify` exactly when `date` is. The *Dated Aug
14, 2026 — keep it?* chip is journey 8's question about a past day, not a
grade, and stands either way.

Record the row's description. Run journeys 49, 48, 51 and 52 and journey 57's
badge reading, then **Keep** the date and **Continue** → the confirm step.

**Read the memory the Import will teach.** Confirming writes the receipt's
merchant into the category memory, and into the tag memory where the row was
offered a tag — new entries, or changed ones the account already had. Both
services are root singletons, reachable through the wizard's import
service while the wizard is on the page; the Import's move to `/transactions`
is an in-app navigation, so the references kept here outlive it:

```js
const svc = ng.getComponent(document.querySelector('app-import-wizard')).importService;
window.__j46.memory = { category: svc.categoryMemory, tag: svc.tagMemory };
window.__j46.before = {
  category: await svc.categoryMemory.exportAll(),
  tag: await svc.tagMemory.exportAll(),
};
```

Arm journey 50's observer, and **Import 1 Transaction**.

**Pass — the write.** The wizard lands on `/transactions`, and the row is
there under the description recorded. Delete it through the list — its receipt
goes with it — and leave the notice alone, the pointer off it, until it goes:
the row leaves the list at once, but its delete waits ten seconds for the
notice's **Undo**
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)),
and a search inside that window finds none whether or not anything was
deleted. Once the notice has gone, search for the description: none. Then
go to `/import/history` through the app's own links — **Your Data** in the
navigation, then its **View History** button — and delete the record the
Import wrote by its own **Delete**; the list reads back without it. Both links
are the app's router, so `window` and what this journey keeps on it survive
the move. Typing the address or a pane `navigate` loads the page afresh and
drops `window`. `sessionStorage` would not carry what the restore needs: the
two `before` arrays would serialise, but the restore calls the two memory
services themselves — live root singletons, reached through a wizard that is
gone by then — and a live service does not. Then, still on that page, put the
memory back — every entry the Import added or changed, and nothing else.
`exportAll()` is a server read:

```js
const { memory, before } = window.__j46;
const FIELDS = {
  category: ['categoryId', 'sampleDescription', 'count'],
  tag: ['tags', 'suppressed', 'sampleDescription', 'count'],
};
const same = (kind, a, b) =>
  FIELDS[kind].every(f => JSON.stringify(a[f]) === JSON.stringify(b[f]));
const touched = {};
for (const kind of ['category', 'tag']) {
  touched[kind] = [];
  for (const entry of await memory[kind].exportAll()) {
    const was = before[kind].find(e => e.merchantKey === entry.merchantKey);
    if (was && same(kind, was, entry)) continue;
    await (was ? memory[kind].restore(was) : memory[kind].forget(entry.merchantKey));
    touched[kind].push(entry.merchantKey);
  }
}
const back = async kind => {
  const now = await memory[kind].exportAll();
  return now.length === before[kind].length && before[kind].every(was => {
    const entry = now.find(e => e.merchantKey === was.merchantKey);
    return entry !== undefined && same(kind, was, entry);
  });
};
({ touched, back: { category: await back('category'), tag: await back('tag') } });
```

`FIELDS` names what each memory's `restore` writes back, and all it can: an
entry's `updatedAt` is stamped by the write itself, so a restored entry carries
the time of the restore and the comparison leaves that field out.

**Pass — the restore.** `touched.category` names the receipt's merchant, and
both `back` flags are `true`: a second server read finds each memory holding
exactly the merchants it held before the Import — an added entry gone — and
every one of them carrying the fields in `FIELDS` as they were first read.
Reload, which drops the wrapper with the page.

One shot: the review card with its flags, before any of the journeys below
touch it.

### 47. The backup door checks the category

`/import/file`, `backup-47.json` on the wizard's input
([Fixtures](#fixtures)) → the processing step → **Continue** → Review. Leave
before Import.

**Pass — each row on its own side's catch-all.** The expense row's category
chip reads *Other* and the income row's *Other Income*, the account's own
catch-alls for each side, and each carries the low-confidence dot —
`.confidence-dot.low-confidence` — where a category the account still holds
would carry the full one
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)). The
header reads *2 / 2*, and nothing is written: leave by the wizard's back
arrow, and Transactions and `/import/history` are unchanged.

One shot: the two cards.

### 48. The review card announces

On journey 46's review step, after journey 49. Each change below is read back
out of the CDK live announcer's own element, in a step of its own after the
change: the announcer writes on a timer of its own, so a read in the same
script finds the sentence before.

```js
document.querySelector('.cdk-live-announcer-element').textContent;
```

- **A tag, filed and removed.** **Add tag** on the scanned row → `e2e-48` →
  Enter → *Tag e2e-48 added to {description}*. Its chip's remove → *Tag e2e-48
  removed from {description}*. The row is back to the tags it arrived with.
- **The country.** The location chip's country menu → **No country** →
  *Country removed from {description}*. Picking a country instead says
  nothing, by design.
- **An amount the currency cannot hold.** **Add a row**, description
  `e2e-48`, Enter. Its currency chip → **USD**, unless it already reads USD →
  amount **0.40** → Enter. Then its chip → **JPY**: the amount goes back to its
  *Add an amount* placeholder, the snackbar reads *1 amount rounds to nothing
  in JPY — add it again*, and the live element carries that same sentence, once
  — it is the snackbar's own announcement, not a second one
  ([ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)).

**Pass:** three sentences for three changes, each naming the row, and the
blanked amount spoken once. The `e2e-48` row stays for journeys 51 and 52.

One shot: the snackbar over the blanked row.

### 49. The held Continue reveals

On journey 46's review step, first of the four. **Add a row**; press Escape
in its open description editor, so the row stays blank. Press **Continue**.

**Pass — nothing advances.** The stepper is still on Review,
`ng.getComponent(document.querySelector('app-import-wizard')).stepper.selectedIndex`
reading `2`, and Continue reads `aria-disabled="true"`: it looks held, and a
press still reaches it.

**Pass — the row that holds it is revealed.** The blank row's card is
scrolled into the middle of `.transactions-list` as far as the list can
scroll, and `document.activeElement` is its `.amount-input` — the field it is
missing. An unfilled row outranks the scanned row's date question.

Press Escape in the amount field, then **Remove** on the blank row: it goes
in one press, with no question — it carries nothing made on the card — and
the live element reads *an untitled row removed*.

One shot: the revealed row with the caret in its amount field.

### 50. The sealed steps

Journey 46's Import, watched. The write takes a moment, and the lock stands
only while it runs, so arm an observer on the confirm step before pressing
Import:

```js
window.__j50 = { most: 0, label: null };
const heads = () => [...document.querySelectorAll('.mat-step-header')];
window.__j50.observer = new MutationObserver(() => {
  const sealed = heads().filter(h => h.querySelector('mat-icon.seal-icon'));
  if (sealed.length > window.__j50.most) {
    window.__j50.most = sealed.length;
    window.__j50.label = sealed[0].querySelector('mat-icon.seal-icon').getAttribute('aria-label');
  }
});
window.__j50.observer.observe(document.querySelector('app-import-wizard'),
  { childList: true, subtree: true });
```

The route change after the write keeps `window` — it is the app's own router,
not a page load — so read `window.__j50` on `/transactions`, then
`window.__j50.observer.disconnect()`.

**Pass:** `most` reached **4**, every step header, and `label` reads *Step
locked while the import is in progress* in the account's language. The lock's
leaving is the smoke's to pin: after a successful write the wizard is gone,
and the emulator case drives a refused one back to Review and finds none.

One shot, if the window allows: the headers mid-write. A shot taken by hand
usually misses it; the observer's record is the evidence either way.

### 51. An off-list currency

On journey 46's review step, on journey 48's `e2e-48` row, then in the add
form.

**The card.** The row's currency chip → the menu's last item, *Other
currency…* → the dialog, *Enter a currency code*. Type `XYZ` → **Confirm**:
*Not a currency code — use its three letters, such as ISK*, and the dialog
stays. Clear it, type `isk` → **Confirm**: the dialog closes, the chip reads
**ISK**, and focus is back on the chip. Where the session is on the built-in
rates alone, `ISK` is refused instead with *No exchange rate for ISK yet, so it
cannot be converted* — which is the other half of the dialog, and a pass of its
own; the Settings rate line says which rung is loaded.

**The form**, after journey 46's restore. `/transactions` → **Add** → the
currency select → *Other currency…* → the same dialog → `ISK` → **Confirm**:
the select reads ISK and lists it among its options. Then focus the closed
select and press **End**: the value moves to the last option and straight back,
and **no dialog opens** — a keypress on a closed select is not a request for a
dialog. **Cancel** the form; nothing is saved.

One shot: the dialog with its refusal showing.

### 52. Remove asks for an edited row

On journey 46's review step, on the `e2e-48` row — a description typed and a
currency chosen on the card, so it carries work made there. **Remove**.

**Pass — the question.** *Remove this row?* — *Your changes to e2e-48 will be
lost. To leave it out of this import and keep them, deselect it instead.*
Answer **Cancel** (the pane's Escape reaches no dialog): the row stays with its
edits, and focus is back on its **Remove**.

**Pass — the answer.** **Remove** again, and answer **Remove**: the row goes,
the live element reads *e2e-48 removed*, and focus lands on the scanned row's
own **Remove**. Only the scanned row is left for journey 46's Import.

One shot: the question over the row.

### 53. The CSV round trip

`/data`, the data hub Settings leads to. The door is offline: no provider call
and no import record.

**The export.** **Transactions CSV** → save the file where the browser offers.
Read its first line from a terminal (`head -1` on the saved file).

**Pass — the header is the contract's.** `Date,Type,Category,Description,Amount,Currency,Amount (Base),Note,Tags,Location,Period,Recurring`
([csv-format.md](csv-format.md)).

Write `e2e-53.csv` from it ([Fixtures](#fixtures)) and hand it to the data
page's own hidden input.

**Pass — the preview matches every category.** Two rows, and no *rows'
categories could not be matched* line under them:
`ng.getComponent(document.querySelector('app-data-management')).unmatchedCategoryCount()`
reads `0` ([ADR 0150](ADR/0150-the-csv-reads-back-what-it-writes.md)).

**Import 2 Transactions** → *Confirm Import* → **Import** (the one CSV write
this run is authorised to make) → *2 transactions imported*.

**Pass — both rows, as the file named them.** On `/transactions`, `e2e-53
income` and `e2e-53 expense` stand under the two categories copied into the
file, and the expense row carries **one** tag, `a; b` — not two.

Delete both through the list. Each leaves the list at once and waits ten
seconds for its notice's **Undo** before it is deleted
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md));
the second delete makes the first real. Leave the second's notice alone,
the pointer off it, until it goes, or leave the page by the app's own
navigation and come back; then search `e2e-53`: none. A search inside the
window finds none whatever was deleted, and a reload inside it can keep the
row. Delete the exported file at the end of the run.

Two shots: the preview, and the two rows in the list.

### 54. One figure, one rate

`/dashboard` and `/reports`, both on this month. Read-only.

**Pass — one figure.** The dashboard's **Total Expenses** card and the
**Total Expenses** on `/reports`' Categories tab read the same figure for the
month. Both sum the rows' write-time snapshots
([ADR 0148](ADR/0148-every-figure-names-its-rate.md)) and neither reconverts a
foreign row at today's rate, so they agree even on an account whose foreign
rows' rates have moved since they were written.

**Pass — the captions.** The dashboard's Upcoming card reads *Scheduled net*
with **At today's rate** beside it; so does the weekly recap's bills line where
the recap is on, and the forecast's projected net on `/reports`. At 375px each
caption stays inside its card, wrapping rather than overflowing: no spec
measures them at that width.

One shot: the Upcoming card's net with its caption.

### 55. The rate line tells the time

Settings → **Preferences**, the line under the base-currency select. Read-only;
journey 19's ladder machinery is not used.

**Pass:** on a live or saved table the line reads a date **and** a time —
*Exchange rates updated {date} at {time}*, or *Could not update exchange rates
— using saved rates from {date} at {time}* — with the time on the locale's own
clock: `2:05 PM` in English, `14:05` in Japanese. On the built-in rates it
names neither, which is correct: the constants carry no stamp.

One shot: the line.

### 56. Progress indicators and the row button

**Every indicator has a name or is hidden.** On `/budgets` and `/dashboard`:

```js
[...document.querySelectorAll('[role="progressbar"]')]
  .filter(el => !el.closest('[aria-hidden="true"]'))
  .filter(el => !(el.getAttribute('aria-label') ?? '').trim()
    && !el.getAttribute('aria-labelledby'))
  .map(el => el.outerHTML.slice(0, 120));
```

**Pass:** `[]` on both, with the budget and goal bars present to be counted.
A loading spinner stands only while a page fetches; whether one was caught is
noted rather than forced.

**The row button**, on `/transactions` at 375px, where the list renders rows.
Tab from the controls above the list until focus reaches the first row.

**Pass — two stops, menu first.** Focus lands on the row's menu button, named
*More actions for {description}*, then on `button.row-activate`, named
*{description}, {amount}, {date}*, with the ring drawn round the whole row
([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).

**Pass — every way in opens the row once, and only the row.** Enter on the
row button opens the edit form → **Cancel**. A click on the row's category
strip opens it → **Cancel**. A click on the menu button opens the menu and
not the form; close it from its backdrop. A leftward swipe on the row still
reveals **Edit** and **Delete**, which are left untouched; a tap on the row
closes the drawer again.

One shot: the focused row with its ring.

### 57. The colour pairs where they are painted

The pairs the contrast gate scores, measured where they are painted, in dark
and then light. Switch the theme through the service, as
[Switching the theme](#switching-the-theme) says — never the root's classes
alone, and never the Settings control, which writes `preferences.theme` —
and put the noted preference back at the end.

Measure with `ratio(el)` from
[Reading a painted colour](#reading-a-painted-colour), which composites a
translucent fill over what lies under it and reads the `color(srgb …)` a
`color-mix()` computes to. The scrape this journey first used took the first
background that was not transparent and read channels as `rgb()` gives them,
so a `color-mix()` tint anywhere under a pair — every named surface token is
one ([ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md))
— came back whole and near black. In a hidden
pane, finish the page's transitions after each theme switch and before any
reading ([Panes and viewports](#panes-and-viewports)).

- **The add form's type toggle**: `.type-toggle .mat-button-toggle-checked`,
  once on Expense and once on Income. **Cancel** the form.
- **A review card's receipt badge**: `.receipt-badge`, on journey 46's review
  step.
- **The period selector**: `.period-toggle .mat-button-toggle-checked`, and
  `.period-chip` where a custom period already stands — the run does not pick
  one to make it.
- **The bottom navigation at 375px**: the active `.nav-item`'s label, and the
  glyph in its `.icon-pill`.
- **The stat cards**: on `/reports?tab=monthly`, the glyph in the
  `.stat-icon.tone-neutral` box of *Best Month* and *Worst Month* — the only
  stat cards on the default, neutral tone, shown when the period holds a
  transaction — and on `/dashboard` the card labels, `.stat-label`.

**Pass:** every text reads at least 4.5:1 in both themes, and the two glyphs
— the active pill's and the stat-card icon's — at least 3:1, the bar for a
non-text graphic ([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).

Two shots: the pairs in dark, and in light.

### 58. Boot as Alex (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators.** [Pre-flight](#pre-flight) done, and Alex's session injected
([Signing in a seeded account](#signing-in-a-seeded-account)). `/household`, at
a desktop width, where the sidebar renders.

**Pass — the setup.** The page shows *Start a household* and *Invites for
you*, with no invites. The sidebar's **Household** link carries
`aria-current="page"`, and Settings shows the **Household** link card — an
anchor, so Tab reaches it. No new `error`-level console entries across the
second navigation.

One shot: the setup.

### 59. Create and rename (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Alex. *Start a household* named `Chen home`.

**Pass — the member view.** Alex is listed as **Owner**, and *Income and
spending* for this month equals what `/transactions` totals for the same
month — Alex is the only member, so the household is his figures exactly.

Rename it, through *Rename the household*, to a name of exactly **60
characters**, the most the rules take. Journey 63 reads it at phone width.

**Pass — the name.** The page header shows all 60 characters, wrapping rather
than cut, and the field takes no 61st.

Two shots: the member view, and the renamed header.

### 60. Invite (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Alex. Keep the emulator log open beside the pane.

1. **Invite Sam**, `sam.lee@example.com`. **Pass:** the snackbar says the
   invite could not be emailed but is waiting in the app, and the pending list
   shows Sam's address, its expiry and *Couldn't be emailed* (within its first
   40 seconds it may read *Sending the email…*). The network log shows a POST
   to `/demo-home-account/asia-east1/inviteToHousehold` on port 5001 — the
   region in the path is the point. The emulator log shows the send refused at
   `127.0.0.1:1`, and neither `Unable to access secret` nor `No value found
   for secret parameter`.
2. **Revoke it.** **Pass:** gone from the pending list, and
   `$FS/householdInvites` answers `{}`. Invite Sam again.
3. **The refusals.** An address no account uses answers *No account uses that
   email address…*; Alex's own, `alex.chen@example.com`, answers *You can't
   invite yourself.* The first spends one of Alex's ten lookups; the second is
   refused before the count.
4. **The cap, last.** Give Alex a spent quota past the rules, with a window
   that opens now — a count with no `windowStart` opens a fresh window, by
   design:

   ```bash
   curl -s -X PATCH -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
     "$FS/inviteQuotas/<alex-uid>" \
     -d "{\"fields\":{\"count\":{\"integerValue\":\"10\"},\"windowStart\":{\"timestampValue\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}}}"
   ```

   Invite any address but Alex's own. **Pass:** *You've sent as many invites
   as allowed for now. Try again later.* Then delete the document, so the
   journeys after this one can invite:
   `curl -s -X DELETE -H 'Authorization: Bearer owner' "$FS/inviteQuotas/<alex-uid>"`.

Three shots: the pending invite, a refusal, and the cap message.

### 61. Join as Sam (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators.** Swap to Sam's session, and `/household`.

**Pass — the invite.** *Invites for you* lists Alex's, *Invited by Alex
Chen* and *Sent from alex.chen@example.com* — the address Alex's provider
verified — with its expiry. **Accept** opens the confirmation, which names
that address and the household, and says that everyone, and anyone who joins
later, will see all Sam's transactions, past and future, and that the
members' devices receive his receipt photos' links, *which keep opening the
photos after you leave, until you delete the receipt*. **Join** leads to the
member view, with focus on its first heading, *Income and spending*, and the
message names the household as it is called now.

**Pass — two members' rows, in Sam's currency.** Sam's base is JPY. Every row
carries its member's chip on its third line. Alex's USD rows read in yen, and
Alex's line counts his unstamped ¥3,200 *Board game café* row as ¥3,200 — as
stored it holds a USD snapshot, which read as yen would be about ¥22. Alex's
custom category, *Board games*, shows by name.

**Pass — nothing to press.** No row is a control:

```js
const list = document.querySelector('app-household-overview');
[list.querySelectorAll('app-transaction-row button.row-activate').length,
 list.querySelectorAll('app-transaction-row button, app-transaction-row a[href]').length];  // [0, 0]
```

No row shows a receipt icon. The seed's rows carry no receipt, so the ledger
spec, not this journey, is what pins the stripping.

Two shots: the confirmation, and the joined view.

### 62. Plans (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Sam. *Budgets and goals*.

**Pass — read-only cards.** Both members' budgets and goals are shown, under
each member's name, and none of them holds a control that does anything:

```js
const plans = document.querySelector('app-household-plans');
[...plans.querySelectorAll('button, a[href], input')].filter(el => !el.disabled).length;  // 0
```

No budget menu, no *View transactions*, no *contribute*, and every checklist
box disabled. The headings nest: the section's `h2`, a member's `h3`, a card's
`h4`. A budget whose `spent` belongs to another period reads 0 with
*…hasn't been updated yet, so it shows 0 here* — every budget `seed.mjs`
writes, which carries no `spentPeriod`; the seed's household budget is current
and shows its figure.

One shot: the section.

### 63. Widths and themes (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Sam, on the member view. Give Sam a display name of 96
characters with no space in it, past the rules, so the longest name the page
meets is an unbreakable one:

```bash
curl -s -X PATCH -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
  "$FS/households/<hid>/members/<sam-uid>?updateMask.fieldPaths=displayName" \
  -d "{\"fields\":{\"displayName\":{\"stringValue\":\"$(printf 'Samuel%.0s' {1..16})\"}}}"
```

At **375px** and at **1024px or wider**, each in light and in dark — switch
the theme on the root element as journey 19 does, and finish the page's
transitions before reading a colour in a hidden pane.

**Pass — nothing overflows.** Nothing scrolls sideways
(`const m = document.querySelector('.main-container'); m.scrollWidth <= m.clientWidth`),
nothing on the page ends in an ellipsis, and journey 59's 60-character name
and Sam's 96 characters wrap inside the header, the member lines, the chips
and the member list.

**Pass — the period selector's checked segment carries no empty strip.** At
375px, on `/household` and again on `/dashboard`, every segment of the period
selector is padded alike, checked or not:

```js
[...document.querySelectorAll('app-period-selector mat-button-toggle')].map(segment => {
  const button = segment.querySelector('.mat-button-toggle-button');
  const label = segment.querySelector('.mat-button-toggle-label-content');
  const inset = Math.round(label.getBoundingClientRect().left - button.getBoundingClientRect().left);
  return `${getComputedStyle(button).paddingInlineStart} ${inset}`
    + (segment.classList.contains('mat-button-toggle-checked') ? ' checked' : '');
});
```

Every entry reads the same, bar the `checked` mark. The first run found a
**30px** empty strip on the checked segment on both pages — Material's space
for a checkmark the selector had hidden with CSS, journey 43's class. The
selector asks Material not to reserve it (`hideSingleSelectionIndicator`).

**Pass — no scrollbar under the household's period selector.** At 375px:

```js
const strip = document.querySelector('app-household-overview .period-toggle-scroller');
[strip.scrollWidth <= strip.clientWidth, strip.offsetHeight === strip.clientHeight];  // [true, true]
```

The first run measured a strip narrower than its segments by less than a
pixel, which scrolled and drew a horizontal scrollbar under them: an
`offsetHeight` of 64 over a `clientHeight` of 56.

Four shots: phone in light, phone in dark, desktop in dark, and the period
selector at 375px.

### 64. Leave, rejoin, remove, decline (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators.**

1. **Sam leaves**: *Leave household*, confirmed. **Pass:** Sam's page returns
   to the setup; Sam's member document answers 404 and his profile carries no
   `householdId`; swapped to Alex, the member list no longer names him.
2. **Alex invites Sam again, and Sam accepts again.** **Pass:** both are
   members, as in journey 61.
3. **Alex removes Sam.** The confirmation names him. **Pass:** Alex's list
   drops him. Swapped to Sam, the page shows the setup, and his profile reads
   back with no `householdId`. There is no notice here, and that is right: the
   removal landed while Alex's session was the one loaded, so Sam's page never
   saw the membership live and takes the path for one that ended while no page
   listened — the setup, and the pointer cleared quietly. The notice for a
   removal seen live is pinned by `household.service.smoke.spec.ts`.
   With the keyboard, confirm the removal from Sam's *Remove*: once his row
   goes, focus is on the *Members* heading (no other member is left to
   remove), not on the page itself — `document.activeElement` is
   `#household-members-title`.
4. **Alex invites Sam again, and Sam declines.** If Sam has had three invite
   mails charged in the last 24 hours — journey 60's two and step 2's — this
   invite's entry in Alex's pending list reads *Not emailed: the daily email
   limit was reached*: `held`, the recipient cap. Every send in this venue
   fails, but each is charged before it is sent. Before declining, tell the
   app it is offline (`window.dispatchEvent(new Event('offline'))`, as in
   journey 66): *Accept* is refused with *You're offline. Household changes
   need a connection.* before any dialog opens; then
   `window.dispatchEvent(new Event('online'))`. **Pass:** after the decline
   the invite is gone for both, and `$FS/householdInvites` answers `{}`. With
   Decline pressed from the keyboard, focus is on the *Invites for you*
   heading once the invite's row goes.

Three shots: the list after the leave, Sam's setup after the removal, and the
held invite.

### 65. Dissolve (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Alex. Invite Sam once more, so there is a pending invite for
the dissolve to withdraw.

*Dissolve household* → the warning → **Continue** → the final confirmation.
**Dissolve** stays disabled until `DELETE` is typed.

**Pass — nothing left.** The page returns to the setup. Past the rules, the
household answers 404, its members collection `{}`, `householdInvites` `{}`,
and neither profile carries `householdId`.

Two shots: the typed confirmation, and the setup after it.

### 66. Offline and regression (superseded by 68–77)

*Superseded by 68–77: it drove the household design of PRs #462 and #463,
whose members read each other's whole records and belonged to one household
at most. Kept for history; not run.*

**Emulators**, as Alex, on the setup. The pane cannot take the network away,
so tell the app it has gone: `window.dispatchEvent(new Event('offline'))` —
the event the app's online signal is built from. Diagnostic-grade, and
recorded as such.

**Pass — offline.** The page shows *You're offline. What's shown may be out
of date, and household changes need a connection.* *Create household* is
refused with *You're offline. Household changes need a connection.*, and
nothing is written. `window.dispatchEvent(new Event('online'))` clears the
note, and the refusal with it: *Create household* named `E2E online` shows
no offline message, *Your household is ready.* follows and the member view
renders. Dissolve it through the typed confirmation, back to the setup —
both writes to the emulators only.

**Pass — the rest of the app.** Count the `error`-level console entries, then
visit Dashboard, Transactions, Budgets, Reports and Household through the
app's own links. Each renders Alex's own figures, and no new `error`-level
entry appears.

One shot: the offline note over the setup.

### 67. A household formed and dissolved live (superseded by 78)

*Superseded by 78: it formed a household of the design merged in PRs #462
and #463 (ADRs 0152–0156), whose members read each other's whole records.
Kept for history; not run.*

**Production, once, after the merge** — when both deploy jobs have finished
and the callable's invoker binding reads back public
([household.md](household.md#operator-runbook)). The main checkout on
`main`, `npm start`, and checks 1 to 3 before anything: check 2 expects
`["home-accounter"]`. Two writes of *What a run may touch* are this
journey's, and the invite is made only if the user names a recipient address
at that moment.

Before anything else, note this month's row count on `/transactions` and the
dashboard's totals.

1. **`/household` shows the setup.**
2. **Create `E2E household`.** **Pass:** the member view, with *Income and
   spending* for this month equal to what `/transactions` totals for it.
3. **Invite — only to an address the user names now**, and ask that person
   not to accept: a member reads this account's transactions, categories,
   budgets and goals until the dissolve. **Pass:** the invite stands pending
   as *Emailed*, and the mail arrives in that inbox. Any answer the callable
   gives with a reason — *No account uses that email address* included —
   proves it is deployed, public and in `asia-east1`: the client calls that
   region and no other, and a function that is missing there, private, or
   deployed elsewhere answers with no reason at all, which the page shows as
   the generic *Something went wrong* — with a CORS error in the console for
   a private one ([household.md](household.md#operator-runbook)). If the
   network log captures the call, its URL is
   `https://asia-east1-home-accounter.cloudfunctions.net/inviteToHousehold`;
   if it does not, that proves nothing, because a request to a third-party
   host can be missing from the log ([Panes and viewports](#panes-and-viewports)).
4. **Dissolve**, with its typed confirmation. **Pass:** the setup, and the
   pending invite gone.
5. **Reload.** **Pass:** the setup again, and the user document carries no
   `householdId`:

   ```js
   const household = ng.getComponent(document.querySelector('app-household')).householdService;
   const profile = await household.firestore.getDocument(`users/${household.auth.userId()}`);
   'householdId' in (profile ?? {});  // false
   ```

   `householdService`, `firestore` and `auth` are private — TypeScript's word,
   which the running page does not enforce, as journey 14 says.
6. **Nothing else moved.** This month's row count on `/transactions` and the
   dashboard's totals read what they read before step 1.

Anything the run left behind is removed through the page, and its absence
read back.

Two shots: the member view, and the setup after the reload.

### 68. The switcher

**Emulators.** [Pre-flight](#pre-flight) done, and Sam's session injected
([Signing in a seeded account](#signing-in-a-seeded-account)). `/household`,
at a desktop width, where the sidebar renders.

**Pass — the membership joined first.** The header's *Viewing household*
select reads *Chen home*: this device has no choice of Sam's yet, so the page
opens on the membership he joined earliest. *Shared transactions* lists
Alex's *Electric bill* and *Cinema tickets* and Sam's *Supermarket* and
*Airport taxi*, each with its member's chip. Alex's two read in dollars with
*≈ ¥…* and *At today's rate* under them; Sam's read in yen with no caption. No
private row is there, of either member:

```js
const shown = document.querySelector('app-household-overview').innerText;
['Farmers market', 'Hardware store', 'Bookshop', 'Parking garage', 'Convenience store']
  .filter(description => shown.includes(description));  // []
```

Only Sam's own rows carry the flag that links a row to a goal.

**Switch with the keyboard.** Tab to the switcher and open it with Space. The
options read *Chen home*, *Trip fund* with *Owner* beside it, and *Start or
join another household*. Arrow to *Trip fund* and press Enter.

**Pass — the address and focus follow.** `location.pathname` is
`/household/trip-fund`, and focus is on the first heading of the view that
came in: `document.activeElement.id` is `household-overview-title`. The view
lists Sam's *Train tickets* and *Airport taxi* — the one row shared into both
households, in each — and Kai's *Hostel deposit* and *Rail pass*, in euros
with the caption. The plans show *Summer trip*, ¥30,000 of ¥400,000 from
Kai's contribution, and no budget. *Members* names Sam as *Owner*, with the
invite, rename and dissolve controls a Chen home member does not have.

**Pass — the choice is remembered.** Reload: still Trip fund. Then open the
bare `/household`: Trip fund again, the last household chosen on this device
(`localStorage['household.selected.<sam-uid>']` reads `trip-fund`), with the
address left as `/household`.

**Pass — the setup beside the memberships.** Choose *Start or join another
household*: the setup opens under the switcher, *Start a household* and
*Invites for you*, with focus on the invites heading
(`household-invites-title`) and the address unchanged. Choose *Chen home*:
its view comes back, with focus on `household-overview-title`.

Two shots: Chen home as it opens, and Trip fund after the switch.

### 69. Sharing from the row menu and the form

**Emulators**, as Alex, on `/transactions` for this month. *Hardware store*
is private, and holds a note, the tags *home* and *diy*, and a place.

1. **Share it from its menu.** The row's menu → *Share with…* → *Share with
   households*, one checkbox, *Chen home*, unchecked, and the line *Household
   members see the type, amount and currency, date, description and
   category, never the note, receipts, tags or place.* Check it and **Save**.
   **Pass:** the row wears *Shared · Chen home*, named *Shared with Chen home*
   for a screen reader, and the copy past the rules holds the fields a copy
   may hold and nothing else:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/households/chen-home/ledger/<alex-uid>_tx-hh-4" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(Object.keys(JSON.parse(s).fields).sort().join(" ")))'
   # amount bucket bucketGroup category categoryId currency date description gen memberUid pv sourceId type updatedAt
   ```

   No `note`, `tags`, `location`, receipt field, `goalId` or base-currency
   snapshot. The row itself names `households/chen-home` in `sharedWith`.
2. **Sam sees it.** Swap to Sam, as
   [Signing in a seeded account](#signing-in-a-seeded-account) says, and
   reload the page: it comes back as him where it stood. Then open
   `/household/chen-home`. **Pass:** *Hardware store* is listed with Alex's
   chip, in dollars with *≈ ¥…* and the caption, under *Home & Garden*, with
   no receipt icon — and none of what stayed with Alex:

   ```js
   const row = [...document.querySelectorAll('app-household-overview .overview-row')]
     .find(r => r.innerText.includes('Hardware store'));
   ['Shelf brackets', 'diy', 'Ace Hardware'].filter(text => row.innerText.includes(text));  // []
   ```

3. **Stop sharing it from its menu.** Back as Alex: the row's menu → *Stop
   sharing* → *Stop sharing with Chen home?*, *They'll no longer see "Hardware
   store", and none of their goals will count it.* Confirm. **Pass:** the chip
   is gone, the copy answers 404, and swapped to Sam again, the row has left
   Chen home's list.
4. **Share from the form.** Edit *Bookshop*. The form shows *Shared with*,
   one chip, *Chen home*, and the same line about what members see. Select the
   chip and **Save**. **Pass:** the row wears the chip, and
   `.../ledger/<alex-uid>_tx-hh-5` exists. Edit it again and deselect the
   chip: the form says *A household you stop sharing with no longer sees this
   transaction, and none of its goals count it.* **Save**. **Pass:** the copy
   answers 404, and the row's `sharedWith` names no household.

Three shots: the row's chip, the row in Sam's view, and the form's chips.

### 70. Bulk select

**Emulators**, as Alex, on `/transactions` for this month.

1. **Select mode.** Press *Select*: the bar reads *0 transactions selected*
   beside *Done*, and *Select all shown*, *Share with…* and *Stop sharing*
   appear, the last two held. Choose *Hardware store* and *Bookshop* with the
   pointer and *Parking garage* from the keyboard: Tab to its row's
   checkbox, named *Parking garage, -$12.00, …*, and press Enter. The
   table's row is no focus stop of its own; its checkbox is, and Enter there
   chooses the row. **Pass:** *3 transactions selected*, and the page's
   polite live region carries that count as one message, replaced rather
   than queued at each choice.
2. **Share with…** opens *Share with households* for *3 selected
   transactions*, *Chen home* checked — the only household — and **Share**.
   **Pass:** while the run lasts a determinate bar reads *Updating who the
   selected transactions are shared with* (three rows can finish before a
   read; record whether it was seen), then exactly one notification, *Shared 3
   transactions with Chen home*:

   ```js
   document.querySelectorAll('mat-snack-bar-container').length;  // 1
   ```

   Each of the three wears *Shared · Chen home*, and Chen home's ledger holds
   three more copies of Alex's, `tx-hh-4`, `tx-hh-5` and `tx-hh-6`.
3. **Stop sharing.** Choose the same three again if the run cleared the
   choice. *Stop sharing* → *Stop sharing with households*, with *Chen home*
   checked (check it if it is not) → **Stop sharing**. **Pass:** one
   notification, *Stopped sharing 3 transactions with Chen home*; the chips
   are gone, and so are the three copies.
4. **Done.** **Pass:** the bar leaves select mode, the checkboxes go, and
   focus stays on the toggle.

Two shots: the bar with three chosen, and the list after the share.

### 71. Offline share and unshare

**Emulators**, as Alex, on `/transactions`. The pane cannot take the network
away, so tell the app it has gone: `window.dispatchEvent(new Event('offline'))`,
the event the app's online signal is built from, as journey 66 did. Firestore
itself stays connected, so a write the app would have queued goes out at once:
what this journey proves is which path the app takes offline and what it says,
not that a queue drains. Diagnostic-grade, and recorded as such.

1. **One row, shared offline.** *Parking garage*'s menu → *Share with…* → check
   *Chen home* → **Save**. **Pass:** nothing is refused, the row wears the
   chip, and the row's key and its copy are both there past the rules:
   offline, a single row's copy is issued behind its key, from the row as the
   cache holds it.
2. **Stopped offline.** Its menu → *Stop sharing*. **Pass:** the confirmation
   reads *You're offline: they'll keep seeing "Parking garage" until your
   device reconnects. Then it's taken out, and none of their goals will count
   it.* Confirm; the chip goes. Then edit *Electric bill*, which is shared,
   and deselect its *Chen home* chip: the form says *You're offline: the
   household keeps seeing this transaction until your device reconnects.*
   **Cancel** the form.
3. **Several rows, shared offline.** *Select* *Hardware store* and
   *Bookshop* → *Share with…*. **Pass:** the dialog says *You're offline: the
   households see these transactions once your device is back online.*
   **Share** → one notification, *Chen home will see 2 transactions once your
   device is back online*. Past the rules, both rows name
   `households/chen-home`, and **neither copy exists**: offline, a bulk share
   writes only the keys and marks the household for a full pass.
4. **Back online.** `window.dispatchEvent(new Event('online'))`. **Pass:**
   within a few seconds — the reconnect sweep waits for the browser to be
   idle — both copies exist, and the console holds no `[LedgerShareService]`
   warning. Stop sharing both (online, as journey 70 does), and the copies
   go.

Two shots: the offline stop-sharing confirmation, and the offline bulk
notification.

### 72. A household budget excludes a private row

**Emulators**, as Alex, on `/household/chen-home`, *Budgets and goals*. The
*Food* budget counts the `food` group, monthly, in dollars.

**Pass — only a shared row counts.** Its spent figure is Sam's *Supermarket*
alone, ¥8,640 at today's rate — the same figure *Shared transactions* shows
under that row as *≈ $…* — and it carries *At today's rate*, because the
figure holds a converted amount. Alex's *Farmers market* ($64.20, Groceries)
and Sam's *Convenience store* (¥1,480, Snacks & Convenience) are in the food
group and private, and are not in it:

```js
const card = [...document.querySelectorAll('app-household-plans .plan-card')]
  .find(c => c.querySelector('.plan-name')?.textContent.trim() === 'Food');
[card.querySelector('.plan-amount').textContent.trim(), !!card.querySelector('.rate-caption')];
const row = [...document.querySelectorAll('app-household-overview .overview-row')]
  .find(r => r.innerText.includes('Supermarket'));
row.innerText;  // holds the same figure after "≈"
```

**Pass — sharing is the only difference.** Share *Farmers market* into Chen
home from its menu, and come back: the figure is the first one plus $64.20,
give or take a cent of rounding. Stop sharing it: the first figure again.

**Pass — the same for Sam.** Swapped to Sam, whose base is yen, the card
reads the same dollars, with the same caption: a plan's figures are in its
own currency for every member.

One shot: the Food card beside Sam's row.

### 73. A goal with a linked copy and contributions

**Emulators**, as Alex, on `/household/chen-home`. *Holiday* reads $250.00
of $3,000.00, with Sam's $250.00 under *Contributions*, beside his chip.

1. **Count toward….** On Alex's *Electric bill* in *Shared transactions*,
   the flag *Count toward a goal: Electric bill* opens a menu of *Holiday*
   and *None* — the active goals, then *None* — with *None* checked; choose
   *Holiday*. **Pass:** *Now counts toward Holiday.*, the
   row reads *Counts toward Holiday*, and the goal reads $346.30. The copy
   holds `goalId: "g-holiday"`; Alex's own row does not change.
2. **Add a contribution.** *Add contribution* → *Add a contribution*,
   *Toward Holiday*, an amount in the goal's dollars and a date → $100 →
   **Add**. **Pass:** *Contribution added.*, $446.30, and the $100 listed
   beside Alex's chip.
3. **What Sam reads.** Swap to Sam. **Pass:** *Holiday* reads $446.30 with
   both contributions. Sam's flag is on Sam's rows only. Link *Supermarket* to
   *Holiday*: the goal adds ¥8,640 at today's rate and now carries *At
   today's rate*.
4. **Delete a contribution.** Sam's own $250.00 has a delete button, named
   *Delete the contribution of $250.00 on …*; Alex's has none, since neither
   its author nor the owner is reading. Delete it → *Delete this
   contribution?* → **Delete**. **Pass:** *Contribution deleted.*, the saved
   figure falls by $250.00, and with the keyboard, focus is on the goal's
   heading once the entry has gone.
5. **Unlink.** Set *Supermarket*'s flag back to *None*: *No longer counts
   toward a goal.*, and the caption goes with the converted amount.

One shot: the goal with its linked rows and contributions.

### 74. Remove and leave

**Emulators.** Two accounts signed in at once, on two origins, since a loss is
reported only by a page that saw the membership live. Sam stays on
`http://localhost:4300/household/chen-home`. A second tab at
`http://127.0.0.1:4300`, cleaned as in pre-flight step 8, gets Alex's record
and opens `/household/chen-home` there. Switch to each tab before reading
it, or flush it as [In a hidden pane](#in-a-hidden-pane) says.

1. **Alex removes Sam.** In Alex's tab, *Remove* on Sam's row → *Remove Sam
   Lee?* → **Remove**. **Pass:** while the removal runs, the purge line
   under *Members* reads *Taking the transactions Sam Lee shared out of the
   household…*; once it is done the line goes, and the one message is the
   notification *Sam Lee was removed from the household.* Sam's rows leave
   *Shared transactions* at once — the page shows only live members' copies
   — and the *Food* budget, which counted only his *Supermarket*, reads
   $0.00. *The transactions Sam Lee shared are out of the household.* is not
   shown: that notification follows only a failed purge's *Try again*, once
   a retried purge is through. Past the rules, Chen home's ledger holds no
   id beginning with `<sam-uid>_`, and Sam's member document answers 404.
2. **Sam's page saw it.** In Sam's tab. **Pass:** *You're no longer in that
   household. The owner removed you or dissolved it.*; the switcher and the
   view move to *Trip fund*, the address to `/household/trip-fund`, and the
   switcher lists Trip fund alone. Past the rules, Sam's index entry for
   `chen-home` answers 404 once his page has tidied the membership, and
   *Supermarket* no longer names `households/chen-home`; *Airport taxi* names
   `households/trip-fund` alone.
3. **Kai leaves Trip fund.** In the second tab, swap to Kai's record, and
   `/household`. *Leave household* → *Leave Trip fund?* → **Leave**, from the
   keyboard. **Pass:** *You left Trip fund.*; Kai's page shows the setup with
   no switcher, and focus is on the *Invites for you* heading
   (`household-invites-title`). Past the rules, Kai's member document and
   index entry answer 404, Trip fund's ledger holds no `<kai-uid>_` id, and
   *Hostel deposit* and *Rail pass* name no household. In Sam's tab, *Members*
   drops Kai and Kai's rows leave the list. Chen home's notice from step 2 is
   still up: nothing writes Sam's own Trip fund member document during Kai's
   leave, so nothing lifts it, and the notice names no household. What shows
   Trip fund was not lost is the view staying on Trip fund's member view: a
   loss of Trip fund, Sam's last live membership, would move the page to the
   setup. In the console,
   `ng.getComponent(document.querySelector('app-household')).householdService.lostHouseholds()`
   holds `chen-home` alone.

The emulator log shows `onHouseholdMemberDeleted` run once for each member
document deleted, with no error: the backstop sweeps whatever copies of the
member's generation the clients had not yet taken out.

Three shots: Alex's page after the purge, Sam's loss notice, and Kai's setup.

### 75. Dissolve

**Emulators**, as Sam, on `/household/trip-fund`, now Sam's alone.

1. **Something for the dissolve to take.** *New budget* → *New household
   budget*: `Transport`, the *Transportation* group, ¥50,000, monthly →
   **Create**. The budget is named `Transport`; the picker labels the group
   *Transportation*, and the budget stores it as `categoryIds: ["transport"]`.
   Then write, past the rules, a copy no client can reach: Kai's, in Trip
   fund's live generation, although Kai has left, dated 2020. The date keeps
   it outside every window the page reads — the period and the budget's
   month — and it names no goal, so no listener delivers it. A copy the page
   does list from someone who is not a member is judged by the owner's own
   page, which purges it within seconds, and the journey would then prove the
   client rather than the trigger. For the same reason, leave the period
   selector off any custom month or year that reaches back to 2020.

   ```bash
   node --input-type=module -e '
   const FS = process.argv[1], kai = process.argv[2], H = { Authorization: "Bearer owner" };
   const gen = (await (await fetch(`${FS}/households/trip-fund`, { headers: H })).json()).fields.createdAt;
   const now = { timestampValue: new Date().toISOString() }, s = v => ({ stringValue: v });
   const old = { timestampValue: "2020-01-01T00:00:00Z" };
   const fields = { memberUid: s(kai), sourceId: s("leftover"), gen, pv: { integerValue: "1" },
     type: s("expense"), amount: { integerValue: "5" }, currency: s("EUR"), date: old, description: s("Leftover"),
     categoryId: s("food_groceries"), bucket: s("food_groceries"), bucketGroup: s("food"), updatedAt: now,
     category: { mapValue: { fields: { name: s("categoryNames.groceries"), icon: s("shopping_cart"), color: s("#FF5722") } } } };
   const res = await fetch(`${FS}/households/trip-fund/ledger/${kai}_leftover`,
     { method: "PATCH", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <kai-uid>
   # 200
   ```

   The page does not list it.
2. **Dissolve.** Just before, past the rules, the leftover copy is still
   there:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer owner' \
     "$FS/households/trip-fund/ledger/<kai-uid>_leftover"
   # 200
   ```

   *Dissolve household* → *Dissolve Trip fund?* → **Continue**
   → *Final confirmation*. **Dissolve** stays disabled until `DELETE` is
   typed. **Pass:** *The household was dissolved.*, and the page shows the
   setup with no loss notice: Sam holds no membership now, and a notice for
   Chen home still up from journey 74 lifts once the dissolve is through,
   since Chen home's index entry went in that journey's tidy.
3. **Nothing left.** Wait for the emulator log to show `onHouseholdDissolved`
   finishing. **Pass:** past the rules, `households/trip-fund` answers 404,
   and its `ledger`, `budgets`, `goals`, `goals/g-summer-trip/contributions`
   and `members` each answer `{}` — the leftover copy included. It answered
   200 just before the dissolve; the dissolve deletes no copy but the
   owner's, the page never listed this one, and Kai's member document went
   in journey 74, so no `onHouseholdMemberDeleted` run now takes Kai's
   copies: the `onHouseholdDissolved` run in the log is what took it.
   `users/<sam-uid>/households` answers `{}`, and none of Sam's rows names a
   household.

Two shots: the typed confirmation, and the setup after it.

### 76. Erasure

**Emulators.** Kai is in no household after journey 74; this puts Kai in two,
sharing a row into each, then erases the account. Steps 1 to 3 run in the
pane. The erasure does not: its re-authentication opens a popup, and a pane
opens none ([Panes and viewports](#panes-and-viewports)), so from step 4
Kai's side is a full desktop browser window.

1. **Kai forms one.** In the second tab, as Kai, *Start a household*,
   `Kai flat` → *Your household is ready.* Share *Rail pass* into it from its
   menu. Note its id:

   ```js
   ng.getComponent(document.querySelector('app-household')).householdService.selectedHouseholdId();
   ```

2. **Alex invites Kai to Chen home.** In the first tab, swap Sam's record
   for Alex's, and `/household`. *Invite by email*,
   `kai.moreau@example.com`. **Pass:** the snackbar says the invite
   could not be emailed but is waiting in the app, and the pending list shows
   it: the mail cannot leave this venue.
3. **Kai joins.** In the second tab, the switcher → *Start or join another
   household*: *Invites for you* lists Alex's, *Invited by Alex Chen*.
   **Accept**.
   **Pass — the disclosure:** *Join Chen home?* names the sender's address and
   says that everyone in Chen home sees only the transactions Kai chooses to
   share, and of each only its type, amount and currency, date, description
   and category, never its note, receipts, tags or place. **Join** →
   *You joined Chen home.*, and the switcher lists both. Share *Lunch* into
   Chen home from its menu: the dialog now offers both households.
4. **Erase, in a full window.** Close the pane's second tab first: Kai's
   session there lives in the pane's own storage, which the erasure does not
   reach, and a page of Kai's left running could go on reading and writing
   as Kai after the account is gone. In a desktop browser window with popups
   allowed for `http://127.0.0.1:4300`, open that origin, clean it as in
   pre-flight step 8, and sign Kai in as
   [Signing in a seeded account](#signing-in-a-seeded-account) says. Then
   *Your Data* (`/data`) → *Delete Account*, through its dialogs: *Export a
   backup first?* → *Continue without backup*; *Delete this account?* →
   *Continue*; type `DELETE` → *Erase account*. The Auth emulator answers the
   re-authentication with its own account chooser, in a popup window: choose
   Kai's Google identity. A popup the browser blocks, or one closed without a
   choice, ends in *Identity could not be verified. Nothing was deleted.* —
   nothing is lost; allow the popup and erase again. Driven in a pane, the
   step cannot finish, and ends in no message at all: the chooser takes the
   app's own tab, and going back reloads `/data` with Kai signed in and
   nothing deleted. The run records that and moves the step to a window.
5. **Nothing of Kai.** **Pass:** in the window, the app returns to the
   sign-in page. Past the
   rules: `users/<kai-uid>` answers 404 and its `households` `{}`; the Kai flat
   household answers 404, with `ledger` and `members` `{}`;
   `households/chen-home/members/<kai-uid>` answers 404, and Chen home's
   ledger holds no `<kai-uid>_` id. The Auth emulator no longer lists Kai:

   ```bash
   curl -s -H 'Authorization: Bearer owner' \
     'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-home-account/accounts:batchGet?maxResults=50' |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).users??[]).map(u=>u.email)))'
   ```

   In Alex's tab, *Members* drops Kai and *Lunch* leaves *Shared
   transactions*.

Two shots: Kai's switcher over both households before the erasure, and Alex's
Chen home after it.

### 77. Widths, themes and axe

**Emulators**, freshly seeded — journeys 74 to 76 took the memberships
these surfaces need — as Sam. Either the [teardown](#teardown), then the
[pre-flight](#pre-flight) again, or, with the emulators left running, a
reseed in place:

1. **Sign every page out.** On both origins, `http://localhost:4300` and
   `http://127.0.0.1:4300`, run pre-flight step 8's clean and reload, and
   close journey 76's window. A page still signed in would meet its
   memberships vanishing under it and tidy them — deleting index entries,
   un-naming rows — with writes that can land on the fresh seed, and the
   origin's `localStorage` would keep the household choices and the ledger
   journal of a seed that is gone.
2. **Clear Firestore.** Auth is kept, and the seed signs each account in
   again by its Google identity, so Alex and Sam keep their uids, and Kai,
   if journey 76 erased him, comes back under a new one:

   ```bash
   curl -s -X DELETE 'http://127.0.0.1:8080/emulator/v1/projects/demo-home-account/databases/(default)/documents'
   ```

3. **Wait for the triggers.** The clear deletes every document, and the
   functions emulator runs the household triggers for it as for any other
   delete: one `onHouseholdMemberDeleted` for each member document and one
   `onHouseholdDissolved` for each household left. Wait until the log shows
   each finished, with no error, before seeding. A sweep is held to the
   generation of the document that set it off, and the seed stamps new
   ones, so a late run takes nothing of the new seed — but its lines would
   land among the seed's, and an error in one would read as the journey's.
4. **Seed**, as pre-flight step 7: the sessions file is written afresh,
   Kai's new record in it, and Sam signs in from it on the clean origin.

Three surfaces:

- **the switcher**, on `/household`, closed and with its panel open;
- **the bulk bar**, on `/transactions` in select mode with Sam's *Convenience
  store* and *Train tickets* chosen, and again while a share of them into
  *Trip fund* runs: *Share with…* offers both of Sam's households with
  neither checked, so check *Trip fund* and press **Share**. Its one new
  copy is *Convenience store*'s, `<sam-uid>_tx-hh-4`; *Train tickets* is in
  Trip fund already, and its copy is written again as the row stands;
- **the plans dialogs**, from Chen home's plans: *New budget*, *New goal* and
  *Add contribution*, each **cancelled**.

Against the local emulators a two-row share is over in the same burst of
work that closes the dialog, with no moment in which to measure or audit the
running bar. Hold it: before **Share**, wrap the list's sharing service so
the run's writes and its notification land as usual while its result waits
on a promise the run releases by hand — no timer:

```js
const sharing = ng.getComponent(document.querySelector('app-transaction-list')).rowSharing;
const applyToRows = sharing.applyToRows;
let release;
const held = new Promise(resolve => { release = resolve; });
sharing.applyToRows = async (...args) => {
  const outcome = await applyToRows.apply(sharing, args);
  await held;
  return outcome;
};
window.__releaseShare = () => { release(); delete sharing.applyToRows; };
```

The bar then stays running — its progress bar shown, *Share with…* and
*Stop sharing* held — until `window.__releaseShare()`, which ends the run
and gives the service back its own method. `rowSharing` is private, which
the running page does not enforce, as with journey 14's seam. Measure and
audit the running bar, then release. The hold uses no timer, and resizing or
changing the theme leaves it in place — only a reload drops it. So take
every width and theme reading of the chosen bar before **Share**, and every
reading of the running bar under that one hold, before
`window.__releaseShare()`. A finished run removes both rows from the
selection, and the release removes the wrapper. A later share of the same
rows writes `<sam-uid>_tx-hh-4` again but makes no new copy.

Each at **320×568**, **375×812** and **1024px or wider** — record the wide
one's height too, since a dialog's findings depend on the height as well as
the width — in light and then in dark. Switch the theme through the service,
as [Switching the theme](#switching-the-theme) says: a swap of the root's
classes, which this journey first used, leaves the category chips on the rows
behind the bar and the glyphs in the budget dialog's category select on the
theme the page booted in. Once the service names a theme, the pane's emulated
`prefers-color-scheme` decides nothing, so it need not match. Put the noted
preference back at the end. Finish the page's animations before any reading:
`document.getAnimations().forEach(a => a.finish())`. In a hidden pane an
open dialog needs its own flush, and its open class before any measure, as
[In a hidden pane](#in-a-hidden-pane) says.

**Pass — nothing overflows.** Nothing scrolls sideways
(`const m = document.querySelector('.main-container'); m.scrollWidth <= m.clientWidth`),
no label is cut, the switcher's longest option wraps or fits inside its
panel, the bulk bar's buttons wrap inside the bar, and each dialog's actions
are reachable without scrolling the page behind it.

**Pass — axe finds nothing.** Load the checkout's own axe-core through the
dev server, once per page load:

```js
await new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = '/@fs/<absolute checkout path>/node_modules/axe-core/axe.min.js';
  s.onload = resolve; s.onerror = reject;
  document.head.append(s);
});
```

Then run it over each surface alone — the switcher's field and its open panel
(`.mat-mdc-select-panel`), the bar (`.select-bar`), a dialog's
`mat-dialog-container` — never the whole page while a dialog is open, since
the overlay hides the page behind it from assistive technology and axe
reports that:

```js
const audit = el => axe.run(el, {
  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
  // The whole-page rules core/services/testing/axe.ts disables for a fragment (DISABLED_RULES).
  rules: {
    ...Object.fromEntries(['html-has-lang', 'document-title', 'landmark-one-main', 'landmark-unique',
      'landmark-banner-is-top-level', 'page-has-heading-one', 'bypass', 'region'].map(id => [id, { enabled: false }])),
    // button-name without explicit-label, as axeOptions() runs it: a hidden, empty <label for> names no switch.
    'button-name': { enabled: true, checks: { 'explicit-label': { enabled: false } } },
  },
  resultTypes: ['violations'],
}).then(r => r.violations.map(v => `${v.id} ${v.nodes.length}`));
await audit(document.querySelector('.select-bar'));  // []
```

Three shots: the switcher at 320px in light, the bulk bar at 320px in dark,
the budget dialog at 375px in dark.

### 78. Two households live

**Production, once, after the merge** — when both deploy jobs have finished,
the deploy's *wait for composite indexes* step is green (or the console's
Firestore → Indexes lists every entry *Enabled*), and the callable's invoker
binding reads back public
([household.md](household.md#operator-runbook)). The main checkout on
`main`, `npm start`, and checks 1 to 3 before anything: check 2 expects
`["home-accounter"]`. Three writes of *What a run may touch* are this
journey's, and the invite is made only if the user names a recipient address
at that moment.

Before anything else: note this month's row count on `/transactions` and the
dashboard's totals, confirm `/household` shows the setup with no switcher, and
list the device's household keys, which should be none:

```js
Object.keys(localStorage).filter(k => k.startsWith('household.') || k.startsWith('ledger.'));  // []
```

1. **Create `E2E one`, then `E2E two`** — the second from the switcher's
   *Start or join another household*. **Pass:** each lands on its member
   view; the switcher lists both, *Owner* beside each. Note both ids, from
   the address after a switch or from
   `ng.getComponent(document.querySelector('app-household')).householdService.memberships()`.
2. **Switch** to `E2E one`. **Pass:** the address is `/household/<id>` and
   focus is on *Income and spending*, as in journey 68.
3. **Share one row.** On `/transactions`, the newest row this month → its
   menu → *Share with…* → check `E2E one` → **Save**. Note its id. **Pass:**
   the row wears *Shared · E2E one*; on `/household/<id>` it is listed under
   *Shared transactions* with the account's chip, and the copy reads back
   from the server with exactly the copy's fields:

   ```js
   const household = ng.getComponent(document.querySelector('app-household')).householdService;
   const uid = household.auth.userId();
   const copy = await household.firestore.getDocumentFromServer(`households/<id>/ledger/${uid}_<row-id>`);
   Object.keys(copy ?? {}).filter(key => key !== 'id').sort();
   // amount bucket bucketGroup category categoryId currency date description gen memberUid pv sourceId type updatedAt
   ```

   `householdService`, `firestore` and `auth` are private — TypeScript's word,
   which the running page does not enforce, as journey 14 says.
4. **Invite — only to an address the user names now**, from `E2E one`, and
   ask that person not to accept. **Pass:** the invite stands pending as
   *Emailed*, and the mail arrives in that inbox. Any answer with a reason —
   *No account uses that email address* included — proves the callable is
   deployed, public and in `asia-east1`: the client calls that region and no
   other, and a function missing there, private or deployed elsewhere answers
   with no reason at all, which the page shows as the generic *Something went
   wrong* ([household.md](household.md#operator-runbook)).
5. **Stop sharing it.** The row's menu → *Stop sharing* → confirm. **Pass:**
   the chip is gone, the row has left `E2E one`'s list, and the step 3 read
   now answers `null`.
6. **Dissolve both**, each with its typed confirmation. **Pass:** after the
   second, the setup with no switcher, and the pending invite gone.
7. **Reload.** **Pass:** the setup again, and neither index entry is left:

   ```js
   const household = ng.getComponent(document.querySelector('app-household')).householdService;
   const uid = household.auth.userId();
   await Promise.all(['<id-1>', '<id-2>'].map(id =>
     household.firestore.getDocumentFromServer(`users/${uid}/households/${id}`)));  // [null, null]
   ```

8. **The device keys.** List them as before step 1, remove any left —
   `household.selected.<uid>` can still name the last household shown, and
   the ledger journal can stay behind empty — and list them again: `[]`.
9. **Nothing else moved.** This month's row count on `/transactions` and the
   dashboard's totals read what they read before step 1.

Anything the run left behind is removed through the page, and its absence
read back.

Three shots: the switcher over both households, the shared row in
`E2E one`, and the setup after the reload.

### 79. Review: a refund's type flag and the category that follows the toggle

**Emulators**, as Alex: [pre-flight](#pre-flight) done, signed in as
[Signing in a seeded account](#signing-in-a-seeded-account) says, the
welcome skipped, on `/import/file` at a desktop width. No device reads a
receipt in a browser, so the rows a device would hand over are built from
the page through the camera's own converter and duplicate check, and reach
the review card by the camera's hand-off — the substitute journey 8 uses
when the provider is down. There are three, one per verdict of
[ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md):
a refund the regex lane read off a total printed as a negative (income,
nothing categorized, its type graded 0.5), a purchase the model named a
category for over a total printed both ways (expense, Groceries, graded
0.3), and a plain purchase nothing spoke against (expense, Groceries, no
type grade).

1. **Hand the rows over.** Wait until the wizard holds its catalogue —
   `ng.getComponent(document.querySelector('app-import-wizard')).categories().length`
   above 0 — since the converter grades each category against it. Then, in
   one console evaluation:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const today = new Date();
   const row = (description, amount, extra) => ({
     date: today, description, amount, currency: 'USD', confidence: 0.9, source: 'native', ...extra,
   });
   const rows = w.importService.convertStrategyResultToCategories({
     source: 'native', confidence: 0.9, processingTimeMs: 0,
     transactions: [
       row('e2e-79 refund', 14.03, { type: 'income', categoryAttempted: false,
         fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
       row('e2e-79 doubted purchase', 6.4, { type: 'expense', suggestedCategoryId: 'food_groceries',
         fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 } }),
       row('e2e-79 plain purchase', 5.4, { type: 'expense', suggestedCategoryId: 'food_groceries',
         fieldConfidence: { amount: 0.8, date: 0.8 } }),
     ],
   });
   const duplicates = await w.duplicateService.checkDuplicates(rows);
   history.replaceState({
     importResult: {
       source: 'image', fileType: 'receipt_image', fileName: '3 images', fileSize: 3, confidence: 0.9,
       warnings: [], duplicates, transactions: w.duplicateService.markDuplicates(rows, duplicates),
     },
     fromCamera: true, door: 'camera', multiImage: true,
   }, '');
   'handed';
   ```

   Then reload the page. **Pass:** the wizard opens on Review with the three
   cards in that order, each selected. `importService` and
   `duplicateService` are private — TypeScript's word, which the running page
   does not enforce, as journey 14 says. The rows are dated today, so none
   asks about its date, and their descriptions are things the account calls
   nothing, so the duplicate check, which reads the account's real history,
   matches none of them.

   The wizard reads that state once, while it is built, and writes nothing
   of the card back into it: whatever is done on the card is gone with the
   next reload, the one the dev server makes after a rebuild included, so
   leave the checkout alone while the journey runs. A reload that lands on
   the dropzone rather than the review has lost the hand-off; write it
   again.
2. **The flags.**

   ```js
   [...document.querySelectorAll('.transaction-card .type-toggle')].map(toggle => ({
     flag: toggle.querySelector('.verify-flag')?.getAttribute('aria-hidden') ?? null,
     name: toggle.getAttribute('aria-label'),
   }));
   ```

   **Pass:** the refund's toggle and the doubted purchase's each carry the
   amber flag in place of the trend icon, decorative — `aria-hidden`
   `'true'`, because the button's own name carries the sentence, the
   pattern of ADR 0146 — and each toggle is named by the sentence first and
   the type it shows after it: *Double-check income or expense — the scan
   could not tell a purchase from a refund for certain. Income* for the
   refund, the same ending *Expense* for the purchase. The plain purchase
   has no flag, and its toggle is named *Expense* alone. A hover on a flag
   shows the same sentence, with no percentage: the grade is the reader's
   policy, not a measurement. The refund's chip reads *Other Income* with
   the red dot, the income side's catch-all for a row nothing categorized;
   both purchases read *Groceries*. Shot: `79-type-flags.png`.
3. **The picker's side.**

   ```js
   const offers = (card, type) => ng.getComponent(card.querySelector('app-category-suggestion'))
     .sortedCategories().some(category => category.type === type);
   [...document.querySelectorAll('.transaction-card')].map(card => [offers(card, 'income'), offers(card, 'expense')]);
   // [[true, false], [false, true], [false, true]]
   ```

   **Pass:** each card's menu offers its own row's side alone, the income
   side to the refund and the expense side to each purchase. A category
   that fits both sides would be offered to every row; the seed holds none.
4. **The flip.** Click the doubted purchase's toggle. Then read the live
   region as a separate console evaluation — the announcer writes on a
   timer of its own, as journey 48 says:

   ```js
   document.querySelector('.cdk-live-announcer-element').textContent;
   ```

   **Pass:** the toggle reads *Income*, named *Income* alone, its flag gone
   and the trend icon back. The chip reads *Other Income* with the red dot:
   Groceries cannot ride onto an income row, so the category moved to the
   new side's catch-all, graded no higher than an answer that resolved to
   nothing. The live element reads *Category for e2e-79 doubted purchase
   changed to Other Income*. Step 3's read now gives `[true, false]` for
   that card, and the other two cards are as they were. Shot:
   `79-category-followed.png`.

   A type change sends the row back through the duplicate check, and the
   confirm step's Import stays disabled while a re-check runs.
5. **At 375px.** Set the pane's width to 375px, read, and clear the width
   again, clicking nothing under it: pointer input can stall under viewport
   emulation ([Panes and viewports](#panes-and-viewports)), and a reload to
   free it starts the review over from the rows as handed, the flip
   undone.

   ```js
   const card = document.querySelector('.transaction-card');
   card.scrollIntoView({ block: 'center' });
   ({
     fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
     card: Math.round(card.getBoundingClientRect().width),
     content: Math.round(card.querySelector('.card-main').getBoundingClientRect().width),
   });
   ```

   **Pass:** `fits` is `true`, the card about **273px** wide and its content
   column about **189px**, the first run's figures. A pixel or two either
   way is rounding; a **141px** column is the failure. Below 600px the
   wizard pads each step's content 5px a side where Material pads it 24px,
   and a margin of −5px takes those 5px back out of its own 16px gutter, so
   the content keeps the width the first run measured with no padding at
   all (`import-wizard.component.scss`) — a viewport query no Karma window
   can apply ([ui-overflow.md](ui-overflow.md)). Shot: `79-review-375.png`.

   Still at 375px, the dropzone's focus ring, which those 5px make room
   for: the step's content container clips at its own box
   (`overflow: hidden`), and the ring is drawn outside the dropzone. The
   zone is no control of its own: Browse is its one tab stop, and while
   Browse has keyboard focus the zone draws the ring and Browse's own is
   cleared (journey 111). The dropzone is the Upload step's, and a camera
   hand-off leaves the stepper free to move in any order. Move there and
   focus its header from the console:

   ```js
   const wizard = ng.getComponent(document.querySelector('app-import-wizard'));
   wizard.stepper.selectedIndex = 0;
   ng.applyChanges(wizard);
   document.querySelector('.mat-step-header').focus();
   'upload';
   ```

   The flush lets a hidden pane render the Upload step before its header
   takes focus; the second run flushed here, and a visible pane does not
   need it. Then press **Tab** once — a real key, so the browser takes the focus that
   follows as keyboard focus — and read:

   ```js
   const zone = document.querySelector('.dropzone');
   const browse = zone.querySelector('.browse-btn');
   const clip = zone.closest('.mat-horizontal-content-container').getBoundingClientRect();
   const box = zone.getBoundingClientRect();
   const style = getComputedStyle(zone);
   ({
     focused: document.activeElement === browse && browse.matches(':focus-visible'),
     ring: parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset),
     own: getComputedStyle(browse).outlineStyle,
     indicator: getComputedStyle(browse.querySelector(':scope > .mat-focus-indicator'), '::before').display,
     room: [box.top - clip.top, clip.right - box.right, clip.bottom - box.bottom, box.left - clip.left]
       .map(Math.round),
   });
   ```

   **Pass — the ring shows on all four sides.** `focused` is `true`, Browse
   holding keyboard focus; `ring` is 4, the zone's 2px outline and its 2px
   offset (5 with high contrast on, switched as
   [Switching the theme](#switching-the-theme) says); `own` and `indicator`
   both `'none'`, so one ring shows: Browse's own outline is cleared, and so
   is the focus indicator every other Material button draws inside itself
   since
   [ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md);
   and every `room` figure — top, right, bottom, left — is
   at least `ring`, the right and left **5**. The first run of journeys 111
   to 116 read `[8, 5, 149, 5]` with high contrast off and on. Tab used to
   land on the zone itself, then a `role="button"` with a tab stop, and the
   ring was its own. A side with less room than the ring is cut off at the
   clip: with no inline padding, as the rule first had it, the right and
   left read 0. A zoom on the dropzone shows the ring whole. Then back to
   the review, `…stepper.selectedIndex = 2`, before the width is cleared,
   so step 6 starts from the cards.
6. **Import.** At the pane's own width again: **Continue** → the confirm
   step → **Import 3 Transactions**. Then read the three back past the rules
   ([Reading past the rules](#reading-past-the-rules)):

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions?pageSize=300" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).documents??[]).map(d=>d.fields).filter(f=>f.description?.stringValue?.startsWith("e2e-79")).map(f=>[f.description.stringValue,f.type.stringValue,f.categoryId.stringValue,"fieldConfidence" in f].join(" ")).sort().join("\n")))'
   # e2e-79 doubted purchase income other_income false
   # e2e-79 plain purchase expense food_groceries false
   # e2e-79 refund income other_income false
   ```

   **Pass:** the refund and the flipped purchase are income on
   `other_income`, the plain purchase an expense on `food_groceries`, and
   none of the three carries `fieldConfidence`: the grades are the review's,
   and never written.
7. **The form, diagnostic-grade like journey 41.** On `/transactions`,
   where the import lands, the add button (named *Add Transaction*) opens a
   menu, and its **Add Transaction** item opens the form. Its receipt
   strip is not rendered: it stands only while the account has an engine to
   scan with (`isAiAvailable`), and this venue has neither a provider key
   nor a device; journey 104 scans through the strip with
   [a provider that answers from the page](#a-provider-that-answers-from-the-page).
   So the scan goes through the form's own handler, with the strategy
   service answering from the page — state only, which journey 41 accepts
   for a flag whose attributes do not care how it was raised. Once the
   dialog carries `mdc-dialog--open` ([In a hidden pane](#in-a-hidden-pane)),
   record the toggle group's box and scan, in one console evaluation:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const group = document.querySelector('app-transaction-form .type-toggle');
   sessionStorage.setItem('e2e.79.box', JSON.stringify(['left', 'width'].map(k => group.getBoundingClientRect()[k])));
   const answers = [
     { description: 'e2e-79 form refund', type: 'income', suggestedCategoryId: 'food_groceries',
       fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } },
     { description: 'e2e-79 form purchase', type: 'expense', suggestedCategoryId: 'food_groceries',
       fieldConfidence: { amount: 0.8, date: 0.9 } },
   ];
   f.strategyService.canProcessNow = () => true;
   f.strategyService.processReceipt = async () => ({
     source: 'native', confidence: 0.9, processingTimeMs: 0,
     transactions: [{ date: new Date(), amount: 14.03, currency: 'USD', confidence: 0.9, source: 'native',
       ...answers.shift() }],
   });
   const canvas = document.createElement('canvas');
   canvas.width = canvas.height = 16;
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   await f.onReceiptSelected({ target: { files: [new File([png], 'e2e-79-refund.png', { type: 'image/png' })], value: '' } });
   'scanned';
   ```

   `strategyService` is private, as above, and the app's root one: the two
   overrides stand for the whole page until it reloads. Flush the dialog if
   the pane is hidden ([In a hidden pane](#in-a-hidden-pane)), then read:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const flag = document.querySelector('.type-toggle-container .verify-flag');
   const group = document.querySelector('app-transaction-form .type-toggle');
   ({
     type: f.form.get('type').value,
     category: f.form.get('categoryId').value,
     flag: flag && [flag.getAttribute('role'), flag.getAttribute('aria-hidden'), flag.getAttribute('aria-label')],
     inSegment: !!flag?.closest('mat-button-toggle.mat-button-toggle-checked'),
     name: document.querySelector('.type-toggle-container .mat-button-toggle-checked button').getAttribute('aria-label'),
     before: JSON.parse(sessionStorage.getItem('e2e.79.box')),
     box: ['left', 'width'].map(k => group.getBoundingClientRect()[k]),
   });
   ```

   **Pass — a refund fills the form as income, its flag in the checked
   segment.** `type` is `'income'`, and **Income** is the checked segment.
   The category is blank: the reading named a Groceries id the income side
   cannot hold, and the required field asks rather than anything being
   filled in for it. The flag reads `['img', 'true', null]`: decorative,
   with no name of its own, the role being the `mat-icon` host's own
   attribute. `inSegment` is `true`: the flag has taken the checked
   segment's trend icon. The segment's button is named by step 2's sentence
   followed by *Income*: *Double-check income or expense — the scan could
   not tell a purchase from a refund for certain. Income*. And `box` is
   `before` within 0.5px, left and width: the group neither moves nor grows
   when the flag appears. The first run read the two boxes equal, and
   `[348, 320]` with the flag and without it once the dialog stood at full
   scale. Read at the dialog's opening `scale(0.8)` they are equal too, but
   256px wide, so check the class first. Shot: `79-form-flag.png`.

   Discard the photo through the form, `f.removePendingReceipt(0)` with `f`
   bound as above — the strip's remove button calls the same, and it is not
   rendered. **Pass — the flag goes with the photo, and the type stays.**
   No flag, `type` still `'income'`, and the box as before: only the user's
   own change makes a scanned type theirs.

   Then a purchase into the emptied strip, which the override answers from
   the queue it still holds:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const canvas = document.createElement('canvas');
   canvas.width = canvas.height = 16;
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   await f.onReceiptSelected({ target: { files: [new File([png], 'e2e-79-purchase.png', { type: 'image/png' })], value: '' } });
   'scanned';
   ```

   Read it as before. **Pass — the purchase takes the refund's income
   back.** `type` is `'expense'`, the category `food_groceries`, and no
   flag: a purchase reading moves only a type a scan filed and the user has
   left alone.

   **Cancel** the form — nothing is saved — then reload the page to drop the
   overrides.

Four shots: the two flags, the category after the flip, the review at 375px,
and the form's flag.

### 80. Another tab changes the account

**Emulators**, as Alex and then Sam, in two tabs of one origin: a swap, a
sign-out and a sign-in made in one tab, the other reloading each time onto
the account it now holds, with nothing reported on the way out
([auth.md](auth.md#an-account-change-this-page-did-not-start)).
[Pre-flight](#pre-flight) done.

- **Tab 1:** `http://localhost:4300`. Sign Alex in, as
  [Signing in a seeded account](#signing-in-a-seeded-account) says,
  **Skip** the welcome, and open `/transactions` for this month.
- **Tab 2:** `http://localhost:4300/transactions` in a second tab. The same
  origin, so Alex there too, with no welcome: it was skipped.
- Both list Alex's *Electric bill* and *Hardware store*.
- Switch to each tab before reading it.

**The probe**, run in **both** tabs before every step, one console
evaluation each:

```js
window.__j80 = 'armed';
sessionStorage.setItem('j80.t0', String(performance.timeOrigin));
sessionStorage.setItem('j80.errors', '[]');
if (!console.error.j80) {
  const error = console.error;
  console.error = Object.assign((...args) => {
    if (args[0] === '[GlobalErrorHandler]') {
      const at = JSON.parse(sessionStorage.getItem('j80.errors') ?? '[]');
      sessionStorage.setItem('j80.errors', JSON.stringify([...at, Date.now()]));
    }
    error.apply(console, args);
  }, { j80: true });
}
'armed';
```

The marker on `window` dies with the document, so it tells a page that
reloaded from one that did not. The two `sessionStorage` values survive a
reload of the same tab. The wrapper goes on once per document — a page
armed again without reloading keeps the one it has — and stamps the time of
every report the app's error handler logs (`handleError`'s
`console.error('[GlobalErrorHandler]', unwrapped)` in
`global-error-handler.ts`).

**The read**, in each tab after each step, again until it stops changing:

```js
({
  marker: window.__j80,
  fresh: performance.timeOrigin > Number(sessionStorage.getItem('j80.t0')),
  departing: JSON.parse(sessionStorage.getItem('j80.errors') ?? '[]')
    .map(at => Math.round(performance.timeOrigin - at)),
  path: location.pathname,
});
```

- `fresh` tells a new document from the one that was armed:
  `performance.timeOrigin` is the moment a document began, and a reload
  begins a new one. The navigation type cannot tell them apart after step
  1, when both tabs read `'reload'` whatever happens next.
- `departing` lists, for each report the armed page logged, how many
  milliseconds before the current document began it came. On a page that
  reloaded, those are what the page it left said on its way out; on a page
  that did not, any entry is an error of its own and reads negative. A page
  that reloaded by itself passes with it empty, as *Judging a step* below
  says.
- The new document's own reports are not in it — the wrapper went with the
  old one — so read them from the console by the difference: note each
  tab's count of `[GlobalErrorHandler]` and `[Auth] Profile` entries before
  arming, and again a few seconds after the step.

1. **Sam, written from tab 2.** Arm both tabs. In tab 2, write Sam's record
   into local storage — the swap in
   [Signing in a seeded account](#signing-in-a-seeded-account) — and reload
   tab 2 straight after, as a separate console evaluation. Switch to tab 1
   and read, then tab 2.
   - **Pass, tab 1:** `{ marker: undefined, fresh: true, departing: [],
     path: '/transactions' }` — it reloaded by itself, where it stood, and
     the page it left reported nothing.
   - **Pass, tab 2:** `fresh: true` on `/transactions`, by the run's
     reload. Its `departing` is recorded, not judged: between the write and
     the reload it ran as Alex over a store naming Sam, a state the protocol
     makes and no tab does, since a tab that changes its own account does
     it through its own SDK.
   - **Pass, both lists:** *Supermarket*, *Airport taxi*, *Train tickets*
     and *Convenience store*, and none of *Electric bill*, *Hardware store*
     or *Bookshop* (the `USERS` rows in `seed-household.mjs`).
   - **Pass, the console:** tab 1's counts where they stood. Tab 2's
     `[GlobalErrorHandler]` count is up by no more than its `departing`
     entries — the page the run reloaded reported nothing of its own — and
     the rest of its difference is recorded with them.
   - **Skip Sam's welcome in each tab that shows one.** Each page opens its
     own, and tab 2's would cover the user menu step 2 needs. Then the
     user menu names *Sam Lee* in both.
   - Shot: `80-reloaded-as-sam.png`, tab 1.
2. **A sign-out from tab 2.** Arm both. In tab 2, the header's user menu →
   **Sign Out** (`logout()` in `header.component.ts`).
   - **Pass, tab 2:** `{ marker: 'armed', fresh: false, path: '/login' }` —
     its own sign-out took it to the sign-in page and reloaded nothing. Its
     `departing` is recorded as a diagnostic: its own sign-out is not the
     change under test.
   - **Pass, tab 1:** `{ marker: undefined, fresh: true, departing: [],
     path: '/login' }`, the sign-in screen showing, and its console count
     where it stood: it heard the other tab's sign-out, reloaded, and
     `authGuard` placed it on `/login`.
   - Shot: `80-signed-out.png`, tab 1.
3. **Alex, written from tab 2, on `/login`.** Arm both. In tab 2, write
   Alex's record into local storage, and reload tab 2 straight after.
   - **Pass, tab 1:** `{ marker: undefined, fresh: true, departing: [],
     path: '/dashboard' }` — the signed-out page heard the sign-in,
     reloaded, and `publicGuard` sent it to `/`, which redirects to the
     dashboard (`publicGuard`'s `router.navigate(['/'])` in `auth.guard.ts`,
     and `{ path: '', redirectTo: 'dashboard', pathMatch: 'full' }` in
     `app.routes.ts`). The user menu names
     *Alex Chen*, no welcome opens — Alex skipped it in the setup — and the
     console count is where it stood.
   - **Pass, tab 2:** on `/dashboard` as Alex too, by the run's reload.
   - Shot: `80-dashboard-as-alex.png`, tab 1.

**Judging a step.** A step passes only with `departing` empty on every page
that reloaded by itself and that page's console count unchanged. A report
on the way out fails the step: record what it was and how far ahead of the
reload it came, and read [ADR 0163](ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)'s
Known gaps, where suppressing reports once a reload has been asked for is
held back for a refusal that ever arrives after the request.
`[RowSharing]` warnings and `@firebase/firestore` lines are recorded as
diagnostics, not judged.

**What the first run found.** It drove these steps with the web's session
still in IndexedDB. The swap passed, but on the sign-out tab 1's departing
page logged three `[GlobalErrorHandler]` `'list'` refusals — goals,
categories and saved searches — which raise the *Error* snackbar, about
550ms *before* its reload began. Firestore's multi-tab cache tells every
tab of the origin that its queries were refused through local-storage
events, as it happens, while the Auth SDK reads IndexedDB on an 800ms poll,
and less often in a background tab, so the refusals outran the news that
the page was leaving the account. With the session in local storage the
same sign-out logged none, twice, and the swap none
([auth.md](auth.md#where-the-web-keeps-the-session)).

**What it cannot show.** The page's own Google sign-in: a pane opens no
popup ([Panes and viewports](#panes-and-viewports)), and no tier completes
one. The unit spec runs the popup call inside the own-change marker, where
it rejects against the Auth double before any window opens, and fails if
the call ever leaves the marker; the smoke stands an anonymous sign-in under
the same marker in for the popup's. The page's own sign-out runs through
the real service in both, and its deletion in the unit spec. A phone's
browser, which reads local storage once a second rather than listening for
the event, and a tab still on the previous build: both are in ADR 0163's
Known gaps.

Three shots: Sam's rows in the reloaded tab, the sign-in screen it reloaded
onto, and Alex's dashboard after the sign-in from the other tab.

### 81. Colours follow the theme

**Emulators**, as Alex: [pre-flight](#pre-flight) done, signed in as
[Signing in a seeded account](#signing-in-a-seeded-account) says and the
welcome skipped, at a desktop width of 1024px or more. The surfaces whose
colours moved onto theme tokens
([ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md)),
each read in light and then in dark, switched as
[Switching the theme](#switching-the-theme) says, with the helpers of
[Reading a painted colour](#reading-a-painted-colour) pasted at the top of
every evaluation that measures. In a hidden pane, flush the page after each
switch ([In a hidden pane](#in-a-hidden-pane)). The bars are that section's:
4.5:1 for text, 3:1 for large text, a glyph and a bar's indicator.

1. **The dashboard.** `/dashboard`, Budget Progress, and the page's lowest
   texts:

   ```js
   const card = document.querySelector('app-budget-progress');
   const bar = item => item.querySelector('.mdc-linear-progress__bar-inner');
   const track = item => item.querySelector('.mdc-linear-progress__buffer-bar');
   const fill = item => getComputedStyle(bar(item)).borderTopColor;
   ({
     percentages: [...card.querySelectorAll('.budget-percentage')].map(el => ratio(el)),
     muted: [...card.querySelectorAll('.budget-period, .budget-amounts')].map(el => ratio(el)),
     bars: [...card.querySelectorAll('.budget-item')]
       .map(item => [ratio(track(item), fill(item)), ratio(bar(item), fill(item))]),
     sameColour: [...card.querySelectorAll('.budget-item')].every(item =>
       fill(item) === getComputedStyle(item.querySelector('.budget-percentage')).color),
     page: lowest(document.querySelector('app-dashboard')),
   });
   ```

   **Pass:** every percentage and muted line at least 4.5:1, every bar's
   indicator at least 3:1 on both figures of its pair (its track, then the
   row around it), and `sameColour` `true` — each indicator in its own
   percentage's colour, `--color-success-text`, `--color-warning-text`
   or `--color-error-text` by severity, since Material paints the indicator
   from `--mat-progress-bar-active-indicator-color` alone and a `[color]`
   binding paints nothing under M3. The page's three lowest texts each clear
   their bar. Both themes. Shots: `81-dashboard-light.png`,
   `81-dashboard-dark.png`.
2. **The budgets page.** `/budgets`:

   ```js
   const badge = document.querySelector('.tab-badge');
   const apart = (a, b) => {
     const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
     return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
   };
   ({
     badge: ratio(badge),
     pill: apart(painted(badge), painted(badge.parentElement)),
     cards: [...document.querySelectorAll('app-budget-progress-card')].map(c => {
       const inner = c.querySelector('.mdc-linear-progress__bar-inner');
       const fill = getComputedStyle(inner).borderTopColor;
       return [c.querySelector('.budget-name').textContent.trim(), lowest(c)[0].ratio,
         ratio(c.querySelector('.mdc-linear-progress__buffer-bar'), fill), ratio(inner, fill)];
     }),
     icons: [...document.querySelectorAll('app-budget-progress-card .menu-btn mat-icon, app-budget-progress-card .alert mat-icon')]
       .map(icon => {
         const s = getComputedStyle(icon), r = icon.getBoundingClientRect();
         return [parseFloat(s.fontSize), parseFloat(s.lineHeight), r.width, r.height].map(Math.round);
       }),
   });
   ```

   **Pass:** the **Budgets** tab's count at least 4.5:1, on a pill that reads
   apart from the tab under it — the first run read 1.26:1 in light, and at
   1.03 it vanishes; each card's lowest text at or above its bar, and its
   indicator at least 3:1 on its track and on the card, the last two
   figures; and each icon's four figures equal — font size, line height,
   width and height — so its glyph fills its box and sits in its middle
   rather than below it. Then open one card's menu (*More actions for* and
   its name) with a real click and read its **Delete**:

   ```js
   const item = document.querySelector('.mat-mdc-menu-panel .menu-item-destructive');
   [ratio(item.querySelector('.mat-mdc-menu-item-text')), ratio(item.querySelector('mat-icon'))];
   ```

   **Pass:** the label at least 4.5:1 and the icon at least 3:1, both in
   `--color-error-text`. Close the menu by its backdrop. Both themes. Shot:
   `81-budgets-dark.png`, with the menu open.
3. **A category's Delete.** `/settings?panel=categories` → **Add Category**:
   the name `e2e-81`, any icon and colour → **Create Category**, a write to
   the emulators. Defaults carry no **Delete**, so the run makes a category
   that does. Open its row's menu (*More actions for e2e-81*) and read the
   item as step 2 does. **Pass:** the same two bars, in both themes. Close
   the menu by its backdrop; the category stays for step 7.
4. **Your Data and the import page.** `lowest(document.querySelector('app-data-hub'))`
   on `/data`, and `lowest(document.querySelector('app-import-wizard'))` on
   `/import/file`. Then hand the dropzone a file it refuses, as journey 44
   does:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File(['e2e-81'], 'e2e-81.txt', { type: 'text/plain' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   ```

   and read the refusal, whose banner is a translucent tint:

   ```js
   const banner = document.querySelector('app-file-dropzone .error-banner');
   [ratio(banner.querySelector('.error-message')), ratio(banner.querySelector('mat-icon'))];
   ```

   **Pass:** each page's three lowest texts clear their bar; the message at
   least 4.5:1 and its icon at least 3:1. Both themes. The wizard's own error
   cards need a failed extraction, which this venue cannot raise:
   `import-wizard.component.spec.ts` "paints each kind of failure in its own
   token, the icon at 3:1 or better on the page, in both themes" holds them.
5. **The chart's edges.** `/reports?tab=monthly`:

   ```js
   const chart = ng.getDirectives(document.querySelector('app-monthly-comparison canvas'))
     .find(d => d.chart).chart;
   const root = getComputedStyle(document.documentElement);
   [[...new Set(chart.data.datasets.map(d => d.borderColor))],
     ['--color-income-text', '--color-expense-text'].map(t => root.getPropertyValue(t).trim())];
   ```

   **Pass:** the edges are exactly the two tokens' values, in light and again
   once the service has switched to dark: `ChartThemeService` reads the
   tokens again when the theme the service names changes, which a swap of the
   root's classes never tells it. The `-text` step is the edge because the
   income fill falls under 3:1 on the light card.
6. **High contrast**, through the service beside the theme's, as
   [Switching the theme](#switching-the-theme) says:
   `…authService.accessibilityService.setHighContrast(true)`. Steps 1, 2
   and 5 again, in light and in dark. **Pass:** the same bars, and step 5's
   edges still the two tokens' values as the root now computes them. Put
   high contrast back.
7. **At 375px**, set the width and read in the same step, clicking nothing
   under it ([Panes and viewports](#panes-and-viewports)). In a hidden pane,
   reload once after setting the width: the sidebar docks and undocks from
   a breakpoint the app hears through change detection, which a hidden pane
   does not run, so without the reload the page keeps its desktop sidebar
   and every read below measures a 119px column. The reload puts the stored
   theme back; switch again. On each of `/dashboard`,
   `/transactions`, `/budgets`, `/reports`, `/settings`, `/data` and
   `/import/file`, reached with the header's router as
   [Switching the theme](#switching-the-theme) shows, so the theme holds:

   ```js
   const m = document.querySelector('.main-container');
   [document.documentElement.scrollWidth, m.scrollWidth <= m.clientWidth];
   ```

   **Pass:** at most 375, and `true`, in both themes: nothing scrolls
   sideways. Then step 4's refusal again on `/import/file`, and `e2e-81`'s
   **Delete** on `/settings?panel=categories`, its menu opened from the
   console rather than by a click:

   ```js
   const row = [...document.querySelectorAll('.category-item')]
     .find(r => r.querySelector('.category-name').textContent.trim() === 'e2e-81');
   ng.getDirectives(row.querySelector('[aria-haspopup="menu"]')).find(d => d.openMenu).openMenu();
   ```

   **Pass:** the same bars as at desktop width. Shot:
   `81-dropzone-375-dark.png`.
8. **Put it back.** At desktop width, `e2e-81`'s **Delete**, confirmed: the
   row leaves the list. The theme and high contrast back to what was noted.

### 82. A category's colour on every surface

**Emulators**, as Alex, at a desktop width of 1024px or more, signed in as
journey 81 is. A category's colour is drawn through the chip or a pipe that
knows the surface it sits on
([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)),
and both pick it for the theme `ThemeService` names. So each step is read in
light and then dark switched through the service, as
[Switching the theme](#switching-the-theme) says: a swap of the root's
classes would leave every glyph here chosen for the theme the page booted
in. Measure with [Reading a painted colour](#reading-a-painted-colour).

**Pass, throughout:** every category glyph at least 4.5:1 on what is painted
under it, which the pipe holds by construction on each tone its surface
lists, and a glyph on a category's own fill at least 4.5:1 too
([accessibility.md](accessibility.md)).

1. **The dashboard.**

   ```js
   ({
     budgets: [...document.querySelectorAll('app-budget-progress .budget-info mat-icon')].map(el => ratio(el)),
     legend: [...document.querySelectorAll('app-spending-chart .legend-icon mat-icon')].map(el => ratio(el)),
     bills: [...document.querySelectorAll('app-upcoming-bills app-category-chip mat-icon')].map(el => ratio(el)),
   });
   ```

   The Budget Progress glyphs come through the `categoryGlyph` pipe on the
   card, each legend glyph is black or white on its slice's own colour
   (`readableOn`), and each bill sits on its chip's tile.
2. **The recurring rules, one of them paused.** `/budgets?tab=recurring`.
   Pause *Gym* from its menu (*More actions for Gym* → **Pause**), a write to
   the emulators. Then:

   ```js
   [...document.querySelectorAll('.recurring-card')].map(card => {
     const paused = card.querySelector('.status-chip .mdc-evolution-chip__text-label');
     return {
       name: card.querySelector('.recurring-name').textContent.trim(),
       glyph: ratio(card.querySelector('app-category-chip mat-icon')),
       opacity: getComputedStyle(card).opacity,
       paused: paused ? ratio(paused) : null,
     };
   });
   ```

   **Pass:** every glyph clears the bar, *Gym*'s included — the first run read
   4.51 to 4.53 — every card's opacity is `'1'`, and *Gym*'s *Paused* chip
   label is at least 4.5:1. A paused rule's card no longer fades: under the
   old fade even the chip measured 2.64 to 3.27, and the chip already says it
   is paused. Then **Resume** *Gym* from the same menu. Shot:
   `82-recurring-paused-dark.png`, before the resume.
3. **The form's category field.** `/transactions` → the add button (named
   *Add Transaction*) → **Add Transaction** → the **Category** field, opened:

   ```js
   const options = [...document.querySelectorAll('.mat-mdc-select-panel mat-option')];
   ({
     count: options.length,
     direct: options.every(o => o.querySelector(':scope > mat-icon')),
     ligatures: options.filter(o => ng.getComponent(o).viewValue
       .includes(o.querySelector(':scope > mat-icon').textContent.trim())).length,
     lowest: Math.min(...options.map(o => ratio(o.querySelector(':scope > mat-icon')))),
     active: ratio(document.querySelector('.mat-mdc-select-panel .mat-mdc-option-active > mat-icon')),
   });
   ```

   **Pass:** `direct` `true` and `ligatures` 0: each option's icon is a
   direct child of its `mat-option`, which Material projects outside the
   label, so no icon's name reaches the option's `viewValue`, which the
   closed field's typeahead matches and a screen reader hears. `lowest` and
   `active` at least 4.5:1. Press **Arrow Down** a few times, real keys,
   and read `active` again on each option the keys reach. Choose
   *Groceries*: its glyph in the closed field,
   `mat-select[formcontrolname="categoryId"] mat-select-trigger mat-icon`, at
   least 4.5:1 on the dialog. **Cancel** the form. Shot:
   `82-category-select-light.png`, with the panel open.
4. **The category dialog.** `/settings?panel=categories` → **Add Category**.
   Choose any icon and the yellow swatch, `#eab308`, the palette's lightest:

   ```js
   const dialog = document.querySelector('app-category-form-dialog');
   const swatch = dialog.querySelector('.color-btn.selected');
   ({
     grid: ratio(dialog.querySelector('.icon-btn.selected mat-icon')),
     check: ratio(swatch.querySelector('mat-icon')),
     preview: ratio(dialog.querySelector('.preview-item app-category-chip mat-icon')),
     ring: ratio(swatch.parentElement, getComputedStyle(swatch).borderTopColor),
   });
   ```

   **Pass:** the chosen icon in the grid, the swatch's check and the
   preview's glyph each at least 4.5:1 — the first run read 7.15, 10.95 and
   5.06 — and the selected swatch's ring at least 3:1 against the dialog.
   Then the grids' names:

   ```js
   const dialog = document.querySelector('app-category-form-dialog');
   [...dialog.querySelectorAll('.icon-btn, .color-btn')]
     .filter(b => b.getAttribute('aria-pressed') === 'true')
     .map(b => b.getAttribute('aria-label'));
   ```

   **Pass:** the chosen icon's name and the chosen colour's, *Yellow*:
   every button in both groups carries the name of what it picks and
   whether it is picked. The second run found all forty unnamed, a glyph
   the screen reader skips and a swatch with nothing in it, under a
   `radiogroup` with no radios. **Cancel**. Shot:
   `82-category-dialog-dark.png`.
5. **The household budget dialog.** `/household/chen-home` → *Budgets and
   goals* → **New budget** → its **Categories** field, opened. Read every
   option and the active one as step 3 does, and move the active one with
   the arrow keys. **Pass:** step 3's figures, with `direct` `true` and
   `ligatures` 0. The first run's lowest was 4.53, on the active option's
   tone. **Cancel**. Shot: `82-household-select-dark.png`.
6. **Row menus name their rows.** `/transactions`, at desktop width, where
   the list is a table:

   ```js
   [...document.querySelectorAll('.col-actions .action-btn')].map(b => b.getAttribute('aria-label'));
   ```

   **Pass:** each reads *More actions for* and its own row's description,
   where every one read *More actions*. The same on `/budgets`, each budget
   card's; on `/budgets?tab=recurring`, each rule's; and on
   `/settings?panel=categories`, each category's.

Put the theme back at the end.

### 83. The papercuts: bounds, Retry, a lost share, a neutral zero, landmarks

**Emulators**, as Alex, at a desktop width of 1024px or more unless a step
says otherwise: the five small defects
[ADR 0165](ADR/0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md)
closes, each where a browser shows it.

1. **The pickers are bounded.** `/dashboard`: the calendar button beside the
   period toggle (*Select Month*) → **Select Year**. Then:

   ```js
   const { min, max } = ng.getComponent(document.querySelector('app-dashboard app-period-selector')).bounds();
   ({
     min: min.toDateString(),
     max: max.toDateString(),
     years: [...document.querySelectorAll('.mat-calendar-body-cell')]
       .map(c => `${c.textContent.trim()}${c.getAttribute('aria-disabled') === 'true' ? ' off' : ''}`),
     paging: ['.mat-calendar-previous-button', '.mat-calendar-next-button']
       .map(s => document.querySelector(s).getAttribute('aria-disabled')),
   });
   ```

   **Pass:** `min` is the 1st of the month Alex's oldest transaction falls
   in — May 2026 for the seed, whose rows begin then (`seed.mjs`), and never
   later than the current month's 1st — and `max` is 31 December next year.
   Every year before the floor's reads `off`, the floor's year through next
   year do not, and each paging button with no year left inside the bounds
   on its side reads `'true'`: both, while the bounds fit one page of the
   year view. The first run's page ran 2004 to 2027, with 2004 to 2025 off.
   The paging buttons' names are the catalog's now, *Previous 24 years* and
   *Next 24 years* in English, where Material read its own literals, and
   *前の24年* and *次の24年* in Japanese (journey 101's step 3). Close the
   picker by its backdrop. The other two hosts hold the same pair:
   `bounds()` of `app-period-selector` on `/reports` and of
   `app-transaction-filters` on `/transactions`. Shot: `83-year-bounds.png`.
2. **Retry, on desktop.** `/transactions`, the period totals beside the add
   button. A count goes to the emulator as an XHR to
   `…/documents:runAggregationQuery`; fail the page's next ones:

   ```js
   window.__j83 = XMLHttpRequest.prototype.open;
   XMLHttpRequest.prototype.open = function (method, url, ...rest) {
     const blocked = String(url).includes(':runAggregationQuery');
     return window.__j83.call(this, method, blocked ? 'http://127.0.0.1:1/' : url, ...rest);
   };
   ```

   Then change the period in the filters — **Week**, say: every filter change
   counts again. **Pass:** the slot reads *Totals unavailable* beside
   **Retry** (`.period-totals-retry`). Lift the block,
   `XMLHttpRequest.prototype.open = window.__j83`, and press **Retry** with a
   real click. **Pass:** the figures in the slot, focus on the slot itself
   (`document.activeElement.matches('.period-totals-slot')`), and the live
   region, read as a separate console evaluation, saying the totals: *Total
   expenses …, net balance ….* Shot: `83-totals-retry.png`, the unavailable
   slot.
3. **Retry, on the phone.** At 375px, set the width and read in the same
   step, where the totals ride the subtitle line. Block again, change the
   period again from the console, since pointer input can stall under an
   emulated width ([Panes and viewports](#panes-and-viewports)) —
   `ng.getComponent(document.querySelector('app-transaction-filters')).setQuickFilter('thisMonth')`
   — and read the line's **Retry**:

   ```js
   const link = document.querySelector('.period-totals-retry-link');
   [document.querySelector('.period-totals-line').textContent.replace(/\s+/g, ' ').trim(),
     Math.round(link.getBoundingClientRect().height),
     parseFloat(getComputedStyle(link, '::after').height)];
   ```

   **Pass:** the line ends *Totals unavailable Retry*; the link's own box is
   the line's height, about 21px, while its `::after` reaches at least 40px,
   the tap target the transaction list's links carry without growing the
   line. Lift the block and press it from the console too, `link.click()`.
   **Pass:** the figures on the line, focus on `.period-totals-line`, and
   the same sentence in the live region.
4. **A lost share.** `/import/file?source=share&error=1`, the address the
   share-target worker sends when it could not stash a share. **Pass:** one
   notification, *The shared files couldn't be received. Share them again to
   import them.*, and `location.search` reads `''` once the page has read
   the flags. Reload. **Pass:** no notification, and the address still
   clean: both flags name something to do once, and the page took them off
   with `replaceUrl`. Shot: `83-share-lost.png`.
5. **A neutral zero.** Settings → Profile → **Show the weekly recap** on, a
   write to the emulators that journey 85 relies on too. The recap shows
   only for a week with something to say, a row last week or the week before
   (`hasSomethingToSay`). Its bills line needs no rule due in the next seven
   days: the seed's fall on the 1st and the 2nd of each month (`seed.mjs`),
   so pause any that falls in that week from `/budgets?tab=recurring`, and
   resume it after. On `/dashboard`:

   ```js
   const amount = document.querySelector('app-weekly-recap .recap-bills app-amount-display > span');
   [document.querySelector('app-weekly-recap .recap-bills .fact-text').textContent.trim(),
     amount.textContent.trim(), amount.classList.contains('text-fg'),
     getComputedStyle(amount).color === getComputedStyle(document.body).color];
   ```

   **Pass:** *0 bills due in the next 7 days*, `$0.00` with no sign before
   it, `true` for the class `text-fg` (the span carries `text-sm` beside
   it, from `size="sm"`), and `true`: the body's own `--text-primary`,
   neither the income green nor the expense red that a zero once took.
   Upcoming Bills' footer (`.net-footer`) follows the same rule over its
   fortnight, and reads the same whenever that holds nothing. Shot:
   `83-recap-zero.png`.
6. **Landmarks, and a Translate that stays reachable.** On `/dashboard`:

   ```js
   [...document.querySelectorAll('nav')].map(n => n.getAttribute('aria-label'));
   ```

   **Pass:** `['Main', 'Quick access']`, the sidebar's and the bottom
   navigation's, which a screen reader's list of landmarks once told apart by
   nothing. Then on `/transactions`, *Hardware store*'s note button (the
   notes icon, named *View note for Hardware store*, journey 2's door):

   ```js
   const t = document.querySelector('app-note-dialog .translate-button');
   [t.getAttribute('aria-disabled'), t.hasAttribute('disabled'), t.tabIndex,
     document.getElementById(t.getAttribute('aria-describedby'))?.textContent.trim()];
   ```

   **Pass:** `['true', false, 0, 'Translation needs an AI provider. Add an API
   key in Settings → AI Processing.']`. This venue has no provider, and the
   button stays in the tab order with its reason, where a `disabled` one
   left it. Close the dialog. The review card's date question has a
   **Change** carrying `aria-haspopup="dialog"` as well; it needs a scanned
   row, and `import-wizard.smoke.spec.ts` asserts it.

### 84. The card menu

**Emulators**, as Alex, on `/dashboard` at a width of 1024px, where the
desktop rail is narrowest, about 229px. The seed stores no layout. Each card
carries its own menu
([ADR 0166](ADR/0166-a-hidden-card-closes-what-nothing-else-reads-the-layout-stores-only-what-changed-and-each-card-has-a-menu.md),
[dashboard.md](dashboard.md#the-card-menu)). After each step, read the stored
layout past the rules ([Reading past the rules](#reading-past-the-rules)):

```bash
curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>" |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=JSON.parse(s).fields.preferences.mapValue.fields.dashboardLayout;console.log(l?JSON.stringify(Object.fromEntries(Object.entries(l.mapValue.fields??{}).map(([k,v])=>[k,(v.arrayValue.values??[]).map(x=>x.stringValue)]))):"absent")})'
```

1. **The triggers.**

   ```js
   [...document.querySelectorAll('.dashboard-grid .card-menu-trigger')].map(b => {
     const r = b.getBoundingClientRect();
     return [b.getAttribute('aria-label'), b.getAttribute('aria-haspopup'), Math.round(r.width), Math.round(r.height)];
   });
   ```

   **Pass:** four, in page order — *More actions for Recent Transactions*,
   *… for Upcoming Bills*, *… for Spending by Category* and *… for Budget
   Progress* — each `'menu'` and 40 × 40. AI Insights has none: this venue
   has no provider, so its card renders nothing to act on. The layout reads
   `absent`.
2. **Move up.** Upcoming Bills' trigger → **Move up**, with a real click.
   Then, as a separate console evaluation:

   ```js
   [document.activeElement.getAttribute('aria-label'),
     document.querySelector('.cdk-live-announcer-element').textContent,
     [...document.querySelectorAll('.dashboard-grid > *')].map(el => el.tagName.toLowerCase())];
   ```

   **Pass:** focus on *More actions for Upcoming Bills*; the live region
   reads *Upcoming Bills moved to position 1 of 3*, counted over the rail's
   cards with a menu, since at this width a move stays in its own column;
   and the grid starts with `app-upcoming-bills`. Past the
   rules: `{"order":["upcoming","recent","chart","insights","budgets"]}`, the
   order alone, with no `hidden`.
3. **Hide.** Spending by Category's trigger → **Hide**, then the same read.
   **Pass:** the card has left the grid; focus is on *More actions for Budget
   Progress*, the trigger that took its place among those with a menu; and
   the live region reads *Spending by Category hidden. Show it again from
   Customize dashboard.* Past the rules: `"hidden":["chart"]` beside the same
   `order`. Shot: `84-chart-hidden.png`.
4. **Ids from a later build.** Write, past the rules, a layout carrying an
   id this build does not know in each field, as a newer build's card would
   leave it:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
     -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
     "$FS/users/<alex-uid>?updateMask.fieldPaths=preferences.dashboardLayout" \
     -d '{"fields":{"preferences":{"mapValue":{"fields":{"dashboardLayout":{"mapValue":{"fields":{
       "order":{"arrayValue":{"values":[{"stringValue":"upcoming"},{"stringValue":"future-card"},
         {"stringValue":"recent"},{"stringValue":"chart"},{"stringValue":"insights"},{"stringValue":"budgets"}]}},
       "hidden":{"arrayValue":{"values":[{"stringValue":"chart"},{"stringValue":"future-hidden"}]}}}}}}}}}}'
   # 200
   ```

   Reload — the page reads the profile once, as it loads — and open
   **Customize dashboard** (`/settings?panel=dashboard`). **Pass:** the
   Spending by Category switch is off and the other four on, and the unknown
   ids render nothing. Turn **Recent Transactions** off. **Pass**, past the
   rules: `"hidden":["chart","future-hidden","recent"]`, and `order` still
   `["upcoming","future-card","recent","chart","insights","budgets"]`. The
   edit added its one id and kept both unknown ones where they stood.
5. **Reset.** In the editor, **Reset**. **Pass:** past the rules, `absent`,
   unknown ids and all: Reset deletes the key
   ([dashboard.md](dashboard.md#reset)). The dashboard shows the default
   order again.
6. **The rail.** Still at 1024px:

   ```js
   [...document.querySelectorAll('app-recent-transactions .card-title, app-upcoming-bills .card-title, app-budget-progress [mat-card-title]')]
     .map(t => [t.textContent.trim(), Math.round(t.getBoundingClientRect().height),
       Math.round(parseFloat(getComputedStyle(t).lineHeight))]);
   ```

   **Pass:** each title's height is its one line's, with **View All**, or
   **Manage**, and the trigger on the row below it where they do not fit
   beside it. The first run found Upcoming Bills breaking its title to keep
   them beside it at this width, while the other two dropped theirs. The
   three titles are `h2`s now, Budget Progress's carrying `mat-card-title`
   as an attribute
   ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)),
   so the read finds it by the attribute rather than the element it was.
   Shot: `84-rail-1024.png`.
7. **Dark.** Switch as [Switching the theme](#switching-the-theme) says, and
   `ratio(document.querySelector('.card-menu-trigger mat-icon'))` with the
   helpers of [Reading a painted colour](#reading-a-painted-colour).
   **Pass:** at least 3:1; the first run read 6.76. Put the theme back.

Shot `84-card-menu.png`: a card's menu open, before step 2.

### 85. The links a reminder opens

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
83 has switched the weekly recap on. A reminder's tap opens a route on the
dashboard
([ADR 0167](ADR/0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md),
[dashboard.md](dashboard.md#links-from-a-notification-bill-and-recap)), and
the run opens those routes directly. The tap itself cannot run in a pane:
the worker's `notificationclick` needs a real notification, which a pane is
refused permission for, so it is recorded as skipped, and
`share-target-sw.spec.ts`, describe `a tap on a notification`, holds it.

Load `/dashboard` once before step 1, so this origin's cache holds Alex's
rules as they stand. Then write two rules past the rules — one due in three
days, inside the card's fortnight, and one in twenty, past it — which the
cache has never seen:

Run it in bash, which splits `$rule` into its two words; zsh, macOS's
default shell, passes it whole and the date comes out invalid.

```bash
for rule in 'e2e-water 3' 'e2e-far 20'; do
  node --input-type=module -e '
  const [FS, uid, id, days] = process.argv.slice(1);
  const due = new Date(); due.setHours(12, 0, 0, 0); due.setDate(due.getDate() + Number(days));
  const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
  const t = d => ({ timestampValue: d.toISOString() });
  const fields = { userId: s(uid), name: s(id), description: s(id), type: s("expense"),
    amount: { doubleValue: 42.5 }, currency: s("USD"), categoryId: s("bills_electricity"),
    isActive: { booleanValue: true },
    frequency: { mapValue: { fields: { type: s("monthly"), interval: n(1), dayOfMonth: n(due.getDate()) } } },
    startDate: t(due), nextOccurrence: t(due), createdAt: t(new Date()), updatedAt: t(new Date()) };
  const res = await fetch(`${FS}/users/${uid}/recurring/${id}`, { method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields }) });
  console.log(id, res.status);' "$FS" <alex-uid> $rule
done
# e2e-water 200
# e2e-far 200
```

1. **A bill in the fortnight, from a cold cache.** Load
   `/dashboard?bill=e2e-water` as a full page load. Then:

   ```js
   [location.pathname, location.search, document.activeElement.getAttribute('data-rule-id')];
   ```

   **Pass:** `['/dashboard', '', 'e2e-water']`: the row focused, scrolled
   into view and marked for two seconds, and the link off the address. The
   first run found this load sent to the recurring rules. The upcoming
   card's first emission came from this origin's cache from before the rule
   existed and said "absent", and the page acted on it; it now asks the
   server before it acts. Shot: `85-bill-focused.png`.
2. **A bill past the fortnight.** Load `/dashboard?bill=e2e-far`. **Pass:**
   the page is on `/budgets?tab=recurring`, and the live region reads *That
   bill isn't in Upcoming Bills right now, so here are your recurring
   transactions instead.* Shot: `85-not-upcoming.png`.

   **What the run for #500 found.** On a full load with the weekly recap
   showing, the page landed on the recurring rules but the live region ended
   on the recap's own sentence, *Weekly recap: you spent …*, not on the bill
   sentence. `showRecurringRules()` announced its reason before the navigation
   landed, and `AnnouncerService` queues: on a cold start the budgets chunk
   loads while the recap's week arrives, and the recap's sentence was placed
   after the reason. *fix(a11y): a bill link that falls back to the rules
   says why once the rules are open* announces once the navigation resolves
   true, and not when a later one superseded it or it was refused
   ([dashboard.md](dashboard.md); ADR 0182's *What the browser runs found*).
   Read the live region on a **full load** with the recap showing, as a
   separate console evaluation: a client-side navigation to the same link
   never met it. The re-check's full load ended on the reason.
3. **The recap's week.** Back on `/dashboard`, read the week the card
   recaps:

   ```js
   ng.getComponent(document.querySelector('app-dashboard')).recap.weekKey();  // last week's Monday, YYYY-MM-DD
   ```

   `recap` is private, as journey 14 says. Load `/dashboard?recap=` with that
   key. **Pass:** focus on the card's region
   (`document.activeElement.matches('app-weekly-recap [role="region"]')`),
   and `location.search` reads `''`. Shot: `85-recap-focused.png`. Then load
   it with the Monday a week earlier. **Pass:** the address is clean and
   focus is not on the region: a link to another week is only taken off the
   address.
4. **Through the lock.** Settings → Profile → **App Lock**: **Set a PIN**,
   with a test PIN of the run's own, kept outside the repository, in *New
   PIN* and *Confirm PIN* → **Save PIN**, then **Require a PIN** on. The PIN
   record is this device's, and the switch writes to the emulators. Load
   `/dashboard?bill=e2e-water` as a full page load: a cold start is locked.
   **Pass:** the page is on `/lock`, *App Locked*. Enter the PIN →
   **Unlock**. **Pass:** step 1's read gives `['/dashboard', '',
   'e2e-water']` again: the link kept its query through the lock, which the
   lock screen's **Unlock** returns to with `navigateByUrl`. `lockGuard`,
   which sends a session with nothing left to unlock to the same remembered
   link, used `navigate` and escaped the `?` into the path; it now uses
   `navigateByUrl` too, which `auth.guard.spec.ts` "returns to a remembered
   link with its query intact" holds. Shot: `85-after-unlock.png`. Then
   **Remove PIN** and **Require a PIN** off.

The two rules stay for the [teardown](#teardown). Switch the recap off, or
leave it to the teardown too.

### 86. Shortcuts and the install offer

**Emulators**, as Alex, on `/dashboard` at a width of 1024px or more, with
the hint's key absent: the pre-flight's clean took it, and if a palette has
opened on this origin since, run
`localStorage.removeItem('homeaccount.shortcuts-hint-dismissed')` and reload
([ADR 0168](ADR/0168-the-palette-lists-the-shortcuts-and-the-header-opens-it-and-about-offers-to-install-the-app.md),
[shortcuts.md](shortcuts.md), [pwa.md](pwa.md)).

1. **The hint and the button at three widths.** At 1024px or more, then at
   768px and at 375px, each width set and read immediately, in the same
   step, with no navigation in between:

   ```js
   const header = document.querySelector('app-header');
   const boxes = [...header.querySelectorAll('button')].map(b => b.getBoundingClientRect());
   ({
     hint: header.querySelector('.shortcuts-hint-text')?.textContent.trim() ?? null,
     palette: header.querySelector('.palette-button')?.getAttribute('aria-label'),
     overlaps: boxes.some((a, i) => boxes.some((b, j) => j > i
       && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
     fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
   });
   ```

   **Pass:** at the desktop width, the hint reads *Press ? to see the
   keyboard shortcuts*; at 768px and 375px it is `null`, since it speaks to a
   keyboard and shows at the desktop breakpoint only. At every width the
   button is named *Command Palette*, `overlaps` is `false` and `fits`
   `true`. Shot: `86-hint.png`, at the desktop width.
2. **Dismiss.** At the desktop width, the hint's dismiss (*Dismiss this
   tip*), with a real click. **Pass:** the hint is gone,
   `localStorage.getItem('homeaccount.shortcuts-hint-dismissed')` reads
   `'true'`, and focus is on the palette button.
3. **`?`.** Remove the key and reload: the hint is back. Synthetic key
   input in an embedded browser cannot send `?`: the key arrives empty, and
   inserted text raises no keydown. So dispatch the key from the console,
   in the shape a US layout's Shift+/ arrives in:

   ```js
   document.body.dispatchEvent(new KeyboardEvent('keydown',
     { key: '?', shiftKey: true, bubbles: true, cancelable: true }));
   ```

   Then, as a separate console evaluation:

   ```js
   const palette = document.querySelector('app-command-palette');
   ({
     sections: [...palette.querySelectorAll('.palette-section-title')].map(h => h.textContent.trim()),
     focus: document.activeElement === palette.querySelector('input'),
     hint: document.querySelector('.shortcuts-hint') !== null,
     stored: localStorage.getItem('homeaccount.shortcuts-hint-dismissed'),
   });
   ```

   **Pass:** the sections start with *Keyboard shortcuts*, focus is in the
   search box, the hint is gone and the key reads `'true'`: any opening
   retires the hint. A trusted keydown is the specs' to pin:
   `main-layout.component.spec.ts` "reaches the service on "?" typed with
   Shift", and `shortcuts.smoke.spec.ts` "opens the palette on its Shortcuts
   section from '?', passes the axe sweep, and closes on Escape". Close the
   palette with its own close button. Shot: `86-shortcuts-first.png`, before
   the close.
4. **The button.** The palette button, with a real click. **Pass:** the
   sections read *Go to*, *Actions*, *Keyboard shortcuts*: the commands
   first, the reference after them. Close the palette with its close button.
   **Pass:** focus back on the palette button.
5. **Chords.** Open the palette from the console,
   `ng.getComponent(document.querySelector('app-header')).openPalette()`, at
   the desktop width and again at 375px, and read:

   ```js
   [...document.querySelectorAll('app-command-palette .shortcut-chord')]
     .map(chord => new Set([...chord.querySelectorAll('kbd')]
       .map(k => Math.round(k.getBoundingClientRect().top))).size);
   ```

   **Pass:** `[1, 1]` at both widths: each chord stays on one line, and the
   keys column wraps only between chords. The first run found ⌘ at the end
   of one line and its K alone on the next. Close the palette.
6. **The install card.** `/about`. A real `beforeinstallprompt` cannot be
   seen in a pane, which is an embedded browser with no install UI of its
   own (ADR 0168's Known gaps), so hand the page a synthetic one with a
   stubbed `prompt()`:

   ```js
   window.__j86 = 0;
   const offer = new Event('beforeinstallprompt', { cancelable: true });
   offer.prompt = async () => { window.__j86 += 1; };
   offer.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
   window.dispatchEvent(offer);
   offer.defaultPrevented;  // false
   ```

   **Pass:** `false`, since the event is held and never `preventDefault()`ed,
   so the browser's own install UI stays; and the card *Install the app*
   shows its **Install** button (`.install-card`). Shot:
   `86-install-card.png`. Press **Install** with a real click. **Pass:**
   `window.__j86` reads 1, the card is gone, and focus is on **Send
   feedback** (`.feedback-button`): the event prompts once, and the card goes
   with it. The iOS steps need an iOS user agent, which this pane cannot
   emulate; `about.component.spec.ts`, describe `install card`, holds them.
7. **Dark.** Remove the hint's key and reload, then switch to dark as
   [Switching the theme](#switching-the-theme) says, and measure with the
   helpers of [Reading a painted colour](#reading-a-painted-colour): the
   hint's text (`.shortcuts-hint-text`), its icon (`.shortcuts-hint-icon`),
   the dismiss and the palette button's icons; with the palette open, a
   `kbd`, a `.shortcut-keys` and a `.shortcut-label`; and on `/about`,
   reached through the navigation, since a load puts the stored theme back,
   with a fresh synthetic event, the card's `.welcome-body`, its
   `.welcome-icon` and the **Install** button, not pressed. **Pass:** every
   text at least 4.5:1 and every icon at least 3:1. The first run read the
   hint's text at 16.67, its icon 13.47, the dismiss and the palette button
   12.92, a key cap 13.77, the keys column 14.97, the card's body and icon
   6.57 and the button 10.89. Put the theme back.

### 87. The removal sweep

**Emulators**, as Alex: [pre-flight](#pre-flight) done, signed in as
[Signing in a seeded account](#signing-in-a-seeded-account) says and the
welcome skipped, at a desktop width of 1024px or more. The branch took out
the deprecated animations runtime, the Angular service worker the production
build emitted and nothing registered, the offline queue's sync seam, and
import warnings nothing read, one of which, the PDF page cap, now shows on
the review step
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md),
[pwa.md](pwa.md), [receipt-import.md](receipt-import.md)). This journey reads
what each removal could have broken, where only a browser shows it.

1. **The overlays still move.** No spec boots the real `appConfig`, so the
   real providers' motion is read here, each overlay while it is open. On
   `/transactions`, the add button (named *Add Transaction*) opens a menu:

   ```js
   const panel = document.querySelector('.mat-mdc-menu-panel');
   [getComputedStyle(panel).animationName, getComputedStyle(panel).animationDuration,
     panel.classList.contains('mat-menu-panel-animations-disabled')];
   ```

   **Pass:** `['_mat-menu-enter', '0.12s', false]`. The menu's **Add
   Transaction** item opens the form, a dialog:

   ```js
   const container = document.querySelector('mat-dialog-container');
   [container.classList.contains('_mat-animation-noopable'),
     getComputedStyle(container.querySelector('.mat-mdc-dialog-surface')).transitionDuration];
   ```

   **Pass:** `[false, '0.15s']`: no noop class, and Material's 150ms
   opening. Open the form's **Category** select and read
   `document.querySelector('.mat-mdc-select-panel').classList.contains('mat-select-panel-animations-enabled')`;
   close it by clicking beside it, open the calendar beside **Date** and read
   `document.querySelector('.mat-datepicker-content').classList.contains('mat-datepicker-content-animations-enabled')`.
   **Pass:** `true` for each. Close the calendar the same way and **Cancel**
   the form. The first run read these four; a snackbar was not read, and is
   not here. It reads the same Material token the four do, which they show
   the real providers leave on, and `no-motion.spec.ts` pins that the
   snackbar's container takes its animations class from that token.

   **Reduced motion is not read here.** The pane cannot emulate
   `prefers-reduced-motion`, and the first run recorded that. The reduced
   half rests on Material's own media query, which turns its animations off
   as it did before the removal, and on `motion:check`
   ([accessibility.md](accessibility.md#reduced-motion-has-to-reach-three-places)).
2. **The console.** Judge it by the difference across the boot and step 1,
   as check 3 of [Before every run](#before-every-run) says. **Pass:** no
   new `error`-level entry. AngularFire's warnings, *Firebase API called
   outside injection context: …*, came with every boot before this branch as
   well, and are recorded, not judged.
3. **One worker.**

   ```js
   (await navigator.serviceWorker.getRegistrations())
     .map(r => (r.active ?? r.waiting ?? r.installing)?.scriptURL);
   ```

   **Pass:** one registration, `http://localhost:4300/share-target-sw.js`.
   It is a regression check only. The emulators build never emitted
   `ngsw-worker.js`, which only the production configuration built, so this
   venue cannot show it gone. Production's copy is checked on the deployed
   site after the deploy, not here: the address falls to the hosting's SPA
   rewrite and answers with the app's own page, as it does for the version
   on main. A version built before the removal, such as `8a6e2c9a`'s,
   served the worker's script there. The run for #500 could not judge this
   step: the in-app pane refused every service-worker script fetch, so
   `register()` threw *An unknown error occurred when fetching the script*
   while a page `fetch` and `curl` with the worker's headers both answered
   200. That is the pane's environment, not the app's, and the step stays
   unjudged until a pane registers one; `ShareIntakeService`, which registers
   the worker, is untouched by that branch.
4. **A scan queued offline.** On `/import/file`, tell the app the network
   has gone, as journey 71 does: `window.dispatchEvent(new Event('offline'))`.
   This is diagnostic-grade, and recorded as such: the app checks
   reachability again whenever the tab becomes visible, which puts it back
   online, so keep the pane in view until the scan is queued (journey 36).
   The queue reads nothing, so any image will do. Build one in the page and
   hand it to the dropzone's hidden input:

   ```js
   const canvas = document.createElement('canvas');
   canvas.width = canvas.height = 16;
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([png], 'e2e-87-receipt.png', { type: 'image/png' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   The write to the queue is brief, so to read the step in the middle of it,
   hold it open from the page before pressing, as the second run of journeys
   104 to 108 did. A method set on the service's own queue answers before
   the one its class shares:

   ```js
   const queue = ng.getComponent(document.querySelector('app-import-wizard')).importService.offlineQueue;
   let release;
   const held = new Promise(resolve => { release = resolve; });
   window.e2eQueueCalls = 0;
   queue.queueImage = async file => {
     window.e2eQueueCalls++;
     await held;
     return Object.getPrototypeOf(queue).queueImage.call(queue, file);
   };
   window.e2eReleaseQueue = () => { delete queue.queueImage; release(); return 'released'; };
   'held';
   ```

   Leave the image kind on **Receipts**, then send `offline` once more and
   press **Process with AI** in one evaluation, with the button's own
   `click()`:

   ```js
   window.dispatchEvent(new Event('offline'));
   document.querySelector('.upload-step .step-actions button').click();
   'pressed';
   ```

   A load can find the network again, and so can a real click in a hidden
   pane: it turns the page visible as it lands, `PwaService`'s
   `visibilitychange` re-check (`initializeListeners` in `pwa.service.ts`)
   finds the network, and the press meets the no-provider card instead of
   the queue. The first run of journeys 111 to 116 met that card on a real
   click sent straight after `offline`; the scripted press in the same
   evaluation queued the scan.

   While the write is held, flush the wizard and read the step:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   ng.applyChanges(w);
   const step = document.querySelector('.processing-step');
   [!!step.querySelector('.processing-card'), step.textContent.includes('No Transactions Found')];
   ```

   **Pass:** `[true, false]`: the processing card, at 0%, and never *No
   Transactions Found* with **Try Again**. The wizard holds its empty result
   until its own run has settled. The first run of journeys 104 to 108 met
   that empty result here, mid-write, and *fix(ui): the import wizard waits
   for its own run before saying it found nothing* fixed it
   ([Emulator journeys](#emulator-journeys)).

   Still held, open the **Upload** step from its header and read both
   lists — the wizard's and the dropzone's own — with the button and the
   held write's call count:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const zone = ng.getComponent(document.querySelector('app-file-dropzone'));
   ng.applyChanges(w);
   const names = list => list.map(f => f.name);
   ({ disabled: [...document.querySelectorAll('button')].find(b => b.textContent.includes('Process with AI')).disabled,
      wizard: names(w.selectedFiles()), zone: names(zone.selectedFiles()),
      tiles: w.imagePreviewUrls().map(p => p.name), calls: window.e2eQueueCalls });
   ```

   **Pass:** `disabled` true, each list `['e2e-87-receipt.png']` and `calls`
   1. Press **Process with AI** and read `window.e2eQueueCalls` again.
   **Pass:** 1, and the wizard stays on **Upload**: the disabled button is
   what stops a second press while the first run writes. Material gives a
   disabled button `pointer-events: none`, so the real click lands on the
   step around it; the check proves the button is disabled and that nothing
   else queues, not that a pressed button refuses. Then hand the input a second image,
   `e2e-87-midrun.png`, the way the first went, and read the same object.
   **Pass:** both lists and the tiles hold both images, and **Process with
   AI** is still disabled. Open the **Processing** step from its header (the
   stepper allows it while a photo is picked) and release the write with
   `window.e2eReleaseQueue()`.
   **Pass:** the processing step ends on the offline card, *1 image queued
   for processing when online*, with **Done** and **Back**: offline, the
   receipt door keeps the photo before any provider guard. Then:

   ```js
   const queue = ng.getComponent(document.querySelector('app-import-wizard')).importService.offlineQueue;
   (await queue.getPendingImages()).map(i => ({ id: i.id, fileName: i.fileName,
     rowSeed: i.rowSeed, status: i.status, retryCount: i.retryCount, lastError: i.lastError }));
   ```

   **Pass:** one entry, `e2e-87-receipt.png`, the batch the press handed the
   queue. Its `id` is `img_<ms>_<random>`, beside a `rowSeed` of 32
   lower-case hex characters, the seed its rows are named from (journey 89).
   Its `status` is `'pending'`, its `retryCount` 0, and it has no
   `lastError`. Shot: `87-queued-offline.png`, the card. Read the lists
   again, and whether the mid-write photo's previews still load:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const zone = ng.getComponent(document.querySelector('app-file-dropzone'));
   ng.applyChanges(w);
   const loads = async url => { if (!url?.startsWith('blob:')) return false; try { await (await fetch(url)).blob(); return true; } catch { return false; } };
   const names = list => list.map(f => f.name);
   ({ wizard: names(w.selectedFiles()), zone: names(zone.selectedFiles()),
      tiles: w.imagePreviewUrls().map(p => p.name),
      tileLoads: await loads(w.imagePreviewUrls()[0].url),
      zoneLoads: await loads(zone.getFilePreview(zone.selectedFiles()[0])) });
   ```

   **Pass:** both lists and the tiles hold `e2e-87-midrun.png` alone, and
   both previews are `blob:` URLs that load: the queued photo has left both lists, and a photo
   picked while the write ran stays picked, its previews with it. Press
   **Back**, then **Remove photo 1 (e2e-87-midrun.png)** on that photo's
   row, a photo numbered among the photos (journey 112). **Pass:** both
   lists empty, and the dropzone shows its empty state.
   Hand the input `e2e-87-second.png` the same way and read the lists and
   the queue again.
   **Pass:** each list holds `e2e-87-second.png` alone, and the queue still
   holds one entry: the queued photo cannot come back with the next pick
   (the third check's fix, above). `importService` is private, TypeScript's
   word, which the running page does not enforce, as journey 14 says.
5. **`online` starts a drain.** `window.dispatchEvent(new Event('online'))`,
   the event the queue drains on while it holds something pending. Run step
   4's read again, as a separate console evaluation, until it stops
   changing. **Pass:** the same entry, `status` `'failed'`, `retryCount` 1
   and `lastError` `'AI_CLOUD_UNAVAILABLE'`. The drain started and handed the
   photo to the reader, which this venue cannot reach: it has no provider
   key. The failed attempt is also written to Import History as a failed
   receipt, which journey 88 reads.
6. **The page-cap notice, by injection.** Without a provider no PDF longer
   than fifteen pages is read here, so the notice goes on the wizard's own
   signal: state only, diagnostic-grade, and recorded as such. Reach the
   review step with journey 79's hand-off (one row is enough), then:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   w.pagesTruncated.set({ read: 15, total: 40, others: 1 });
   ng.applyChanges(w);
   const notice = document.querySelector('.review-step .truncated-notice');
   [notice.getAttribute('role'), notice.querySelector('mat-icon').getAttribute('aria-hidden'),
     [...notice.querySelectorAll('p')].map(p => p.textContent.trim())];
   ```

   **Pass:** `'status'`, `'true'`, and two lines: *Only the first 15 of 40
   pages of the PDF were read.* and *Other PDFs also read only in part: 1.*
   Then set the pane to 375px and read in the same step, clicking nothing
   ([Panes and viewports](#panes-and-viewports)):

   ```js
   const notice = document.querySelector('.review-step .truncated-notice');
   [document.documentElement.scrollWidth <= document.documentElement.clientWidth,
     notice.scrollWidth <= notice.clientWidth];
   ```

   **Pass:** `[true, true]`: nothing overflows. Shot: `87-page-cap-375.png`.
   Clear the width, then the hand-off, `history.replaceState({}, '')`, and
   reload. The signal goes with the page.

**What stays in the specs, and why.**

- **A drain that lands its rows** needs a provider.
  `offline-queue-processor.service.smoke.spec.ts` drains a queued receipt
  into the ledger at its digest: *a drained receipt lands with its photo
  attached*.
- **The page-cap notice from a real PDF.** Unit specs prove the import
  reports the figures past the cap, and the wizard's smoke, *says on the
  review step when a PDF was read only in part*, renders them from the
  result.

**What it cannot show.** Reduced motion, which rests on Material's own media
query and on `motion:check` (step 1), and production's worker file, which
only the deployed site can show (step 3).

**Cleanup.** None here. The failed record is journey 88's to read. The
queued entry is taken after journey 88 by **Clear Queue** on `/ai`, before
journey 90's `online` could drain it again
([the run order](#emulator-journeys)). The rest goes with the emulators at
the [teardown](#teardown). The queue lives in this origin's IndexedDB, which
the next pre-flight's clean deletes (check 8).

Two shots: the queued card offline, and the page-cap notice at 375px.

### 88. The folds

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
87, whose drain left a failed receipt in Import History. The branch folded
second copies into one copy of each helper
([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md),
[locale-formatting.md](locale-formatting.md),
[dashboard.md](dashboard.md)). Among them are the category fold, which now
breaks an exact tie by category id, the time and number formatting, and the
size ceiling a file meets on its way in. Each is read where it is painted.

1. **A tie, in id order.** This month's *Gym membership*, a $35 Health &
   Wellness row the claim posts on the first load (journey 89), needs a
   partner at the same total in a category whose id sorts first. Write one
   past the rules ([Reading past the rules](#reading-past-the-rules)): $35
   of Food & Drinks, dated noon on the 1st, before the gym's posting. The
   window arrives newest first, so the order the rows arrived in would list
   Health & Wellness first.

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setDate(1); at.setHours(12, 0, 0, 0);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() });
   const fields = { userId: s(uid), type: s("expense"), amount: n(35), currency: s("USD"),
     amountInBaseCurrency: n(35), exchangeRate: n(1), categoryId: s("food"), description: s("e2e-tie-food"),
     date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: { booleanValue: false } };
   const res = await fetch(`${FS}/users/${uid}/transactions/e2e-tie-food`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   Before the 2nd of a month the gym has not posted in it: write a $35
   `health` row the same way, dated after this one. Then load `/dashboard`:

   ```js
   [ng.getComponent(document.querySelector('app-dashboard')).categoryTotals()
     .filter(c => c.total === 35).map(c => c.categoryId),
     [...document.querySelectorAll('app-spending-chart .legend-name')].map(n => n.textContent.trim())];
   ```

   **Pass:** `['food', 'health']`, and the Spending by Category legend lists
   *Food & Drinks* directly before *Health & Wellness*, each at $35. Shot:
   `88-category-tie.png`.
2. **Import History's time, in English.** `/import/history`, the card for
   *e2e-87-receipt.png*:

   ```js
   const card = [...document.querySelectorAll('.history-item')]
     .find(c => c.textContent.includes('e2e-87-receipt.png'));
   [card.querySelector('mat-card-subtitle').textContent.trim(),
     card.querySelector('.failure-class').textContent.trim(),
     [...card.querySelectorAll('.errors li')].map(li => li.textContent.trim())];
   ```

   **Pass:** the date, then the time `formatTime` writes, with no zero before
   the hour. The first run read *10/10/2026 3:36 AM*. Then *No AI provider
   configured* (`import.failureNoProvider`), and one error line, *No AI
   provider is configured. Add an API key in Settings → AI Processing.*
   (`import.errorNoProvider`): the sentence the record stores, read back to
   its catalog key, the line the wizard and the camera show for the same
   failure. The drain failed online on a venue with no provider key, so the
   attempt is filed as `no_provider`
   ([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)),
   and its chips are *Failed*, *Receipt* and the size, with no *Cloud* chip
   and no duration.
3. **Security activity's time, in English.** A seeded account never signs
   in through the app, so its log is empty. Write a sign-in past the rules,
   yesterday at 9:05 in the machine's zone, which is the browser's:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setDate(at.getDate() - 1); at.setHours(9, 5, 0, 0);
   const s = v => ({ stringValue: v });
   const fields = { userId: s(uid), type: s("signIn"), occurredAt: { timestampValue: at.toISOString() },
     platform: s("web") };
   const res = await fetch(`${FS}/users/${uid}/securityEvents/e2e-signin-1`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   Then Settings → Profile, *Recent Sign-In Activity*:
   `document.querySelector('app-security-activity .activity-meta').textContent.trim()`.
   **Pass:** it begins *Yesterday at 9:05 AM*: the relative day and the same
   formatter's time, joined by the translated pattern.
4. **Both again, in Japanese.** Settings → Profile → **Language** → 日本語,
   a write to the emulators. Read steps 3 and 2 again. **Pass:** the sign-in
   begins *昨日 9:05*. The history card reads *2026/10/10 3:36* in the first
   run's figures, its failure line *AIプロバイダー未設定*, and its error line
   *AIプロバイダーが設定されていません。設定 → AI処理 でAPIキーを追加してください。*
   Shot: `88-history-ja.png`.
   Switch the language back to **English**.

   **What the first run found.** The history printed each record's stored
   English, *Cloud AI is not reachable.*, in both languages, and a list
   longer than three ended in a hard-coded *+N more*. The card now reads a
   failed attempt by the app's own sentence where it stored one and by its
   class otherwise, and a failed row by its reason, through catalog keys
   (*fix(ui): import history shows its errors in the reader's language*).
   Run 2 was the first to read the translated lines in a browser, and it
   read *Connection problem* above them: the drain that failed online for
   want of a provider was filed under the network class, above a line that
   named both causes. Since
   [ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md)
   such a drain is filed as no provider, and steps 2 and 4 read it so. A
   whole-import failure showed its stored English, one of
   [ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)'s
   Known gaps. ADR 0175 closed that gap, and journey 91 reads it.
5. **The report chart's figures, diagnostic-grade.** `/reports`, on Spending
   Analysis, the first tab. The tooltip and the axis are painted on a
   canvas, so their callbacks are called from the console: state only, never
   a hover.

   ```js
   const options = ng.getComponent(document.querySelector('app-spending-analysis')).chartOptions();
   [options.plugins.tooltip.callbacks.label({ parsed: { y: 1234.5 }, dataset: { label: 'X' } }),
     options.scales.y.ticks.callback(1234567)];
   ```

   **Pass:** `['X: $1,234.50', '$1,234,567']`, both through `formatNumber`.
   The tooltip shows exactly two decimals, where it once showed a third
   when the amount had one, and the tick shows none. The Monthly Comparison
   tab's chart builds the same pair.
6. **A file over the ceiling.** `/import/file`, with an 11 MB file built in
   the page:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File([new Uint8Array(11 * 1024 * 1024)], 'big-statement.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   Then:

   ```js
   const banner = document.querySelector('app-file-dropzone .error-banner');
   const zone = document.querySelector('app-file-dropzone .dropzone');
   [banner.getAttribute('role'), banner.querySelector('.error-message').textContent.trim(),
     zone.contains(banner), banner.getBoundingClientRect().top >= zone.getBoundingClientRect().bottom,
     Math.floor(banner.getBoundingClientRect().bottom) <= innerHeight,
     zone.getAttribute('role'), getComputedStyle(banner.querySelector('mat-icon')).color];
   ```

   **Pass:** `'alert'`, then *big-statement.csv is larger than the 10 MB
   limit*, the message the first run read, then `false`, `true`, `true`,
   `null` and `'rgb(185, 28, 28)'` in light. The banner sits below the
   dashed zone, across its width, outside the zone, and it has been brought
   into the window. The zone is no control of its own, with no role
   (journey 111), and the banner's glyph is painted in `--color-error-text`,
   the message's own colour. The 10 MB is `IMPORT_FILE_MAX_BYTES`, the one constant the
   dropzone and the share intake read. Shot: `88-refused-11mb.png`.

   **What the first run found.** The banner had no role, so the refusal was
   silent to a screen reader, and it sat inside the zone. It is
   `role="alert"` now, on the frame below the zone (*fix(ui): the dropzone
   announces a file it refuses*). Run 2 is the first to see it there.

   **What the second run found.** Below the zone, the banner landed just
   under the fold of a 768px-tall window, where the zone fills the first
   screen, so a sighted user who dropped the file saw nothing change. It is
   now scrolled into view when it appears or its message changes, without
   smooth motion and without taking focus (*fix(ui): a refused file's
   message scrolls into view*). The last value is that check, and a run
   after the fix is the first to read it.

**What stays in the specs, and why.**

- **The camera's queue-write message, beyond a diagnostic reading.** The
  first run recorded the camera as a phone-only door and skipped it; it is
  not. On `/transactions` at desktop width, *Add Transaction* → *Import from
  Camera* opens the dialog, whose *Choose from library* input, the second of
  its two file inputs (journey 18), takes a page-built image like journey
  87's. The second run read two lines there. Online with no provider, the
  dialog's own guard shows *No AI provider is configured. Add an API key in
  Settings → AI Processing.* With the strategy and the import stubbed to
  reject with `AI_QUEUE_WRITE_FAILED`, `describeError` shows *Could not save
  images for later. Please try again.* That second reading is
  diagnostic-grade, and recorded as such: the stubs put the failure there, a
  reload drops them, and no real queue write fails on demand in this venue.
  The camera's unit spec and `camera-capture.smoke.spec.ts`, *names a
  capture the queue could not keep in the user's language when online*, hold
  the real path.
- **The tie at the other sites**: the report PDF, the spending-summary
  prompt's top five, the insight chip and the spending analysis's top five.
  Their unit specs pin it, and `dashboard-layout.smoke.spec.ts` pins the
  dashboard's as well: *lists two categories with equal spending in category
  id order*.

**Cleanup.** The language is back on English (step 4). `e2e-tie-food` and
`e2e-signin-1` go with the emulators at the [teardown](#teardown). The
refused file never left the page.

Three shots: the tie on the dashboard, the history in Japanese, and the
refusal below the zone.

### 89. Opaque row ids

**Emulators**, as Alex, at `http://localhost:4300`, after journey 90, whose
share step 3 reads and whose queued entry step 4 reads
([the run order](#emulator-journeys)). A digest needs a secure origin, and
plain HTTP to a network address is not one (ADR 0173's Known gaps). The
seed's four recurring rules (`seed.mjs`: `r-rent`, `r-salary`, `r-netflix`
and `r-gym`) point at `2026-08-01`, so every occurrence since is overdue, and
the app claims them on its first load as Alex. A row the app names now
carries an id that says neither which rule posted it, nor when, nor when a
scan was queued
([ADR 0173](ADR/0173-a-new-rows-id-is-an-opaque-digest-and-names-neither-its-rule-nor-its-scan.md),
[recurring.md](recurring.md), [household.md](household.md)), and a
posting's is keyed by a salt only its rule holds
([ADR 0174](ADR/0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md)).

1. **The claimed postings.** List, past the rules, every row that names a
   rule:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions?pageSize=300" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).documents??[]).filter(d=>d.fields.recurringId).map(d=>[d.name.split("/").pop(),d.fields.recurringId.stringValue,d.fields.date.timestampValue].join(" ")).sort().join("\n")))'
   ```

   No seeded row carries `recurringId`, so only what the claim wrote is
   listed, beside one row journey 90 wrote past the rules: its
   `rec-r-stuck-<ms>`, whose `recurringId` is `r-stuck`, the old shape of a
   stalled rule's posting. **Pass:** every other id is 32 lower-case hex
   characters, and none starts `rec-`. The rule is named in the row's own
   `recurringId`, never in its id. The ids differ from run to run, because
   each rule's salt is drawn at random on the first claim that posts for it.
   The run of 2026-10-11 listed fourteen rows: the four seeded rules' twelve
   postings since August, the one journey 90's fresh stalled rule posted,
   and that `rec-` row. Among them was
   `59181599e7f43b97f5050bba44382b4b r-rent 2026-10-01T00:00:00Z`.
2. **One recomputed outside the app.** The id is the first 32 hex
   characters of the SHA-256 of `JSON.stringify(['rec', salt, ruleId,
   occurrence ms])` (`recurringPostingId`, exported from `recurring.service.ts`
   and built over `opaqueRowId` in `opaque-id.utils.ts`), where
   the salt is kept on the rule. Only the owner reads a rule, so read the
   salt as the owner, past the rules:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/recurring/r-rent" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).fields.salt.stringValue))'
   # <salt>
   ```

   Then take a line's rule and date, and print the salted digest beside the
   unsalted one, `['rec', ruleId, occurrence ms]`, the id ADR 0173 named a
   posting by:

   ```bash
   node -e 'const h=a=>require("crypto").createHash("sha256").update(JSON.stringify(a)).digest("hex").slice(0,32);const [r,salt,t]=process.argv.slice(1);const ms=Date.parse(t);console.log(h(["rec",salt,r,ms]),h(["rec",r,ms]))' r-rent <salt> 2026-10-01T00:00:00Z
   # <salted> <unsalted>
   ```

   **Pass:** the salt is 32 lower-case hex characters, the first digest
   printed is the line's id, and the second is no id step 1 listed. Take
   the time from the row's `date`, not from the calendar: it is the
   occurrence the claim walked to, which fell at midnight UTC. The salt and
   the salted digest are per run. In the run of 2026-10-11 the salt was
   `ff2620e749c94e777af5c16851615f1e`, the digests
   `59181599e7f43b97f5050bba44382b4b` and
   `0c7934c0cfef279744d803d345889ea4`; the second is the id the run of
   2026-10-10 found for the same posting, before the salt. A household
   member reads the copy's date and may have seen the rule's id, but never
   reads the salt, so it cannot rebuild the first.
3. **A posting shared, and its copy.** Journey 90's step 2 shared this
   month's *Gym membership* into Chen home. Open `/transactions` for this
   month. **Pass:** the row wears *Shared · Chen home*: the rules took a
   copy of a row whose id is a digest. Past the rules, the copy is
   `<alex-uid>_<hex>`, where `<hex>` is the posting's own id from step 1,
   and it names that id as its source:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/households/chen-home/ledger/<alex-uid>_<hex>" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const f=JSON.parse(s).fields;console.log(f.sourceId.stringValue,f.description.stringValue)})'
   # <hex> Gym membership
   ```

   The copy's id is per run as well. In the run of 2026-10-11 it ended in
   `21ff05bb…`, the salted digest of `r-gym` at `2026-10-02T00:00:00Z`.
   Shot: `89-shared-posting.png`, the row and its chip. Then
   `/household/chen-home`:

   ```js
   [...document.querySelectorAll('app-household-overview .overview-row')]
     .some(row => row.innerText.includes('Gym membership'));
   ```

   **Pass:** `true`: the household page renders the copy. Shot:
   `89-household-copy.png`.
4. **A queued scan's seed.** On `/ai`, journey 90's entry, still queued
   after its failed drain. **Clear Queue** took journey 87's before journey
   90 ran ([the run order](#emulator-journeys)), so it is the only one:

   ```js
   const queue = ng.getComponent(document.querySelector('app-ai-settings-page')).offlineQueue;
   (await queue.getPendingImages()).map(i => [i.id, i.rowSeed]);
   ```

   **Pass:** one entry, `img_<ms>_<random>` beside a 32-hex `rowSeed`, both
   per run; the run of 2026-10-11 read `img_1791694746591_0ckfnud` and
   `a14f5b04e1322f1344dda304a29d58c0`. The queue id still holds the moment
   the photo was queued, and its rows are named from the seed and their
   position (`queueRowTxId`), never from the queue id. No row lands from it
   in this venue, which has no provider. `offlineQueue` is private,
   TypeScript's word, which the running page does not enforce, as step 4 of
   journey 87 says.

**What stays in the specs, and why.**

- **A second claim of one occurrence** needs the pointer put back between
  claims. `recurring.service.smoke.spec.ts` does that: *a second claim of
  one occurrence leaves one row, at an opaque id*.
- **A drained row at its digest** needs a provider.
  `offline-queue-processor.service.smoke.spec.ts`, *a drained receipt lands
  with its photo attached*, reads the row at a 32-hex id.
- **The probe and clear of a missing copy at a digest id.** Journey 90's
  share writes a copy and nothing else. `firestore-rules.smoke.spec.ts`
  holds the rest: *lets a member copy a row whose id is an opaque digest,
  and probe and clear a missing one*.
- **Rows that keep revealing ids**: postings from before ADR 0173, rows of
  an entry the earlier app queued, and rows a `/data` restore writes. They
  are ADR 0173's Known gaps, and nothing here reads them. A rule's id seen
  in one of them no longer confirms that rule's later postings, because
  step 2's recomputation needs the salt, which only the owner reads.
  Postings written without a salt, under ADR 0173's digest or by an earlier
  app still running, stay linkable that way: ADR 0174's Known gaps.

**Cleanup.** **Clear Queue** on `/ai`'s Offline Queue card takes journey
90's entry; otherwise the next pre-flight's clean does (check 8). The
second run of 2026-10-10 found the card reading 0 over a failed entry after
a reload, with **Sync Now** and **Clear Queue** disabled, until the count
was taken again by hand. The count now follows the signed-in account, so the
card reads 1 and **Clear Queue** works (*fix(ui): the offline queue card
counts what is waiting after a reload*). The claimed postings, the share and
its copy go with the emulators at the [teardown](#teardown).

Two shots: the shared posting's chip, and its copy on Chen home's page.

### 90. Salted postings, stalled rules and one read

**Emulators**, as Alex, at `http://localhost:4300` and a desktop width of
1024px or more, after journey 88 and **Clear Queue** on `/ai`
([the run order](#emulator-journeys)), so the queue is empty when step 6
queues its own scan. A recurring posting's id is now keyed by a salt kept on
its rule, which only the owner reads. A rule whose walk cannot advance looks
for its stuck occurrence under every id it may already hold before it posts
it. And the queue drain reads each entry once
([ADR 0174](ADR/0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md),
[recurring.md](recurring.md), [household.md](household.md),
[receipt-import.md](receipt-import.md)). This journey reads each where it
lands: past the rules, on a household's copy, and in the page's IndexedDB.

1. **Each posting is keyed by its rule's salt.** The seed's rules hold no
   salt, so the claim on Alex's first load drew one for each and stored it
   with the postings. Read `r-rent` as the owner, past the rules
   ([Reading past the rules](#reading-past-the-rules)), and rebuild each of
   its postings' ids outside the app:

   ```bash
   node --input-type=module -e '
   import { createHash } from "node:crypto";
   const [FS, uid, rule] = process.argv.slice(1);
   const get = p => fetch(`${FS}/${p}`, { headers: { Authorization: "Bearer owner" } }).then(r => r.json());
   const digest = a => createHash("sha256").update(JSON.stringify(a)).digest("hex").slice(0, 32);
   const f = (await get(`users/${uid}/recurring/${rule}`)).fields, salt = f.salt?.stringValue;
   const rows = ((await get(`users/${uid}/transactions?pageSize=300`)).documents ?? [])
     .filter(d => d.fields.recurringId?.stringValue === rule);
   const ids = new Set(rows.map(d => d.name.split("/").pop()));
   console.log(salt, /^[0-9a-f]{32}$/.test(salt ?? ""), f.nextOccurrence.timestampValue);
   for (const d of rows) {
     const id = d.name.split("/").pop(), at = d.fields.date.timestampValue, ms = Date.parse(at);
     console.log(id, at, id === digest(["rec", salt, rule, ms]), ids.has(digest(["rec", rule, ms])));
   }' "$FS" <alex-uid> r-rent
   # <salt> true <the 1st of next month>
   # <hex> <occurrence> true false
   ```

   **Pass:** the salt, `true` for its shape, and the 1st of next month, the
   pointer the claim moved past every due occurrence. Then one line per
   posting since August, each ending `true false`: its id is the digest of
   `['rec', salt, 'r-rent', occurrence ms]`, and the unsalted digest,
   `['rec', 'r-rent', occurrence ms]`, names no row. The salt and the ids are
   per run. The first run read the salt `ff2620e749c94e777af5c16851615f1e`,
   the pointer `2026-11-01T00:00:00Z`, and three postings: `1a03f16a…` on
   August 1st, `aeb20e26…` on September 1st and
   `59181599e7f43b97f5050bba44382b4b` on October 1st.
2. **A shared posting's copy names the salted id.** On `/transactions` for
   this month, *Gym membership*'s menu → *Share with…* → check *Chen home*
   → **Save**, as in journey 69. **Pass:** nothing is refused, and the row
   wears *Shared · Chen home*. Both runs ticked the box from the console,
   diagnostic-grade: the first because the pane's screenshots froze, the
   second because the pane's accessibility tree hides the box. A tick by
   pointer is still owed. Then read
   the copy against `r-gym`'s salt:

   ```bash
   node --input-type=module -e '
   import { createHash } from "node:crypto";
   const [FS, uid] = process.argv.slice(1);
   const get = p => fetch(`${FS}/${p}`, { headers: { Authorization: "Bearer owner" } }).then(r => r.json());
   const digest = a => createHash("sha256").update(JSON.stringify(a)).digest("hex").slice(0, 32);
   const salt = (await get(`users/${uid}/recurring/r-gym`)).fields.salt.stringValue;
   const copies = ((await get("households/chen-home/ledger?pageSize=300")).documents ?? [])
     .filter(d => d.name.split("/").pop().startsWith(`${uid}_`)
       && d.fields.description?.stringValue === "Gym membership");
   for (const d of copies) {
     const at = d.fields.date.timestampValue, ms = Date.parse(at), source = d.fields.sourceId.stringValue;
     console.log(d.name.split("/").pop(), at,
       source === digest(["rec", salt, "r-gym", ms]), source === digest(["rec", "r-gym", ms]));
   }' "$FS" <alex-uid>
   # <alex-uid>_<hex> <occurrence> true false
   ```

   **Pass:** one copy, at this month's occurrence, ending `true false`: its
   `sourceId` is the salted digest, and the unsalted one is not it. A member
   reads the copy's date, and may have seen the rule's id on a row of the
   old shape, but never reads the salt, so the two no longer rebuild the
   source. The first run's copy was
   `<alex-uid>_21ff05bb037d20389fdf3667df7fb3be`, at
   `2026-10-02T00:00:00Z`, under a salt beginning `4578be19`. Journey 89's
   step 3 reads the same copy as its own, and takes its shots.
3. **Two rules that cannot advance.** A monthly rule with `dayOfMonth: -60`
   stalls on its walk's first step (ADR 0174's *Departures from the issue*).
   The rules and the service both refuse that day since
   [ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
   so no client writes one now. A rule stored before them can still hold it,
   and the claim still meets such a rule, so the journey seeds two past the
   rules, as they were stored: each $5 of Bills & Utilities, starting and
   pointing at midnight UTC on the 5th, with `updatedAt` there too. Beside
   the first, write the row an older build posted for that date, at its old
   id `rec-r-stuck-<ms>`. The second has no row. Before the 5th of a month
   has come, the script takes the 5th of the month before.

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setUTCDate(5); at.setUTCHours(0, 0, 0, 0);
   if (at > new Date()) at.setUTCMonth(at.getUTCMonth() - 1);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() }), b = v => ({ booleanValue: v });
   const put = (path, fields) => fetch(`${FS}/users/${uid}/${path}`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) }).then(r => `${path} ${r.status}`);
   const rule = id => ({ userId: s(uid), name: s(id), type: s("expense"), amount: n(5), currency: s("USD"),
     categoryId: s("bills"), description: s(id),
     frequency: { mapValue: { fields: { type: s("monthly"), interval: n(1), dayOfMonth: n(-60) } } },
     startDate: t(at), nextOccurrence: t(at), isActive: b(true), createdAt: t(at), updatedAt: t(at) });
   const legacy = { userId: s(uid), type: s("expense"), amount: n(5), currency: s("USD"),
     amountInBaseCurrency: n(5), exchangeRate: n(1), categoryId: s("bills"), description: s("r-stuck"),
     date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: b(true), recurringId: s("r-stuck") };
   console.log(await put("recurring/r-stuck", rule("r-stuck")));
   console.log(await put("recurring/r-stuck-fresh", rule("r-stuck-fresh")));
   console.log(await put(`transactions/rec-r-stuck-${at.getTime()}`, legacy));' "$FS" <alex-uid>
   # recurring/r-stuck 200
   # recurring/r-stuck-fresh 200
   # transactions/rec-r-stuck-<ms> 200
   ```

   Bills & Utilities already has this month's rent, so the $5 rows add no
   legend entry and cannot take the new-category chip. Journey 92 counts
   them in its total.
4. **The first load.** Load `/dashboard`, whose catch-up claims every due
   rule. Then read both rules and their rows past the rules, as a separate
   step, and again until it stops changing:

   ```bash
   node --input-type=module -e '
   import { createHash } from "node:crypto";
   const [FS, uid] = process.argv.slice(1);
   const get = p => fetch(`${FS}/${p}`, { headers: { Authorization: "Bearer owner" } }).then(r => r.json());
   const digest = a => createHash("sha256").update(JSON.stringify(a)).digest("hex").slice(0, 32);
   const rows = (await get(`users/${uid}/transactions?pageSize=300`)).documents ?? [];
   for (const rule of ["r-stuck", "r-stuck-fresh"]) {
     const f = (await get(`users/${uid}/recurring/${rule}`)).fields, salt = f.salt?.stringValue;
     const mine = rows.filter(d => d.fields.recurringId?.stringValue === rule).map(d => {
       const id = d.name.split("/").pop(), ms = Date.parse(d.fields.date.timestampValue);
       return salt && id === digest(["rec", salt, rule, ms]) ? `${id} (salted)` : id;
     });
     console.log(rule, "salt", salt ?? "none", "updatedAt", f.updatedAt.timestampValue, "rows", mine.join(", "));
   }' "$FS" <alex-uid>
   # r-stuck salt none updatedAt <the 5th> rows rec-r-stuck-<ms>
   # r-stuck-fresh salt <salt> updatedAt <this load> rows <hex> (salted)
   ```

   **Pass:** `r-stuck` keeps its one row, the `rec-` one. It has no salt,
   and its `updatedAt` is still the seeded one: the claim found the stuck
   occurrence under its old id, and wrote neither a row nor the rule.
   `r-stuck-fresh` has one row, marked salted, a salt, and an `updatedAt`
   from this load: it posted its stuck occurrence once, under the salt it
   drew, and stored the salt in the same update. The first run read, for
   `r-stuck`, the `rec-` row alone, no salt and `2026-10-05T00:00:00Z`; for
   `r-stuck-fresh`, one row `3b62318a…` under a salt beginning `8bec16c4`,
   written at `04:58:26.438Z`.
5. **The second load.** Reload `/dashboard`, and read step 4's lines again.
   **Pass:** `r-stuck` reads as before. `r-stuck-fresh` still has its one
   row and the `updatedAt` step 4 read: the lookup found its occurrence
   under the salted id, and an update that would carry only `updatedAt` is
   not sent. Before ADR 0174 each load rewrote the stalled occurrence's row
   and its rule, and the first load after each change of the id's shape
   posted the occurrence once more, under the new id, beside the old row.
   Shot: `90-stalled-rows.png`,
   `/transactions` with the two $5 rows on the 5th, one for each rule.
6. **The drain reads once.** On `/import/file`, queue a scan offline as
   journey 87's step 4 does, naming the image `e2e-90-receipt.png`.
   **Pass:** the offline card, *1 image queued for processing when online*,
   and one entry, `'pending'`. Shot: `90-queued-offline.png`. Then, before
   going online, log the app's reads and writes of the queue's store. Keep
   the pane in view, so the app does not find the network again before the
   log is in place, and keep the page where it is until the log is read:

   ```js
   const log = []; window.e2eQueueLog = log;
   const { get, put } = IDBObjectStore.prototype;
   IDBObjectStore.prototype.get = function (key) {
     if (this.name === 'pending-images') log.push(['get', String(key)]);
     return get.apply(this, arguments);
   };
   IDBObjectStore.prototype.put = function (value) {
     if (this.name === 'pending-images') log.push(['put', value.id, value.status]);
     return put.apply(this, arguments);
   };
   'logging';
   ```

   Then `window.dispatchEvent(new Event('online'))`, and run journey 87's
   step 4 read again, as a separate console evaluation, until it stops
   changing. It reads through `getPendingImages`, which makes no single
   `get`. Then:

   ```js
   const queue = ng.getComponent(document.querySelector('app-import-wizard')).importService.offlineQueue;
   const [entry] = await queue.getPendingImages();
   [entry.status, entry.retryCount, entry.lastError,
     window.e2eQueueLog.filter(([, id]) => id === entry.id).map(([op, , status]) => status ? `${op} ${status}` : op)];
   ```

   **Pass:** `'failed'`, 1, `'AI_CLOUD_UNAVAILABLE'`, and
   `['get', 'put processing', 'get', 'get', 'put failed']`. The first `get`
   and `put` are the *processing* status write, and the last two the
   *failed* one: each status write reads the entry before it writes it. The
   one `get` between them is the processor's read of the entry, where there
   were three before ADR 0174. This is diagnostic-grade, and recorded as
   such: the log sits under the app's own calls, and the unit spec owns the
   count. A reload puts both methods back. The first run's entry was
   `img_1791694746591_0ckfnud`, with the `rowSeed`
   `a14f5b04e1322f1344dda304a29d58c0`, and its log read as above. The failed
   attempt lands in Import History beside journey 87's, filed as no
   provider the same way.

**What stays in the specs, and why.**

- **A stalled rule whose earlier row sits at the unsalted digest.** Steps 3
  to 5 meet the `rec-` id and the salted one, and no build here posts at
  the unsalted digest on demand. The unit case *skips an occurrence already
  posted at the unsalted digest* holds it.
  `recurring.service.smoke.spec.ts` runs the other two against the
  emulator: *does not post the occurrence an older build already posted
  under its own id* and *posts the stuck occurrence once and leaves the rule
  alone on the next catch-up*.
- **The salt's shape in the rules.** Step 3 writes past the rules. The
  `firestore-rules.smoke.spec.ts` cases under *salt* refuse a malformed one
  on a create and on an update, and accept a rule with none.
- **A restore that keeps a file's salt.** `backup-restore.smoke.spec.ts`:
  *keeps the salt a file holds, and gives a rule whose file has none a fresh
  one*.
- **An account change between two reads of one drain**, which one read
  leaves no room for. This venue cannot change the account inside one
  drain. *calls peekQueuedImage once and makes no other read of the entry*
  and *opens no handle when the record is missing or is another account's*
  hold it. An account change *after* that read, while the key read and the
  model call run, is not closed. The owner is checked once, before them,
  and the rows and photo are written to whoever is signed in when they are
  written. Issue #486 leaves that window open, and no case covers it.

**Cleanup.** The queued entry is journey 89's to read, and its cleanup
clears it. A reload put the store's methods back (step 6). The salts the
claim stored, the share and its copy, and the two stalled rules and their
rows go with the emulators at the [teardown](#teardown).

Two shots: the two stalled rules' rows, and the scan queued offline.

### 91. Import History in the reader's language

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
89 ([the run order](#emulator-journeys)), with journey 87's failed receipt
still in Import History. A whole-import failure now keeps the code it was
refused with. Import History reads a failed record that names neither a row
nor a class as a sentence about the record, in the reader's language
([ADR 0175](ADR/0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md),
[receipt-import.md](receipt-import.md)). Only a refused completion reaches
that path, after the rows have landed, and this venue cannot make the rules
refuse one on demand. So the records are written past the rules, in the
shape such a refusal leaves.

1. **Two whole-import failures, past the rules.** `e2e-91-whole` carries
   the code `permission-denied` beside its message, as a record written now
   does. `e2e-91-legacy` carries the message alone, as one written before
   the code was kept does. Both are failed, with no `errorType` and nothing
   naming a row, and both store the English the refusal threw:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const record = (name, error) => ({ userId: s(uid), importedAt: { timestampValue: new Date().toISOString() },
     source: s("csv"), fileType: s("bank_csv"), fileName: s(name), fileSize: n(2048),
     transactionCount: n(0), successCount: n(0), skippedCount: n(0), errorCount: n(0),
     totalIncome: n(0), totalExpenses: n(0), duplicatesSkipped: n(0), status: s("failed"),
     errors: { arrayValue: { values: [{ mapValue: { fields: error } }] } } });
   const put = (id, fields) => fetch(`${FS}/users/${uid}/imports/${id}`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) }).then(r => `${id} ${r.status}`);
   const message = s("Missing or insufficient permissions.");
   console.log(await put("e2e-91-whole", record("e2e-91-whole.csv", { message, code: s("permission-denied") })));
   console.log(await put("e2e-91-legacy", record("e2e-91-legacy.csv", { message })));' "$FS" <alex-uid>
   # e2e-91-whole 200
   # e2e-91-legacy 200
   ```

2. **In Japanese.** Settings → Profile → **Language** → 日本語, a write to
   the emulators. Then `/import/history`:

   ```js
   const read = name => {
     const card = [...document.querySelectorAll('.history-item')].find(c => c.textContent.includes(name));
     return [card.querySelector('.failure-class')?.textContent.trim() ?? null,
       [...card.querySelectorAll('.errors li')].map(li => li.textContent.trim()),
       card.textContent.includes('Missing or insufficient permissions')];
   };
   [read('e2e-91-whole.csv'), read('e2e-91-legacy.csv')];
   ```

   **Pass:** each card has no failure line (`null`), one error line, and
   none of its stored English (`false`). The coded record reads
   *接続が切断されたため、このインポートの記録を完了できませんでした。取引はすでに一覧に入っている可能性があるため、もう一度インポートする前にご確認ください。*
   Its code is a connection code: `permission-denied` is read as one for a
   whole import, as it is for a row. The other reads
   *このインポートの記録を完了できませんでした。取引はすでに一覧に入っている可能性があるため、もう一度インポートする前にご確認ください。*
   Its prose names no code, so it reads as unknown, which is ADR 0175's
   Known gap for a record written before the code was kept. Neither card
   shows a failure line, because a whole import is not a receipt attempt
   and has no class. Shot: `91-whole-import-ja.png`.
3. **In Traditional Chinese.** **Language** → 繁體中文, and step 2's read
   again. Then journey 87's card:

   ```js
   const card = [...document.querySelectorAll('.history-item')]
     .find(c => c.textContent.includes('e2e-87-receipt.png'));
   [card.querySelector('.failure-class').textContent.trim(),
     [...card.querySelectorAll('.errors li')].map(li => li.textContent.trim())];
   ```

   **Pass:** the coded record reads
   *因連線中斷，此次匯入的紀錄無法完成。其中的交易可能已在你的清單中，重新匯入前請先確認。*
   and the other *此次匯入的紀錄無法完成。其中的交易可能已在你的清單中，重新匯入前請先確認。*,
   each with no failure line and none of its stored English. Journey 87's
   card reads *尚未設定 AI 供應商* above
   *尚未設定 AI 供應商。請在「設定 → AI 處理」中新增 API 金鑰。*: the drain that
   failed for want of a provider, in the third language after journey 88's
   two. Shot: `91-whole-import-tc.png`.
4. **In English.** **Language** → **English**, and step 2's read again.
   **Pass:** the coded record reads *This import's record could not be
   finished because the connection dropped. Its transactions may already be
   in your list, so check before importing again.* The other reads *This
   import's record could not be finished. Its transactions may already be
   in your list, so check before importing again.* Each has no failure
   line, and *Missing or insufficient permissions.* is on neither card.
   Shot: `91-whole-import-en.png`.

   The sentences say the record could not be finished, not that nothing was
   saved, because what reaches this path is a completion refused after its
   rows landed. A sentence saying nothing was saved would invite the
   duplicate import the check guards against.

**What stays in the specs, and why.**

- **The refusal that writes the record.** No real completion is refused on
  demand here. `ai-import.service.spec.ts` holds the code the confirm's
  catch keeps, *keeps the code a refused completion carried on the failed
  import's entry*, and the pin *should fail the import and rethrow when
  completion throws*, which leaves the key out for a plain `Error`.
  `import-history.component.smoke.spec.ts` renders a stored record: *a
  stored whole-import failure's error line comes from the catalog, not the
  English it stored*.
- **Every key an error line can return.** `i18n:check` reads literal keys,
  and these are returned from functions. *finds every sentence an error
  line can read in the English catalog* holds them in `en.json`, and
  `translation-keys.spec.ts` holds ja and tc to the same keys.
- **A drain whose key read fails**, which stays a connection problem. This
  venue cannot fail that read on demand. `receipt-attempt.service.spec.ts`
  holds it: *reads the keys when the attempt fails, not when it begins* and
  *keeps a drain under network, with its engine slots, while the provider's
  absence is not known (pin)*.
- **A cold offline start with no key set.** Journey 87's drain, whose card
  this journey reads, takes the warm path: its keys were read online before
  the scan was queued offline. The drain waits for the account's providers,
  whose bring-up reads the keys first, before it opens its attempt, so a
  cold start is filed as no provider too. *waits for the account's
  providers before it opens the attempt or hands the photo on* holds the
  order, and the drain smoke's *a failed drain leaves the
  card's count at 1, and a reload counts it again once signed in* starts
  with the keys not loaded and reads `no_provider` against the emulator.

**Cleanup.** The language is back on English (step 4). The two records go
with the emulators at the [teardown](#teardown).

Three shots: the two records in Japanese, in Traditional Chinese with
journey 87's card, and in English.

### 92. One tie rule

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
91 and before journeys 93 to 96 ([the run order](#emulator-journeys)). It
counts journey 88's `e2e-tie-food` beside this month's *Gym membership*, $35
each, and journey 90's two $5 rows in Bills & Utilities. Every category list
now ranks figures rounded to the cent, larger first, and an exact tie by
category id
([ADR 0176](ADR/0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md),
[dashboard.md](dashboard.md), [insights.md](insights.md),
[rag-insights.md](rag-insights.md), [smart-search.md](smart-search.md)).
Each list read here arrives newest first, so a tie whose higher id is dated
later would read the other way by arrival.

1. **The Categories tab.** `/reports?tab=categories`, before step 3 writes
   two categories at $150, which would push the $35 pair out of the
   legend's six slots:

   ```js
   const tab = document.querySelector('app-category-breakdown');
   [ng.getComponent(tab).chartTotals().filter(c => c.total === 35).map(c => c.categoryId),
     [...tab.querySelectorAll('.categories-accordion .category-name')].map(n => n.firstChild.textContent.trim()),
     [...tab.querySelectorAll('app-spending-chart .legend-name')].map(n => n.textContent.trim())];
   ```

   **Pass:** `['food', 'health']`, and *Food & Drinks* directly before
   *Health & Wellness* in the accordion and the legend alike, as on the
   dashboard (journey 88's step 1). The first run's legend ended *Home &
   Garden, Food & Drinks, Health & Wellness*: the pair sits fifth and
   sixth. Shot: `92-categories-tie.png`.
2. **An income tie, through the toggle.** Write two income rows past the
   rules: $100 of Investments at noon on the 1st, and $100 of Rental &
   Property a minute later, so the higher id arrives first.

   ```bash
   node --input-type=module -e '
   const [FS, uid, type, amount, ...pairs] = process.argv.slice(1);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() });
   for (const [i, pair] of pairs.entries()) {
     const [id, categoryId] = pair.split(":");
     const at = new Date(); at.setDate(1); at.setHours(12, i, 0, 0);
     const fields = { userId: s(uid), type: s(type), amount: n(amount), currency: s("USD"),
       amountInBaseCurrency: n(amount), exchangeRate: n(1), categoryId: s(categoryId), description: s(id),
       date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: { booleanValue: false } };
     const res = await fetch(`${FS}/users/${uid}/transactions/${id}`, { method: "PATCH",
       headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
       body: JSON.stringify({ fields }) });
     console.log(id, res.status);
   }' "$FS" <alex-uid> income 100 e2e-92-inv:investments e2e-92-rent:rental
   # e2e-92-inv 200
   # e2e-92-rent 200
   ```

   Load `/reports?tab=categories` again, and press **Income** in the toggle
   above the chart. Then:

   ```js
   const tab = document.querySelector('app-category-breakdown');
   [ng.getComponent(tab).chartTotals().map(c => [c.categoryId, c.total]),
     [...tab.querySelectorAll('.categories-accordion .category-name')].map(n => n.firstChild.textContent.trim()),
     [...tab.querySelectorAll('app-spending-chart .legend-name')].map(n => n.textContent.trim())];
   ```

   **Pass:** `[['employment', 6800], ['investments', 100], ['rental',
   100]]`, and *Investments* directly before *Rental & Property* in the
   accordion and the legend. The first run switched the side by setting the
   tab's `selectedType` signal from the console, state only and
   diagnostic-grade. The toggle is what a reader presses, and the second
   run presses it. Shot: `92-income-tie.png`.
3. **The new-category chip.** On `/transactions`, read the chips first:

   ```js
   [ng.getComponent(document.querySelector('app-insight-chips')).chips().map(c => c.id),
     [...document.querySelectorAll('app-insight-chips .insight-chip span')].map(s => s.textContent.trim())];
   ```

   The first run read `['new:bills_electricity', 'top:bills']`: the
   Electric bill, $96.30, is the largest category new this month. Write two
   expense rows: $150 of Gifts & Donations at noon on the 1st, and $150 of
   Pets a minute later, with step 2's command and the arguments
   `expense 150 e2e-92-gifts:gifts e2e-92-pets:pets`. Neither category has
   a row last month, which is all the new-category chip compares against
   (the seed's only Gifts and Pets rows are dated June 2026), so each is
   new. With that June row, each has fewer than four rows in its six-month
   baseline window, short of the four an unusual-amount chip needs. Load
   `/transactions` again and read the chips. **Pass:**
   `['new:gifts', 'top:bills']`, a chip reading *New this month: Gifts &
   Donations*, and no chip naming Pets: the two changes tie at $150, above
   the Electric bill, and the tie goes to the lower id.
   Shot: `92-new-chip.png`.
4. **A stored answer, refreshed.** A *top categories* answer, stored with
   stale groups in the wrong order, is refreshed on the history page.
   Refresh recomputes through `replayAggregate`, which needs no provider.
   Write the whole record past the rules, so the update rules accept the
   Refresh's write: an aggregate, `topCategories` with a limit of 3, over
   this month's expenses, as day keys.

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const now = new Date(), y = now.getFullYear(), m = now.getMonth();
   const day = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() });
   const group = id => ({ mapValue: { fields: { categoryId: s(id), total: n(1) } } });
   const fields = { userId: s(uid), schemaVersion: n(2), kind: s("aggregate"),
     query: s("top 3 expense categories this month"), operation: s("topCategories"), limit: n(3),
     scope: { mapValue: { fields: { type: s("expense"), startDate: s(day(new Date(y, m, 1))),
       endDate: s(day(new Date(y, m + 1, 0))) } } },
     baseCurrency: s("USD"), currency: s("USD"), value: n(0), transactionCount: n(0),
     groups: { arrayValue: { values: ["bills", "pets", "gifts"].map(group) } },
     pinned: { booleanValue: false }, computedAt: t(now), lastUsedAt: t(now) };
   const res = await fetch(`${FS}/users/${uid}/searchAnswers/e2e-top-tie`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   Then load `/search-history` directly, press the record's question, *top
   3 expense categories this month*, to expand it, and press **Refresh**.
   Read the card:

   ```js
   [...document.querySelectorAll('app-nl-answer-card .answer-groups li > span:first-child')]
     .map(s => s.textContent.trim());
   ```

   **Pass:** the toast *Answer updated*, and `['Bills & Utilities', 'Gifts
   & Donations', 'Pets']`. Then the stored groups, past the rules:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/searchAnswers/e2e-top-tie" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).fields.groups.arrayValue.values.map(v=>{const f=v.mapValue.fields;return f.categoryId.stringValue+" "+(f.total.doubleValue??f.total.integerValue)}).join(", ")))'
   # bills 2306.3, gifts 150, pets 150
   ```

   **Pass:** those three, in that order. Bills & Utilities holds the rent's
   2200, journey 90's two $5 rows and the Electric bill's 96.30, rolled up
   into its parent. Gifts & Donations stands before Pets at 150, the tie in
   id order. The first run read exactly these figures. Shot:
   `92-answer-refreshed.png`.

   **What the first run found.** The history page loaded no category
   catalog. On a direct load of `/search-history`, the card named every
   group *Other*, and the Refresh rolled nothing up to its parent: it stored
   `bills` at 2210, without the Electric bill. The search dialog had the
   same gap when it was opened from a page that loads no catalog. Both now
   load the catalog for as long as they are open (*fix(ui): the search
   history and the search dialog load the category catalog*). The re-check
   after the fix read the names and figures above. It pressed the row and
   **Refresh** from the console, and the second run presses them by pointer.

**What stays in the specs, and why.**

- **A tie that only rounding makes.** Two totals that differ below a cent
  print the same and now tie, but every figure here is whole cents. Unit
  cases hold it on each list: *counts a total that differs only by float
  noise as a tie* on the Categories tab, *ranks changes that tie once
  rounded to the cent by id* for the category changes, and *ranks a tie
  between cent-rounded totals by id when float noise separates the sums*
  for a search.
- **The AI summary's grounding**, its *Category changes vs. previous
  period* block, needs a provider. `spending-insight.utils.spec.ts` holds
  its order under *a tie in the absolute change*.
- **The unusual-amount chips' tie at their cap** needs four or more rows in the
  baseline window of each of two categories and a tie at the two-chip cap.
  `insight-chips.service.spec.ts`: *names the categories of the lowest row
  ids when anomalies tie at the cap*.
- **The same orders against the emulator.**
  `reports-categories.smoke.spec.ts`, *lists two categories with equal
  totals in category id order, on each side of the toggle*, and
  `nl-search.service.smoke.spec.ts`, *ranks a tie among parents at the
  limit by category id*.

**Cleanup.** The four rows and the stored answer go with the emulators at
the [teardown](#teardown).

Four shots: the expense tie on the Categories tab, the income tie, the
new-category chip, and the refreshed answer.

### 93. A schedule out of range

**Emulators**, as Alex, at `http://localhost:4300` and a desktop width of
1024px or more, after journey 92 ([the run order](#emulator-journeys)). A
recurring rule's day of the month, month and weekday are now held to their
ranges, by the service and by the rules alike. A rule already stored outside
them is left as it is: it takes every update that leaves its frequency
alone, it refuses to resume with a sentence that names its schedule and asks
for the edited rule to be saved first, the edit dialog opens it on a day the
dialog can show, and once saved into range it resumes. A restore skips one,
the way it skips any rule the service turns away
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
[ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md),
[recurring.md](recurring.md), [backup-restore.md](backup-restore.md)).
Journey 90's two stalled rules are left alone, and this journey seeds its
own.

1. **A rule out of range, past the rules.** Journey 90's shape — $5 of
   Bills & Utilities, monthly, interval 1, `dayOfMonth: -60`, starting and
   pointing at midnight UTC on the 5th — as `r-93-stuck`, with no row beside
   it. No client can write that day now, so the script writes it as the
   owner ([Reading past the rules](#reading-past-the-rules)):

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setUTCDate(5); at.setUTCHours(0, 0, 0, 0);
   if (at > new Date()) at.setUTCMonth(at.getUTCMonth() - 1);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() }), b = v => ({ booleanValue: v });
   const fields = { userId: s(uid), name: s("r-93-stuck"), type: s("expense"), amount: n(5), currency: s("USD"),
     categoryId: s("bills"), description: s("r-93-stuck"),
     frequency: { mapValue: { fields: { type: s("monthly"), interval: n(1), dayOfMonth: n(-60) } } },
     startDate: t(at), nextOccurrence: t(at), isActive: b(true), createdAt: t(at), updatedAt: t(at) };
   const res = await fetch(`${FS}/users/${uid}/recurring/r-93-stuck`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log("recurring/r-93-stuck", res.status, at.toISOString());' "$FS" <alex-uid>
   # recurring/r-93-stuck 200 <the 5th>
   ```

   The first run, on 2026-10-12, wrote it at `2026-10-05T00:00:00.000Z`.
   The start is midnight UTC, so a browser west of UTC reads it as the 4th,
   and the dialog's day in step 4 and the pointer in step 5 follow its
   reading; the first run's browser was at UTC+8. Then load
   `/budgets?tab=recurring` directly, not the dashboard: the rule is active
   until step 2 pauses it, and the dashboard's catch-up would post its stuck
   occurrence once, as it posts journey 90's `r-stuck-fresh`. The list
   shows the rule, *Next: Oct 5, 2026* in the first run.
2. **Paused, then refused.** The rule's menu (*More actions for
   r-93-stuck*) → **Pause**. Then:

   ```js
   ng.getComponent(document.querySelector('app-recurring-transactions')).recurringTransactions()
     .find(r => r.id === 'r-93-stuck').isActive;
   ```

   **Pass:** `false`. The rules took the pause, an update that leaves the
   frequency alone. Arm the notice log on `app-recurring-transactions`
   ([In a hidden pane](#in-a-hidden-pane)), then the menu again →
   **Resume**, and read `window.e2eNotices` and the rule's `isActive` again
   as a separate evaluation. **Pass:** one notice, `error`, *Cannot resume:
   this rule's schedule cannot advance. Edit the rule, check its interval
   and day, and save it first.*, and `false`: the service refused before any
   write. The sentence asks for the save, which step 5 makes and step 6
   resumes after. Shot: `93-resume-refused-en.png`, the notice over the
   list.
3. **In Japanese.** Settings → Profile → **Language** → 日本語, a write to
   the emulators. The select calls the profile component's
   `onLanguageChange`, which sets the locale and stores it on the user
   document; with the pane hidden, the first run called it from the console
   on `/settings`:

   ```js
   const profile = ng.getComponent(document.querySelector('app-profile-settings'));
   profile.language = 'ja';
   await profile.onLanguageChange();
   'changed';
   ```

   Then read the locale as a separate evaluation:

   ```js
   ng.getComponent(document.querySelector('app-profile-settings')).translationService.currentLocale();
   ```

   It reads `'ja'`. Read in the evaluation that awaited the change, the
   locale can still be the old one: the second run of journeys 97 to 100, on
   2026-10-19, read `'en'` there, and its next evaluation `'ja'`. A locale
   set on `TranslationService` alone does not hold: `AuthService` hands the
   stored language back to it (`syncFromDatabase`) whenever the user
   document arrives, and the first run's first try, which did that, was back
   in English before the refusal was read. Load `/budgets?tab=recurring`
   again, arm the log again — the load dropped it — and press **再開**
   (*Resume*) on the rule's menu. **Pass:**
   one notice, `error`,
   *再開できません：この定期取引のスケジュールが進みません。先にルールを編集し、間隔と日付を確認して保存してください。*
   Shot: `93-resume-refused-ja.png`. Switch the language back to
   **English** the same way.
4. **The day the dialog shows.** Load `/budgets?tab=recurring`, and the
   rule's menu → **Edit**. Flush the dialog
   ([In a hidden pane](#in-a-hidden-pane)), then:

   ```js
   const dialog = ng.getComponent(document.querySelector('app-recurring-form-dialog'));
   [dialog.dayOfMonth, dialog.frequencyType, dialog.frequencyPreview,
     [...document.querySelectorAll('app-recurring-form-dialog mat-form-field')]
       .filter(field => field.querySelector('mat-select'))
       .map(field => [field.querySelector('mat-label').textContent.trim(),
         field.querySelector('.mat-mdc-select-value').textContent.trim(),
         !!field.querySelector('.mdc-floating-label--float-above')])];
   ```

   **Pass:** `null`, `'monthly'` and *Every month on the 5th*, then the
   fields `['Currency', '$ USD', true]`, `['Category', 'Bills & Utilities',
   true]`, `['Period', 'Monthly', true]`, `['On day', 'Same day as the
   start date', true]` and `['Reminder', 'Off', true]`. The stored `-60`
   matches no option, so the day opens unset, which the dialog offers as
   its first option and shows with its label floated above it. Shot:
   `93-edit-day-unset.png`, and `93-edit-day-unset-r3.png` in the third
   run's re-check.

   **What the first run found.** The *On day* field opened empty, its label
   sitting inside it where a value goes, though *Same day as the start
   date* was the meaning it held, and *Reminder* read the same over *Off*.
   Material treats an option whose value is `null` as a reset unless the
   select sets `canSelectNullableOptions`, and four selects had the defect:
   the dialog's day and reminder, and the transaction form's budget period
   and goal. *fix(ui): a select's empty option shows its own label* sets it
   on the four, and `material:check` now fails a select that offers a
   `null` option without it (ADR 0178's *What the browser runs found*). The
   first run's re-check after the fix read the fields above, and the form's
   *Budget Period (Optional)* as *None*, floated.
5. **Saved into range.** **Save Changes**. **Pass:** the dialog closes.
   Then the rule past the rules:

   ```bash
   node --input-type=module -e '
   const [FS, uid, rule] = process.argv.slice(1);
   const get = p => fetch(`${FS}/${p}`, { headers: { Authorization: "Bearer owner" } }).then(r => r.json());
   const f = (await get(`users/${uid}/recurring/${rule}`)).fields;
   const rows = ((await get(`users/${uid}/transactions?pageSize=300`)).documents ?? [])
     .filter(d => d.fields.recurringId?.stringValue === rule);
   console.log(JSON.stringify(f.frequency.mapValue.fields), f.nextOccurrence.timestampValue,
     "active", f.isActive.booleanValue, "salt", f.salt?.stringValue ?? "none", "rows", rows.length);' "$FS" <alex-uid> r-93-stuck
   # {"type":{"stringValue":"monthly"},"interval":{"integerValue":"1"}} <the next 5th> active false salt none rows 0
   ```

   **Pass:** a monthly frequency of interval 1 with no `dayOfMonth`, which
   the rules took; the pointer on the first 5th after now,
   `2026-11-05T00:00:00Z` in the first run; and a rule still paused, with no
   salt and no row. A repair re-anchors the pointer past now, so the
   occurrences a rule missed while it stalled are not posted (ADR 0178's
   Known gaps).
6. **Resumed after the save.** Arm the notice log on
   `app-recurring-transactions` again — step 4's load dropped it — then the
   rule's menu → **Resume**, and read `window.e2eNotices` and the rule's
   `isActive`, step 2's read, as a separate evaluation. **Pass:** one
   notice, `success`, *Recurring transaction resumed*, and `true`: the
   frequency the save wrote can advance, so the resume the refusal asked
   for now goes through. Then step 5's script again:

   ```bash
   # {"type":{"stringValue":"monthly"},"interval":{"integerValue":"1"}} <the next 5th> active true salt none rows 0
   ```

   **Pass:** the same frequency, the pointer unchanged on the first 5th
   after now, and the rule active, with no salt and no row. The repair moved
   the pointer past now, so the resume has nothing due to post, and nothing
   claims the rule before that 5th. Shot: `93-resumed-after-save.png`, the
   notice over the list.
7. **A restore that skips one.** Load `/data` afresh (a navigation inside
   the app keeps step 6's arming, and arming again logs every notice twice),
   arm the notice log on `app-data-management`, then hand the data page's
   hidden input a backup
   built in the page: version 1.5, no transactions, and one rule of the
   same shape, `r-93-restore`.

   ```js
   const backup = { version: '1.5', transactions: [], recurring: [{
     id: 'r-93-restore', name: 'r-93-restore', type: 'expense', amount: 5, currency: 'USD',
     categoryId: 'bills', description: 'r-93-restore',
     frequency: { type: 'monthly', interval: 1, dayOfMonth: -60 },
     startDate: { seconds: 1791158400, nanoseconds: 0 },
     nextOccurrence: { seconds: 1791158400, nanoseconds: 0 }, isActive: true }] };
   const dt = new DataTransfer();
   dt.items.add(new File([JSON.stringify(backup)], 'e2e-93-backup.json', { type: 'application/json' }));
   const input = document.querySelector('app-data-management input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   `1791158400` is midnight UTC on 5 October 2026, and any date would do:
   the service refuses the frequency before it reads one. The preview
   counts one recurring rule and nothing else. **Restore backup**, then
   **Import** in *Restore backup?*; the first run opened that dialog by
   calling **Restore backup**'s handler, `confirmImport()`, from the
   console. **Pass:** one notice, `info`, *0 records restored, 1 skipped
   (recurring)*, and nothing stored:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer owner' \
     "$FS/users/<alex-uid>/recurring/r-93-restore"
   # 404
   ```

   The console gains one `error`-level entry, *Backup restore skipped
   rows*, which the data page logs for every restore that skips a row: by
   design, and the one difference check 3 of
   [Before every run](#before-every-run) finds here.

**What stays in the specs, and why.**

- **Every bound, on both sides.** The journey meets one day, `-60`.
  `firestore-rules.smoke.spec.ts`, under *schedule bounds*, rejects a
  create and an update with each day, month and weekday outside its range,
  a `null`, `NaN` and a string among them, and accepts each range's ends.
  On a rule stored outside them it accepts the claim's update, a rename and
  a frequency rewritten into range, and rejects one rewritten to another
  day outside it. `recurring.service.spec.ts` refuses each on create, on
  the restore's create under a given id, and on update, before anything is
  written.
- **A weekly rule out of range.** Only a monthly rule is opened here.
  `recurring-form-dialog.component.spec.ts`, *opens a weekly rule stored on
  weekday 9 on the start date's weekday, and saves it*, holds the other
  branch, beside the monthly, yearly and fractional cases and their pins.
- **A repaired rule that posts.** This journey's rule is resumed with its
  pointer still ahead of now, on the first 5th after it, so it posts nothing
  here. `recurring.service.smoke.spec.ts`, *a stalled rule repaired through
  an update walks again*, repairs one against the emulator and claims it.
- **A restore that keeps the rest.** The file here holds only the refused
  rule. `backup-restore.smoke.spec.ts`: *skips a rule whose day, month or
  weekday is out of range and restores the rest*.
- **The refusal's copy in Traditional Chinese**, which no run reads here.
  `recurring-transactions.component.spec.ts` holds each language's value,
  under *settings.recurringResumeInvalidFrequency, the copy of a refused
  resume*, and the key the page raises: *tells the user when a resume is
  refused because the schedule cannot advance*.

**Cleanup.** The language is back on English (step 3). `r-93-stuck`,
repaired and resumed, goes with the emulators at the [teardown](#teardown);
`r-93-restore` was never stored.

Four shots: the refused resume in English and in Japanese, the day the
dialog shows, which the third run takes again, and the resume after the
save.

### 94. A refused import

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
93 ([the run order](#emulator-journeys)). The wizard's Import now reads a
refusal by when it came. One before the import's record opened has written
nothing, so the wizard stays on Confirm with its rows and says so. One after
it may have landed rows, so the wizard reads the record's sentence in the
reader's language, drops the rows it submitted and leaves for Import
History, replacing itself in the browser's history. A finished import
replaces the review the same way
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
[receipt-import.md](receipt-import.md)). Nothing in this venue refuses an
import on demand, so the journey replaces one method of the app's
`ImportHistoryService` at a time, reached through the wizard, with one that
rejects as the rules do: state only, diagnostic-grade, and recorded as such.
The
service is the app's one instance, so a replacement holds across the app's
own navigation until a page load; each step starts on a load, and the run
order puts one after the journey. `importService` and
`importHistoryService` are private, TypeScript's word, which the running
page does not enforce, as journey 14 says. The CSVs are built in the page,
so no file server is needed.

1. **Refused before the record opened, in English.** On `/import/file`,
   hand the dropzone's hidden input journey 17's three rows, renamed:

   ```js
   const csv = 'Date,Type,Description,Amount,Currency\n'
     + '2026-03-15,expense,Journey 94 yen row,179.33,JPY\n'
     + '2026-03-15,expense,Journey 94 cent row,4.126,USD\n'
     + '2026-03-15,expense,Journey 94 sub-unit row,0.4,USD\n';
   const dt = new DataTransfer();
   dt.items.add(new File([csv], 'e2e-94.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   **Process with AI**, **Continue** past the processing step, and
   **Continue 3** on the review, to Confirm. Arm the notice log on
   `app-import-wizard` ([In a hidden pane](#in-a-hidden-pane)), and refuse
   the record's opening:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   w.importService.importHistoryService.createPendingImport = () => Promise.reject(
     Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
   [w.stepper.selectedIndex, w.selectedCount()];
   ```

   It reads `[3, 3]`: Confirm, three rows ticked. Press **Import 3
   Transactions**, then read, as a separate evaluation:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   [window.e2eNotices, location.pathname, w.stepper.selectedIndex,
     w.extractedTransactions().length, w.selectedCount(),
     document.querySelector('app-import-wizard .import-button').disabled];
   ```

   **Pass:** one notice, `error`, *The import could not start, so nothing
   was saved. Check your connection and try again.*, up for 7000 ms, the
   two sentences' time; then `'/import/file'`, step 3, three rows and three
   ticked, and **Import 3 Transactions** enabled again (`false`): pressing
   it retries a write that never happened. Past the rules, no record names
   the file:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/imports?pageSize=100" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).documents??[]).map(d=>d.fields.fileName?.stringValue).join("\n")))'
   ```

   **Pass:** no `e2e-94.csv`. The first run listed only `e2e-87-receipt.png`.
   Shot: `94-not-started-en.png`, the notice over Confirm.
2. **Refused after it, in Japanese.** Settings → Profile → **Language** →
   日本語, as journey 93's step 3 does; the language stays on 日本語 until
   journey 96 ends. Load `/import/file`, a full load, which puts
   `createPendingImport` back, and hand it two rows, as `e2e-94b.csv`:

   ```js
   const csv = 'Date,Type,Description,Amount,Currency\n'
     + '2026-03-15,expense,Journey 94b yen row,179.33,JPY\n'
     + '2026-03-15,expense,Journey 94b cent row,4.126,USD\n';
   const dt = new DataTransfer();
   dt.items.add(new File([csv], 'e2e-94b.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   On to Confirm as in step 1, arm the log, and refuse the completion:

   ```js
   ng.getComponent(document.querySelector('app-import-wizard')).importService.importHistoryService
     .completeImport = () => Promise.reject(
       Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
   'refused';
   ```

   Press **2件の取引をインポート** (*Import 2 Transactions*), then read
   `[window.e2eNotices, location.pathname]` as a separate evaluation.
   **Pass:** one notice, `error`,
   *接続が切断されたため、このインポートの記録を完了できませんでした。取引はすでに一覧に入っている可能性があるため、もう一度インポートする前にご確認ください。*,
   up for 7000 ms, and `'/import/history'`. The record opened, the rows were
   written, and the completion was refused: the record is filed failed,
   keeping the code, and the notice reads it the way Import History does.
   Shot: `94-refused-after-rows-ja.png`, the notice over Import History, and
   `94-refused-after-rows-ja-r3.png` in the third run's re-check, taken
   after the notice had gone: it shows the record's card under its
   sentence, and the notice is the one the log read. Then the
   browser's Back. **Pass:** the page before the wizard —
   `/settings` in the first run, where the language was switched — and not
   Confirm. Load `/import/history`, and read the file's card:

   ```js
   const card = [...document.querySelectorAll('.history-item')]
     .find(c => c.textContent.includes('e2e-94b.csv'));
   [card.querySelector('.failure-class')?.textContent.trim() ?? null,
     [...card.querySelectorAll('.errors li')].map(li => li.textContent.trim()),
     [...card.querySelectorAll('mat-chip, .mat-mdc-chip')].map(c => c.textContent.trim()),
     card.querySelector('.stats-grid')];
   ```

   **Pass:** `null`, for a whole import has no failure class (journey 91);
   one error line, the notice's sentence; the chips *失敗* (*Failed*),
   *CSV* and the size, *138 B* in the first run; and `null` again, no
   summary tiles. The card shows only its chips and its sentence: the
   completion that would have written the count and the totals was the
   write refused, so the record holds the zeros it was opened with, and a
   0 there would be a count nothing took. Shot:
   `94-whole-import-card-fixed.png`, the card, from the second run's
   re-check after the fix below. Then each row past the rules:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions?pageSize=300" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const n={};for(const d of JSON.parse(s).documents??[]){const k=d.fields.description?.stringValue??"";if(k.startsWith("Journey 94"))n[k]=(n[k]??0)+1}console.log(n)})'
   # { 'Journey 94b yen row': 1, 'Journey 94b cent row': 1 }
   ```

   **Pass:** those two, once each, and none of step 1's.

   **What the second run found.** The card's tiles read a count of *0*,
   *+$0.00* and *-$0.00*, under the card's own sentence that the
   transactions may already be in the list, though both rows had landed.
   Only `completeImport` writes the counts, and it was the write refused.
   The card now shows no tiles for a whole-import failure, and every other
   card keeps its own (*fix(ui): a whole-import failure shows no figures it
   never counted*). The second run's re-check after the fix read this card
   with only its chips and its sentence, and step 3's `e2e-94c.csv` card,
   completed, with its tiles, a count of *1* and *-$7.50*.
3. **A finished import, then Back.** From `/import/history`, load
   `/import/file`, and hand it one row, as `e2e-94c.csv`:

   ```js
   const csv = 'Date,Type,Description,Amount,Currency\n'
     + '2026-03-16,expense,Journey 94c success row,7.5,USD\n';
   const dt = new DataTransfer();
   dt.items.add(new File([csv], 'e2e-94c.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   On to Confirm, and **1件の取引をインポート**, with nothing replaced.
   **Pass:** `location.pathname + location.search` reads
   `'/transactions?showAll=true'`. Then the browser's Back. **Pass:** Back
   does not land on the wizard: `document.querySelector('app-import-wizard')`
   reads `null`. The finished import replaced the review in the history, so
   Back no longer lands on a wizard whose rows were just written, where a
   second Import would write them again. Where it does land is the page
   before the wizard, which depends on how the wizard's page was reached:
   the first run read `/import/history`, and the second `/settings`.

**What stays in the specs, and why.**

- **The rules' own refusals.** The journey stands in for them.
  `import-wizard.smoke.spec.ts` has the emulator refuse for real: *an
  import the rules refuse before its record opens says nothing was
  written*, and *an import whose completion the rules refuse reads in the
  catalog, lands once, and leaves for its record*.
- **The other refusal before the record**, nobody signed in at Confirm.
  `ai-import.service.spec.ts`: *refuses as not started, naming the sign-in,
  when nobody is signed in*.
- **A navigation that never arrives.** The rows are dropped before the
  wizard leaves, so a failed chunk load still offers no second Import:
  `import-wizard.component.spec.ts`, *drops the submitted rows before it
  leaves, so a second confirm has nothing to write* and *resolves, with the
  rows already dropped, when the navigation fails to load*. A failed
  read-back after the rows landed is held there too: *still reads a failed
  read-back as saved, in neither failure voice*. The success and the
  read-back exits are held the same way, under *when it leaves for the
  transaction list*.
- **A review a door handed over, and the sealed back arrow.** The camera and
  form doors hand the wizard their review in `history.state`, and the venue
  has no AI key, so neither door can be driven here. The wizard spec's *a
  review handed over in history* holds the handoff taken out of the entry
  before the write, on every outcome, and put back after a write that never
  started unless an earlier round reached the record; it also holds the
  import going on when the browser refuses the history write. The
  real-template case *seals the header back arrow while the import is
  written* holds the arrow disabled during the write. The journey presses
  nothing while a write runs.
- **No slot left behind.** `import.importFailed` lost its `{{error}}` slot
  in every language, and `translation-keys.spec.ts`, *lists only optional
  slots that English interpolates*, fails an allow-list entry for a slot
  English no longer has.

**Cleanup.** Each step began on a page load, which put back the method the
step before it replaced, and step 3 replaces none; the reload after the
journey ([the run order](#emulator-journeys)) makes sure none is left for
journey 95. The language stays on 日本語 for journeys 95 and 96, and journey
96 puts it back. The rows of steps 2 and 3 and their records go with the
emulators at the [teardown](#teardown).

Three shots: Confirm after the first refusal, the second refusal's notice
over Import History in Japanese, which the third run takes again, and the
record's card with no figures.

### 95. A cold catalog

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
94 and its reload, in Japanese ([the run order](#emulator-journeys)). A
search, or a Refresh that needs the category catalog, made before the
page's listener has delivered it, now reads the stored categories once,
merged with the built-in ones, where it used to store groups that rolled
nothing up
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
[smart-search.md](smart-search.md)). The history page's Refresh replays a
stored answer with no provider, so it is read there. A real cold window is
too short to press anything in, so the journey empties the signal the
listener filled, from the console: state only, diagnostic-grade, and
recorded as such. The unit spec and the smoke own the cold window itself.

1. **A stored answer with a child among its groups.** Journey 92's step 4
   record, under its own id and question, with stale groups led by
   Electricity (`bills_electricity`), a built-in child of Bills &
   Utilities, written past the rules:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const now = new Date(), y = now.getFullYear(), m = now.getMonth();
   const day = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() });
   const group = id => ({ mapValue: { fields: { categoryId: s(id), total: n(1) } } });
   const fields = { userId: s(uid), schemaVersion: n(2), kind: s("aggregate"),
     query: s("e2e-95 top 3 expense categories this month"), operation: s("topCategories"), limit: n(3),
     scope: { mapValue: { fields: { type: s("expense"), startDate: s(day(new Date(y, m, 1))),
       endDate: s(day(new Date(y, m + 1, 0))) } } },
     baseCurrency: s("USD"), currency: s("USD"), value: n(0), transactionCount: n(0),
     groups: { arrayValue: { values: ["bills_electricity", "pets", "gifts"].map(group) } },
     pinned: { booleanValue: false }, computedAt: t(now), lastUsedAt: t(now) };
   const res = await fetch(`${FS}/users/${uid}/searchAnswers/e2e-95-cold`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

2. **The catalog emptied, then Refresh.** Load `/search-history` directly,
   and press the record's question, *e2e-95 top 3 expense categories this
   month*, to expand it. Arm the notice log on `app-search-answer-history`
   ([In a hidden pane](#in-a-hidden-pane)). Then count the catalog reads,
   empty the signal and press **更新** (*Refresh*), in one evaluation:

   ```js
   const catalog = ng.getComponent(document.querySelector('app-search-answer-history')).categoryService;
   window.e2eCatalogReads = 0;
   const exportAll = catalog.exportAll.bind(catalog);
   catalog.exportAll = () => { window.e2eCatalogReads++; return exportAll(); };
   const before = catalog.categories().length;
   catalog.categories.set([]);
   document.querySelector('app-search-answer-history .history-refresh').click();
   before;
   ```

   It reads the size the listener had delivered, 133 in the first run.
   Then, as a separate evaluation:

   ```js
   [window.e2eCatalogReads, window.e2eNotices,
     ng.getComponent(document.querySelector('app-search-answer-history')).categoryService.categories().length];
   ```

   **Pass:** `1`, one notice, `success`, *回答を更新しました* (*Answer
   updated*), and `0`: the Refresh read the stored categories once, and
   wrote nothing into the signal, which the listener owns. The expanded
   card then names each group *不明* (*Unknown*). That every group falls
   back is by design: the card names them from that signal, which the poke
   emptied, so no id in it can be named, and they come right with the
   listener's next snapshot, which the next page load brings. The fallback
   reads in the reader's language, and the stored record holds the right
   ids and totals, which step 3 reads. Shot: `95-cold-refresh.png`, the
   expanded card, and `95-cold-refresh-unknown-ja.png` in the third run's
   re-check. `categoryService` is private, TypeScript's word, which the
   running page does not enforce, as journey 14 says.

   **What the second run found.** Its shot named every group *Other*, in
   English, on a page in Japanese. The answer card, the search dialog's
   chips and the insight chips each fell back to a literal English *Other*
   for a category id the catalog could not name
   ([ADR 0036](ADR/0036-a-user-facing-string-lives-in-the-catalog.md)): the
   groups falling back was by design, but not their language. *fix(ui): a
   category the catalog cannot name reads Unknown in the reader's language*
   gives the three one rule in core, `categoryDisplayName` in
   `core/utils/category-display.utils.ts`, which the transaction list's
   `CategoryHelperService` reads as well. It names such an id with the
   catalog's `common.unknownCategory`, *不明* here, and never with
   `categories.other`, whose *その他* is also the name of the real catch-all
   ([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)'s
   *What the browser runs found*). The third run re-checked this step in
   Japanese: one catalog read, the notice, `0`, and each of the card's
   three groups named *不明*.
3. **What it stored.** The groups, past the rules:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/searchAnswers/e2e-95-cold" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).fields.groups.arrayValue.values.map(v=>{const f=v.mapValue.fields;return f.categoryId.stringValue+" "+(f.total.doubleValue??f.total.integerValue)}).join(", ")))'
   # first run: bills 2306.3, food 64.2, shopping 42.75
   ```

   **Pass:** `bills` first, equal to the rent's 2200, plus journey 90's two
   $5 rows dated this month, plus the Electric bill's 96.30, the built-in
   child rolled into its parent from a catalog no page had published; and
   no `bills_electricity` group. Journey 90's step 3 dates its two rows in
   the month before when the run falls before the 5th, and this journey's
   scope is the calendar month, so those rows count only from the 5th on:
   the figure is that sum, not a constant. Journey 93's rule, resumed only
   after its repair moved the pointer past now, adds nothing. The first run,
   on the 12th, read exactly the line above, 2306.3 for `bills`. It had run
   neither journey 88's step 1 nor journey 92, whose rows put
   `gifts 150, pets 150` after `bills` instead, as journey 92's step 4
   reads. Without the cold read Electricity would stand apart from its
   parent, and `bills` would read 2210, the figure journey 92's first run
   stored before the history page loaded a catalog. The third run, on a
   fresh seed where no page had claimed the rent and journeys 90 and 92 had
   not run, read `bills 96.3, food 64.2, shopping 42.75`: the Electric bill
   alone, rolled into its parent.

**What stays in the specs, and why.**

- **The cold window itself**, on a real first load.
  `nl-search.service.spec.ts`, under *category catalog*, *when no page has
  warmed the signal*: *rolls a built-in child into its parent in a
  topCategories replay*, *reads the catalog once for an aggregate search,
  for the context and the answer*, and *does not read the catalog for a sum
  that names no category and no text*. `nl-search.service.smoke.spec.ts`,
  *from a cold category catalog*: *rolls a built-in child and a stored
  custom child into their parent*.
- **An offline Refresh over a cold catalog**, which fails with the
  refresh-failed notice and leaves the stored answer as it was while the
  signal is still empty: *rejects a topCategories replay when the catalog
  cannot be read*. A search keeps its keyword fallback: *falls back to
  keywords, before the model is asked, when the catalog cannot be read*.
  Once the SDK reports offline the listener can publish the built-ins
  alone, and the Refresh answers from them (ADR 0178's Known gaps).
- **A warm catalog is never read again**: *never reads the collection for
  a search* and *never reads the collection for a replay*.
- **The name a category id reads under**: a known id its translated name,
  and an id the catalog lacks, or a category with no name,
  `common.unknownCategory`. `category-display.utils.spec.ts` holds each,
  and the answer card's, the search dialog's and the insight chips' specs
  expect the key for an id the catalog lacks.

**Cleanup.** A page load refills the signal from the listener and puts
`exportAll` back, and journey 96's first step is that load: `/ai`, loaded
directly. The record goes with the emulators at the [teardown](#teardown).

One shot: the refreshed answer's card, which the third run takes again.

### 96. The Claude list

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
95, still in Japanese ([the run order](#emulator-journeys)). The Claude
list now offers Claude Sonnet 5.5, after Claude Sonnet 5 (Recommended), and
each provider's ids carry the day its vendor's pages were read
([ADR 0177](ADR/0177-the-catalog-dates-its-vendors-and-adds-only-what-is-no-worse-than-the-default.md),
[ai-models.md](ai-models.md)). The venue holds no key, and no key is ever
sent to a vendor from it, so the Claude card shows no model select. The
journey sets the Claude service's availability from the console instead:
no client is built and no request is made. State only, diagnostic-grade,
and recorded as such.

1. **The list.** Load `/ai` directly, a full load, not a router link:
   journey 95 left the category signal emptied and `exportAll` wrapped, and
   only a page load puts them back. Then:

   ```js
   ng.getComponent(document.querySelector('app-ai-settings-page'))
     .cloudLLMProvider.claudeService.available.set(true);
   'set';
   ```

   `cloudLLMProvider` and `claudeService` are private and `available`
   protected, TypeScript's words, which the running page does not enforce.
   Flush the page ([In a hidden pane](#in-a-hidden-pane)). **Pass:** the
   Anthropic Claude card shows a **Claude モデル** (*Claude model*) select
   reading *Claude Sonnet 5 (Recommended)*, its label naming the provider
   since
   [ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md).
   Open it by its trigger, then:

   ```js
   [...document.querySelectorAll('.cdk-overlay-pane mat-option')].map(o => o.textContent.trim());
   ```

   **Pass:** `['Claude Sonnet 5 (Recommended)', 'Claude Sonnet 5.5',
   'Claude Haiku 4.5', 'Claude Opus 4.8']`: Sonnet 5.5 is offered, and one
   name, the default's, says *(Recommended)*. The names are the catalog's,
   in every language. Close the panel. Shot: `96-claude-list.png`, the open
   panel.
2. **One switch stores every id.** First,
   `localStorage.getItem('homeaccount_ai_preferences')`. **Pass:** `null`,
   on an origin the pre-flight cleaned and nothing since has written; were
   it not, note the value to put back. Then the **オンライン時に自動同期**
   (*Auto-sync when online*) switch on the **オフラインキュー** (*Offline
   Queue*) card, once, and:

   ```js
   JSON.parse(localStorage.getItem('homeaccount_ai_preferences'));
   ```

   **Pass:** `{ autoSync: false, textModel: 'gemini-3.5-flash-lite',
   visionModel: 'gemini-3.5-flash-lite', openaiModel: 'gpt-5.4-mini',
   claudeModel: 'claude-sonnet-5', schemaVersion: 1 }`. One change of one
   setting stored the whole blob, every model id and the stamp, so from
   then on the stored ids outrank any default a later build moves
   ([How a default reaches a request](ai-models.md#how-a-default-reaches-a-request)).
   Press the switch again, remove the blob,
   `localStorage.removeItem('homeaccount_ai_preferences')`, and read it back
   `null`.
3. **No vendor.**

   ```js
   performance.getEntriesByType('resource').map(e => e.name)
     .filter(name => /anthropic|openai\.com|generativelanguage/.test(name));
   ```

   **Pass:** `[]`. The page's own resource list keeps cross-origin
   requests too, where a pane's network log may keep only same-origin ones
   ([Panes and viewports](#panes-and-viewports)). Nothing could have gone,
   since the signal built no client; the check is that the poke itself
   sent nothing. Then **Language** → **English**, as journey 93's step 3
   does, which ends the Japanese journey 94 began.

**What stays in the specs, and why.**

- **A Claude answer**, which needs a key. `claude.service.spec.ts`, under
  *reads past a reasoning block*, hands the transport each shape a
  reasoning model answers in. `cloud-llm-provider.smoke.spec.ts`, under
  *model catalog sweep*, arms each provider with a hand-made client and
  reads the request each catalog id would send: *sends every Claude id as
  its own model, with temperature only where the catalog accepts it*. A
  keyed probe run is #468's, and still owed (ADR 0177's Known gaps).
- **The flag.** `ai-models.spec.ts`: *offers the current Sonnet without a
  sampling flag*.
- **Every setting, not one.** The journey changes auto sync.
  `ai-strategy.service.spec.ts`, *stores the whole blob, every model id
  included, on the first change of any one setting*, holds the rest.

**Cleanup.** The switch is back and the blob gone (step 2), and the
language is back on English (step 3). The availability signal goes with the
page on its next load.

One shot: the open list.

### 97. The page's own sign-out during a bring-up

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
96, in English ([the run order](#emulator-journeys)). A provider arm now
applies only if nothing superseded it since it started. Each provider counts
its arms and the façade counts its bring-ups, and the sign-out's reset moves
both, so a bring-up still in flight for the departing account arms nothing
once the reset lands
([ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md),
[auth.md](auth.md#the-ai-providers-across-an-account-change)). The venue
holds no key, and no key is ever sent to a vendor from it, so the journey
holds a bring-up in the page: the key read is patched to answer a fake key,
and OpenAI's SDK import is replaced by an in-page module with no transport,
behind a gate the run opens. The fake key never leaves the page. State only,
diagnostic-grade, and recorded as such; the sign-out is the page's own, a
real click.

1. **A bring-up held at OpenAI's import.** Load `/ai` directly, then:

   ```js
   const page = ng.getComponent(document.querySelector('app-ai-settings-page'));
   window.__f = page.cloudLLMProvider;
   window.__s = page.strategyService;
   window.__loads97 = 0;
   let open;
   window.__gate97 = new Promise(resolve => { open = resolve; });
   window.__release97 = () => open({ default: class {
     constructor(o) { window.__armed97 = true; this.apiKey = o.apiKey; } } });
   __f.providerKeys.resolve = () => Promise.resolve({ openai: 'e2e-97-not-a-key' });
   __f.openaiService.loadSdk = () => { window.__loads97++; return window.__gate97; };
   __s.providersInitializedFor();
   ```

   It reads `'<alex-uid>:true'`: the page's own bring-up has run. The façade
   and the strategy are kept on `window` because Sign Out unmounts the page
   they were reached from. `cloudLLMProvider`, `strategyService`,
   `providerKeys`, `openaiService`, its `client` and
   `providersInitializedFor` are private, and `loadSdk` protected,
   TypeScript's words, which the running page does not enforce, as journey
   14 says. Then, as a separate evaluation:

   ```js
   window.dispatchEvent(new Event('offline'));
   void __s.cloudProvidersReady();
   for (let i = 0; i < 20; i++) await Promise.resolve();
   [window.__loads97, __s.providersInitializedFor()];
   ```

   **Pass:** at least one load, and `'<alex-uid>:false'`: a bring-up for
   the offline attempt read the patched key, cleared Gemini, for which the
   patched read answers no key, and is parked in OpenAI's import. The
   device goes offline because a bring-up runs once per account and
   connectivity state, and the online one has run. `cloudProvidersReady()`
   is started by hand because it starts the bring-up for the new state
   itself, through `bringUpFor`, before its first await; the effect would
   start the same bring-up only on the tick after the change, which a
   hidden pane throttles. Both runs read 1 here, and 2 after step 2's Sign
   Out. The second run traced the second load, with a stack taken on
   `reinitialize` and `loadSdk`, and it starts before Sign Out, at the
   first interaction after this step, opening the user menu: the attempt
   reads `'<alex-uid>:true'` there, and `isOnline()` is back to `true`.
   That the hidden pane's page turning visible is what does it is read from
   the code, not from the trace: `PwaService`'s `visibilitychange` re-check
   (`initializeListeners` in `pwa.service.ts`) puts the device back online,
   and the strategy's effect brings up the online attempt. That bring-up's
   `reinitialize` carries the patched key, so a second arm parks at the same
   gate. The sign-out's reset, `reinitialize(undefined)`, supersedes both,
   and the Pass reads the same for one load or two.
2. **The page's own sign-out.** The header's user menu → **Sign Out**
   (`logout()` in `header.component.ts`). **Pass:** `location.pathname` reads
   `'/login'` and `window.__f` is still defined: the page awaited its
   sign-out and navigated, and reloaded nothing. Then read, in separate
   evaluations, until it holds:

   ```js
   __s.providersInitializedFor() === null;
   ```

   Only the strategy's sign-out branch sets it to `null`, right after it
   starts the reset (`this.providersInitializedFor.set(null)` after
   `this.cloudLLMProvider.resetProviders()` in `ai-strategy.service.ts`),
   and the reset moves the façade's count and supersedes OpenAI's and
   Claude's arms before its first await. A rendered `/login` proves nothing:
   the router has moved, but a root effect runs only on a tick, and the
   strategy's has not had one yet.
3. **Released after the reset.** Only once step 2's read holds:

   ```js
   window.__release97();
   for (let i = 0; i < 20; i++) await Promise.resolve();
   [__f.providerStatus(), __f.openaiService.client, window.__armed97 === undefined];
   ```

   **Pass:** `[{ gemini: false, openai: false, claude: false }, null,
   true]`. Every provider is down, OpenAI's client is null, and the fake
   module's constructor never ran: the superseded arm built nothing, not
   even a client for the reset to clear. The flag is compared in the page,
   strictly, because a console tool hands `undefined` back as `null`.
   Releasing before step 2's read holds proves nothing. The import then
   lands before the reset, the reset clears what it built, and the
   providers read down on `b8d400ac`, before the fix, too. Then the page's
   own resource list:

   ```js
   performance.getEntriesByType('resource').map(e => e.name)
     .filter(name => /anthropic|openai\.com|generativelanguage/.test(name));
   ```

   **Pass:** `[]`, as journey 96's step 3 reads it. The fake module has no
   transport, so nothing could have gone; the check is that nothing did.
   Shot: `97-signed-out.png`, the sign-in screen the page's own Sign Out
   landed on.
4. **Back as Alex.** Write Alex's record into local storage, the swap in
   [Signing in a seeded account](#signing-in-a-seeded-account), and
   reload. The load signs him in, puts the device back online, and drops
   the patched read, the fake module, its gate and the flags with the page.
   His welcome was skipped when he first signed in, so none opens.

**What stays in the specs, and why.**

- **The race itself, across two accounts.**
  [ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md)'s
  Known gaps give the reason a run does not drive it, *The browser run does
  not drive a sign-in during a held import*. In a pane, where this journey
  runs, the app's sign-in popup takes the app's own tab like any load ([A
  pane opens no popup](#panes-and-viewports)), and a load discards the
  in-page fake SDK, its held gate and the `window` flag the Pass reads. In a
  full desktop window the popup could sign the next account in without a
  load, but that account's own bring-up would read the same patched key
  through the same gate and set the flag itself. So this journey shows the
  departing half alone. `cloud-llm-provider.smoke.spec.ts`, under *cloud LLM
  providers across an account switch*, signs two anonymous accounts in and
  out against the emulators, whose keys the emulator really stores: *arms
  nothing on the departing account's key once the next account is signed in*
  holds the departing bring-up in OpenAI's real import, and *starts no
  further arm on the departing account's keys once its Gemini import lands*
  holds it in Gemini's, with OpenAI still to arm.
- **Each guard alone.** Each provider's spec, under *an arm superseded
  while its SDK loads*; the façade's *a bring-up superseded by a reset or a
  newer bring-up*, over spied providers, and *CloudLLMProviderService over
  the real providers*, over fake modules behind one gate; and
  `provider-key.service.spec.ts`, *a read or write that lands after an
  account change*. Claude's checks have no smoke (ADR 0179's Known gaps).

**Cleanup.** Step 4's load drops everything the journey put on the page,
and the record it writes is Alex's own, as the pre-flight's was.

One shot: the sign-in screen after the page's own Sign Out.

### 98. An unknown category in Japanese

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
97 ([the run order](#emulator-journeys)). A category the catalog cannot
name now reads `common.unknownCategory`, 不明 in Japanese, on every screen a
reader meets it and in every export, where five screens and the exports
wrote a literal *Unknown*
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md),
[i18n.md](i18n.md), [csv-format.md](csv-format.md), [data.md](data.md)).
The journey writes an expense and a rule in a category no catalog holds,
and reads each surface in Japanese. The words a row stores, such as a
description a parse wrote as *Unknown*, stay as stored, by the owner's
decision (ADR 0180), and nothing here reads them.

1. **A category no catalog holds, past the rules.** An expense this month,
   $5,000, above every category's month total so that it leads each list,
   and an active monthly rule, both in `e2e-98-gone`, an id no catalog
   holds:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const now = new Date(), at = new Date(now.getFullYear(), now.getMonth(), 1, 12);
   const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() }), b = v => ({ booleanValue: v });
   const put = (path, fields) => fetch(`${FS}/users/${uid}/${path}`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) }).then(r => r.status);
   console.log("transactions/e2e-98-gone", await put("transactions/e2e-98-gone", { userId: s(uid),
     type: s("expense"), amount: n(5000), currency: s("USD"), amountInBaseCurrency: n(5000),
     exchangeRate: n(1), categoryId: s("e2e-98-gone"), description: s("e2e-98-gone"),
     date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: b(false) }));
   console.log("recurring/r-98-gone", await put("recurring/r-98-gone", { userId: s(uid),
     name: s("r-98-gone"), type: s("expense"), amount: n(5), currency: s("USD"),
     categoryId: s("e2e-98-gone"), description: s("r-98-gone"),
     frequency: { mapValue: { fields: { type: s("monthly"), interval: n(1), dayOfMonth: n(1) } } },
     startDate: t(next), nextOccurrence: t(next), isActive: b(true),
     createdAt: t(now), updatedAt: t(now) }), next.toISOString());' "$FS" <alex-uid>
   # transactions/e2e-98-gone 200
   # recurring/r-98-gone 200 <midnight UTC on the 1st of next month>
   ```

   The rule starts and points at midnight UTC on the 1st of next month, and
   that is the point of it. Step 2 loads the dashboard, whose catch-up
   (`this.recurringService.catchUpRecurringTransactions()` in
   `dashboard.component.ts`) posts every occurrence of an active rule
   that has come due. A rule seeded the way journey 93 seeds its own, on a
   5th already past, would post a row in the orphan category on that load,
   and the journey would be reading a row it did not write. A pointer in
   the future posts nothing, and the Recurring tab lists the rule all the
   same, which is what step 3 reads. The pointer is an instant, so it stays
   ahead of now until the month turns in UTC, wherever the browser is.
2. **In Japanese, the dashboard.** Settings → Profile → **Language** →
   日本語, as journey 93's step 3 does; the language stays on 日本語 until
   journey 99's step 5. Load `/dashboard`, flush it
   ([In a hidden pane](#in-a-hidden-pane)), then read the Spending by
   Category legend's first row:

   ```js
   const first = document.querySelector('app-dashboard app-spending-chart .legend-item');
   [first.querySelector('.legend-name').textContent.trim(), first.getAttribute('aria-label')];
   ```

   **Pass:** `'不明'`, and a name that opens *不明の取引を表示*
   (`dashboard.viewCategoryTransactions`, *View 不明 transactions*), then
   the amount and the share. Shot: `98-legend-unknown-ja.png`.
3. **The Recurring tab.** Load `/budgets?tab=recurring`, flush it, then:

   ```js
   [...document.querySelectorAll('app-recurring-transactions .recurring-card')]
     .find(card => card.querySelector('.recurring-name').textContent.trim() === 'r-98-gone')
     .querySelector('.recurring-category').textContent.trim();
   ```

   **Pass:** `'不明'`. The rule is read here, not on the Insights tab's
   recurring list, which shows no category name. Shot:
   `98-recurring-unknown-ja.png`.
4. **Both report tabs.** Load `/reports?tab=analysis`, flush it, and read
   `document.querySelector('app-spending-analysis .category-item .category-name').textContent.trim()`.
   **Pass:** `'不明'`, first among **支出分析**'s (*Spending Analysis*'s)
   top categories. Then load `/reports?tab=categories`, **カテゴリ別内訳**
   (*Category Breakdown*), flush it, and:

   ```js
   [document.querySelector('app-category-breakdown .category-header .category-name').textContent.trim(),
     document.querySelector('app-category-breakdown app-spending-chart .legend-name').textContent.trim()];
   ```

   **Pass:** `['不明 (1)', '不明']`: the first panel names it, with its one
   row, and so does the donut's legend, which the dashboard's chart draws.
   Shot: `98-breakdown-unknown-ja.png`.
5. **The three CSVs from Reports.** Keep each file the page saves, in the
   page, by standing in for the save picker that
   `ExportService.downloadBlobWithPicker` asks first:

   ```js
   window.e2eFiles = [];
   window.showSaveFilePicker = async ({ suggestedName }) => ({
     createWritable: async () => ({
       write: async blob => { window.e2eFiles.push([suggestedName, await blob.text()]); },
       close: async () => {},
     }),
   });
   'stubbed';
   ```

   The service takes the picker whenever the window has one, so nothing
   reaches a download; a browser with no picker would fall back to a link,
   which `URL.createObjectURL` and `HTMLAnchorElement.prototype.click` would
   then have to be stubbed for instead. Then **エクスポート** (*Export*),
   three times, each through the dialog's own **エクスポート**: CSV as it
   opens, with **詳細情報を含める（メモ、タグ）** (*Include detailed
   information (notes, tags)*) ticked, for the detailed file; CSV with it
   unticked, for the summary; and the second CSV option,
   *カテゴリ別の合計をスプレッドシート形式で* (*Totals per category as a
   spreadsheet*), for the category summary. The dialog closes after each.
   Then:

   ```js
   window.e2eFiles.map(([name, text]) => [name, text.split('\n').filter(line => line.includes('不明')).length]);
   ```

   **Pass:** three files, `transactions-<today>.csv` twice and
   `category-summary-<today>.csv`, each with one line reading 不明, the
   orphan's: every other row names its own category. Export through the
   dialog's button, or its `export()`, and never `exportCSV()` or
   `exportCategorySummaryCSV()` alone: each file's date comes from
   `export()`, and the first run, calling them straight, got
   `transactions-undefined.csv` twice and `category-summary-undefined.csv`,
   the bypass's doing and not a defect. The second run, through the
   dialog, read the three files dated `2026-10-19`, one 不明 line each.
6. **The data page's CSV, and back through its preview.** Load `/data`
   directly, a full load, so that no other page has loaded the catalog
   before it, as when the defect below showed. Stand in for the picker
   again, as in step 5 (the load dropped it), and read what the page
   loaded:

   ```js
   ng.getComponent(document.querySelector('app-data-management')).categoryService.categories().length;
   ```

   It reads the catalog's size, 133 in the first run's re-check.
   `categoryService` is private, TypeScript's word, which the running page
   does not enforce. Then **取引CSV** (*Transactions CSV*), and:

   ```js
   const [name, text] = window.e2eFiles.at(-1);
   const rows = text.trim().split('\n').slice(1);
   [name, rows.length, rows.filter(row => row.includes('不明')).map(row => row.slice(0, 60))];
   ```

   **Pass:** every row of the account, and one line reading 不明, the line
   of `e2e-98-gone`: each other row names its own category. Hand the same
   text back to the data page's hidden input, as journey 53 does its file:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File([window.e2eFiles.at(-1)[1]], 'e2e-98.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-data-management input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   Then, as a separate evaluation:

   ```js
   const dm = ng.getComponent(document.querySelector('app-data-management'));
   [dm.importedTransactions().length, dm.unmatchedCategoryCount(),
     document.querySelector('app-data-management .unmatched-categories')?.textContent.trim() ?? null];
   ```

   **Pass:** the file's row count, `1`, and
   *カテゴリを特定できなかった1件の取引はデフォルトのカテゴリになります*: the
   orphan's row, whose 不明 names no category in any shipped language, is
   bound for the expense catch-all, and every other row is matched.
   **キャンセル** (*Cancel*): nothing is imported. Shot:
   `98-csv-preview-ja.png`, the preview before the Cancel.

   **What the first run found.** `/data` never loaded the category catalog.
   Opened first, it read an empty one, so its CSV named every row's
   category 不明 (*Unknown* before this branch), and handed back, its
   preview counted all 60 rows unmatched, each bound for its type's
   catch-all. *fix: the data page loads the category catalog its CSV export
   and import read* subscribes when the page opens, as the reports page does
   (`categoriesSub`, taken in `ngOnInit` and released in `ngOnDestroy` of
   `reports.component.ts`; ADR 0180's *What the browser runs
   found*). The re-check after the fix read 133 categories on the page, a
   CSV naming each row's own category, and a preview of 59 rows, `0`
   unmatched. The orphan was gone by then — the file held one row fewer,
   and none read 不明 — so the `1` above, the orphan's row on the fixed
   tree, was left to the second run, which read the catalog at 133 again
   and the preview as `[60, 1,
   'カテゴリを特定できなかった1件の取引はデフォルトのカテゴリになります']`.

   **What the second run found.** The preview held each row's date in a
   90px box, and a Japanese medium date, 2026年10月17日, broke before its 日
   onto a second line in every row; the English dates fitted. *fix(ui): an
   import preview date stays on one line in every language* sizes the box
   in em and keeps the date on one line, and lets the row wrap rather than
   squeeze its description (ADR 0180's *What the browser runs found*).
7. **Cleanup, past the rules.** Delete both seeds, then list the rows the
   rule posted, with the `recurringId` filter journey 89 lists postings by,
   count them, and delete each one:

   ```bash
   for p in transactions/e2e-98-gone recurring/r-98-gone; do
     curl -s -o /dev/null -w "$p %{http_code}\n" -X DELETE -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/$p"
   done
   posted() {
     curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions?pageSize=300" |
       node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>(JSON.parse(s).documents??[]).filter(d=>d.fields.recurringId?.stringValue==="r-98-gone").forEach(d=>console.log(d.name)))'
   }
   echo "posted: $(posted | grep -c .)"
   for name in $(posted); do
     curl -s -o /dev/null -w "${name##*/} %{http_code}\n" -X DELETE -H 'Authorization: Bearer owner' "http://127.0.0.1:8080/v1/$name"
   done
   echo "left: $(posted | grep -c .)"
   # transactions/e2e-98-gone 200
   # recurring/r-98-gone 200
   # posted: 0
   # left: 0
   ```

   **Pass:** both deleted, `posted: 0` and `left: 0`. A posted row means a
   catch-up posted the rule, which step 1's pointer exists to prevent: a
   finding. The loop deletes each one, under the full name the listing
   gives it (hence the emulator's `/v1/` and not `$FS`), and the second
   count reads `0`, so no later journey, and no re-run of this one, reads
   a row in the orphan category it did not write. The second run read none
   posted.

**What stays in the specs, and why.**

- **The import's category chip and the insight surfaces**, which the run
  does not drive: the chip stands on a review card, and the insights read
  closed months. Their specs expect the key for an id the catalog lacks:
  `category-suggestion.component.spec.ts`, *names a category the catalog
  lacks in the reader's language*; `insight-card.component.spec.ts`, *names
  a category the catalog lacks in the reader's language, not by its id*;
  and `snapshot-compare.component.spec.ts`, *names a moved category the
  catalog lacks in the reader's language, not by its id*.
- **The PDFs.** The category-summary PDF and the report PDF name a category
  through the same `getCategoryName` as the CSVs, but their text is drawn,
  and neither a step nor a spec reads it. `export.service.spec.ts` holds
  the CSVs: *names a missing category in the reader's language*, in the
  detailed and the summary format, and *names a category the account no
  longer has in the reader's language* for the category summary.
- **Every screen, by key.** Each site's spec maps `common.unknownCategory`
  to 不明 and fails on the literal, and the two report specs render the real
  template with a marking stub that shows a second translation (ADR 0180).
  The walkthrough smoke, `app.smoke.spec.ts`, reads the dashboard legend's
  key for an expense in a category no catalog holds. `i18n:check`'s fifth
  scan fails an English *Unknown* or *Other* a reader would see.
- **The round trip's rule.** `categorization.utils.spec.ts`, *refuses the
  unknown-category word of every shipped language, over the built-in
  catalog, both ways*. The data page's own catalog:
  `data-management.component.spec.ts`, *the category catalog*, and
  `csv-round-trip.smoke.spec.ts`, *names each row's category in the
  transactions CSV from the catalog the page loads itself*, which fails on
  the emulators with the page's subscription taken out.

**Cleanup.** Step 7. The language stays on 日本語 for journey 99, which puts
it back. The files lived in the page only and went with its next load.

Four shots: the dashboard's legend, the Recurring tab, Category Breakdown,
and the data page's preview, each in Japanese.

### 99. A key saved while Sync Now drains

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
98, still in Japanese ([the run order](#emulator-journeys)). The queue is
empty: journey 89's cleanup took journey 90's entry. A key saved on the AI
page now goes through the strategy, which makes the save the bring-up the
queue's wait joins before its first await. So a press of **Sync Now**
during the save waits for it, where the drain used to send the photo to a
provider the key had not reached, and a refused save says so in a sentence
of its own
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md),
[receipt-import.md](receipt-import.md), [ai-models.md](ai-models.md)). The
venue holds no key, and none is typed: the save is an empty one, held in
the page by a wrapper the run releases, and the drain fails for want of a
provider, as journey 87's does. The wrappers are state only,
diagnostic-grade, and recorded as such; each press of Sync Now is a real
click.

1. **A scan queued.** Journey 87's step 4 on `/import/file`, with the image
   named `e2e-99-receipt.png`: offline, **レシート** (*Receipt*), **AIで処理**
   (*Process with AI*), the offline card. Then load `/ai` directly. The load
   starts online, and nothing drains at boot. Then:

   ```js
   const queue = ng.getComponent(document.querySelector('app-ai-settings-page')).offlineQueue;
   const entries = await queue.getPendingImages();
   sessionStorage.setItem('e2e.99.id', entries[0]?.id ?? '');
   entries.map(i => ({ id: i.id, status: i.status, retryCount: i.retryCount, lastError: i.lastError }));
   ```

   **Pass:** one entry, `'pending'`, `retryCount` 0, no `lastError`. The one
   entry holds only if the queue was empty before the step, which it is once
   the run order's Clear Queue (its item 3) and journey 89's cleanup have
   run. A run that skipped them clears the queue first on `/ai`: the second
   run's order left journey 87's failed entry queued, and it cleared that
   before this step. The entry's id is kept for the reads below, which go
   through `peekQueuedImage(id)`: `getPendingImages()` lists only pending
   and failed entries, and this one spends step 2 `processing`.
   `offlineQueue` is private, TypeScript's word, which the running page
   does not enforce.
2. **The save held, then Sync Now.** Hold the key store's write:

   ```js
   const page = ng.getComponent(document.querySelector('app-ai-settings-page'));
   const keys = page.providerKeys, setKey = keys.setKey.bind(keys);
   let open;
   const gate = new Promise(resolve => { open = resolve; });
   window.__release99 = () => open();
   keys.setKey = (...args) => gate.then(() => setKey(...args));
   page.keysLoaded();
   ```

   It reads `true`: the page has read the keys, so a blur saves. Then
   focus the Gemini card's empty **Gemini APIキー** (*Gemini API key*) field
   and Tab out of it, an empty save with no key typed; with the pane
   hidden, dispatch its blur instead,
   `document.querySelector('app-ai-settings-page input[placeholder="AIza..."]').dispatchEvent(new FocusEvent('blur'))`.
   Press **今すぐ同期** (*Sync Now*): it stays enabled during a save, on
   purpose (ADR 0180), so the press lands. Start a readiness probe beside
   the drain's own wait:

   ```js
   window.__ready99 = 'pending';
   ng.getComponent(document.querySelector('app-ai-settings-page')).strategyService
     .cloudProvidersReady().then(ready => { window.__ready99 = ready; });
   'probing';
   ```

   Then read, in separate evaluations until it stops changing:

   ```js
   const queue = ng.getComponent(document.querySelector('app-ai-settings-page')).offlineQueue;
   const entry = await queue.peekQueuedImage(sessionStorage.getItem('e2e.99.id'));
   [entry.status, entry.retryCount, entry.lastError ?? null, window.__ready99];
   ```

   **Pass:** `['processing', 0, null, 'pending']`. The drain marked the
   entry and handed it on, and its wait holds the photo, as it holds the
   probe, behind the save. The first run read this once, a few seconds
   after the press, and then released the save. The second run read it
   twice, eight seconds apart (08:40:03 and 08:40:11), unchanged, before
   its release. Before the fix the drain's wait did not follow a save, and
   the entry failed, its retry spent, while the save was still out
   (ADR 0180's *Context*).
3. **Released.** `window.__release99()`, then step 2's read again, in
   separate evaluations until it stops changing. **Pass:** `['failed', 1,
   'AI_CLOUD_UNAVAILABLE', true]`, and only after the release. The write
   landed, the bring-up after it found no key, and the drain failed as
   journey 87's step 5 does, with one retry spent; the probe answered
   `true`, online and signed in, with nothing up. Then load
   `/import/history`, and read the file's card:

   ```js
   const card = [...document.querySelectorAll('.history-item')]
     .find(c => c.textContent.includes('e2e-99-receipt.png'));
   [card.querySelector('.failure-class').textContent.trim(),
     [...card.querySelectorAll('mat-chip, .mat-mdc-chip')].map(c => c.textContent.trim())];
   ```

   **Pass:** *AIプロバイダー未設定* (*No AI provider configured*,
   `import.failureNoProvider`), and the chips *失敗* (*Failed*), *レシート*
   (*Receipt*) and the size, with no *Cloud* chip: the drain failed online
   with no provider, and was filed `no_provider`, as journey 88's step 2
   reads journey 87's. Shot: `99-history-no-provider-ja.png`.
4. **Sync Now pressed twice.** Load `/ai`. The entry is failed and still
   counted, so **今すぐ同期** is enabled. Arm the notice log on
   `app-ai-settings-page` ([In a hidden pane](#in-a-hidden-pane)), and
   press it with one double click: two presses before the render that
   disables the button. A second, separate click would find it disabled
   already. Then read `window.e2eNotices` and step 2's read, in separate
   evaluations until they stop changing. **Pass:** one notice, `success`,
   *キューの同期が完了しました* (*Queue synced successfully*), and the entry
   `failed` with `retryCount` 2: one sync, one retry.

   **What the first run found.** The first run met this before it reached
   this journey, in its sweep of `/ai`, on journey 87's failed entry before
   its Clear Queue took it: the double press raised the notice twice for one
   sync. The second press reached the page's `syncQueue` while the first
   sync ran, the service answered it at once with nothing synced, and the
   page reported that as a sync too; the entry, journey 87's in that run,
   spent one retry. *fix(ui): Sync Now cannot be pressed twice into one
   sync* disables the button while a sync runs and returns early from the
   page's `syncQueue` while one does, since a second press can land before
   the render that disables the button (ADR 0180's *What the browser runs
   found*). The re-check's double press, on this journey's failed entry, ran
   one sync and raised one notice. The second run's double press here read
   one notice, *キューの同期が完了しました*, and the entry `failed` with
   `retryCount` 2: the fix holds.
5. **A refused save, in Japanese and in English.** Load `/ai`, arm the
   notice log, and note the console's `error`-level count. Hold a write the
   run then refuses:

   ```js
   const keys = ng.getComponent(document.querySelector('app-ai-settings-page')).providerKeys;
   let refuse;
   const held = new Promise((resolve, reject) => { refuse = reject; });
   window.__refuse99 = () => refuse(Object.assign(new Error('Missing or insufficient permissions.'),
     { code: 'permission-denied' }));
   keys.setKey = () => held;
   'held';
   ```

   Once `keysLoaded()` reads `true`, blur the empty Gemini field as in step
   2, then `window.__refuse99()`, and read `window.e2eNotices` as a
   separate evaluation. **Pass:** one notice,
   `error`, *APIキーを保存できませんでした。もう一度お試しください。*
   (`aiPage.keySaveFailed`), and one new `error`-level entry in the
   console, the page's own *[AI Settings] API key not saved:*, with no
   `[GlobalErrorHandler]` report: the page catches the refusal, which used
   to reach the global handler and its generic notice. Shot:
   `99-key-save-refused-ja.png`. Then **Language** → **English**, as journey
   93's step 3 does, and the same again from the load of `/ai`. **Pass:**
   one notice, `error`, *Could not save the API key. Try again.* Shot:
   `99-key-save-refused-en.png`.
6. **Undo.** **Clear Queue** on the Offline Queue card, and the count reads
   0. On `/import/history`, delete the two records of `e2e-99-receipt.png`,
   step 3's drain's and step 4's, each by its own **Delete**, and read the
   list back without them. Then the account's keys document, past the
   rules:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/secrets/providers"
   ```

   **Pass:** it holds `updatedAt` alone. Step 2's empty save wrote it,
   deleting a Gemini key that was never there, and the refused saves wrote
   nothing. It goes with the emulators at the [teardown](#teardown).

**What stays in the specs, and why.**

- **A saved key that arms a provider**, which needs a key this venue never
  holds. `offline-queue-processor.service.spec.ts`, under *a key saved
  while Sync Now drains*, runs the real strategy under the real processor
  with the write held: *holds the photo until a key saved on a settled page
  is up* and *holds the photo when the drain starts the account's first
  bring-up itself*. `cloud-llm-provider.smoke.spec.ts`, *waits for a key
  saved through the strategy*, holds it over the real graph on the
  emulators, with a fake key that only builds a local client. The save's
  own order is `ai-strategy.service.spec.ts`'s, under *a key saved in
  settings*.
- **A key read that fails**, read once more by the wait. Nothing here fails
  a read on demand. `ai-strategy.service.spec.ts`, under *a bring-up whose
  key read failed*, and the smoke's *reads the keys once more when the wait
  ends online after a failed read*.
- **The page.** `ai-settings-page.component.spec.ts`: *when the save is
  refused*, and the pin *leaves Sync enabled while a key save is still in
  flight*; for the double press, *disables Sync while a sync is already
  running* and *does not report a sync it did not run while one is already
  running*.

**What it does not drive.** An offline save, which holds a wait until the
device reconnects: ADR 0180's Known gaps. Every save here is made online.

**Cleanup.** Step 6. The language is back on English (step 5).

Three shots: the drain's card in Import History, and the refused save's
notice in Japanese and in English.

### 100. The filters read All

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
99, in English ([the run order](#emulator-journeys)). The transaction
filters' *All* options now show their own label with no filter set, where
each field showed empty, its label at rest, and `material:check` holds an
option bound to `undefined` as it holds one bound to `null`
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md),
[ui-overflow.md](ui-overflow.md)). The Goal filter shows only while the
account has a goal, and Alex has none of his own, so the journey writes one
past the rules.

1. **A goal, then All in every select.**

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const now = new Date();
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() }), b = v => ({ booleanValue: v });
   const fields = { userId: s(uid), kind: s("saving"), name: s("e2e-100-goal"), targetAmount: n(100),
     contributedAmount: n(0), currency: s("USD"), isActive: b(true), createdAt: t(now), updatedAt: t(now) };
   const res = await fetch(`${FS}/users/${uid}/goals/e2e-100-goal`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   Load `/transactions`, which opens on this month, open the filter panel
   by its toggle beside the period, and flush the page. Then:

   ```js
   [...document.querySelectorAll('app-transaction-filters .filter-grid mat-form-field')]
     .filter(field => field.querySelector('mat-select'))
     .map(field => {
       const label = field.querySelector('.mdc-floating-label');
       return [field.querySelector('mat-label').textContent.trim(),
         field.querySelector('.mat-mdc-select-value').textContent.trim(),
         label.classList.contains('mdc-floating-label--float-above'),
         label.scrollWidth <= label.clientWidth];
     });
   ```

   **Pass:** `['Type', 'All', true, true]`, `['Category', 'All', true,
   true]`, `['Currency', 'All', true, true]`, `['Country', 'All', true,
   true]` and `['Goal', 'All', true, true]`: each select shows its *All*
   option, its label floated above it and whole. Shot:
   `100-filters-all-en.png`, the open panel.

   **What the first run found.** In the 108px selects the grid then laid
   out at 1024px, floated *Category* and *Currency* read *Categor* and
   *Currenc*, cut mid-word with no ellipsis. Material 22.1.4 caps an
   outlined select's notch at the field's width less 60px, the room a
   resting label leaves for the arrow, and lifts the cap only under a class
   its form field no longer sets. The *All* options exposed it, since every
   label now floats with nothing set.
   *fix(ui): a floated select label is not cut short by the room kept for
   its arrow* gives the notch Material's floated cap under the class the
   outline does set (the
   `.mdc-notched-outline--notched .mdc-notched-outline__notch` rule in
   `styles.scss`; ADR 0180's *What the browser runs found*). The re-measure
   on the served bundle read Category, Currency and Country whole.

   **What the second run found.** At 1024px the *From* and *To* fields
   showed `10/31` of their date, a 40px input against an 86px date, and
   the date was cut by 3px at 1280px and by 2px at 375px. The grid's tracks
   were fixed by the viewport, two, three or six of them, and the compact
   rule's end padding put back beside the calendar button the 12px Material
   drops there. *fix(ui): a filter date is not cut short by its calendar
   button* floors each track at a date's width beside its button, fits as
   many tracks as the panel holds, and gives a date field's end padding to
   its date (ADR 0180's *What the browser runs found*). The re-measure on
   the served bundle cut no date and no label, at the default font scale
   from 320 to 1920px and at Extra large (1.3) from 320 to 1440px.
2. **Income, then All.** Read the list's size,
   `ng.getComponent(document.querySelector('app-transactions')).transactions().length`.
   Type → **Income**, and read it again; Type → **All**, and read it again,
   with step 1's read beside it. **Pass:** fewer rows on Income, the first
   count back on All, and Type reading `['Type', 'All', true, true]`. The
   first run read 11 from the signal, then 1 and 11 by counting the
   rendered rows (`app-transaction-row, tr.mat-mdc-row`): its read after
   Income named a member the component does not have, and came back empty.
   The second run read 11, 1 and 11 from the signal, and the same from the
   rows.
3. **Clear all.** Press it; the panel offers it on a plain visit, since the
   month's own two dates count as filters. **Pass:** step 1's read again,
   every select on *All*, and the date fields empty.
4. **The resting labels.** With the filters cleared, the date, amount and
   tag fields are empty and their labels at rest:

   ```js
   [...document.querySelectorAll('app-transaction-filters mat-form-field.compact-field')]
     .filter(field => !field.querySelector('mat-select'))
     .map(field => {
       const label = field.querySelector('.mdc-floating-label').getBoundingClientRect();
       const box = field.querySelector('.mat-mdc-text-field-wrapper').getBoundingClientRect();
       return [field.querySelector('mat-label').textContent.trim(),
         Math.round(label.top + label.height / 2 - (box.top + box.height / 2)), Math.round(box.height)];
     });
   ```

   **Pass:** *From*, *To*, *Min $*, *Max $* and *Tags (Optional)*, each
   within 2px of its box's centre, each box 40px. Then set the pane to
   375px and, in the same step
   ([Panes and viewports](#panes-and-viewports)), read it again beside
   `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
   **Pass:** the same, and `true`. Shot: `100-filters-375.png`. Clear the
   width.

   **What the first run found.** At 1024px each of these labels rested 9px
   below its box's centre; a floated label sat right. The stylesheet forced
   the infix's height and paddings, but an outlined field's label sits in
   the notched outline, a sibling of the infix, which Material places by
   the form field's own height token. *fix(ui): a compact filter field's
   label rests inside its box* sets that token and its padding on the form
   field and drops the infix override (ADR 0180's *What the browser runs
   found*). The re-check was made without Clear all. It read *Min $*, *Max
   $* and *Tags (Optional)* at rest within 1px of their boxes' centres, at
   1024 and at 375px; *From* and *To* still held the month's dates and were
   floated. The second run pressed Clear all first, and read all five at
   rest 1px from centre, each box 40px, at 1280 and at 375px.
5. **In Japanese.** Settings → Profile → **Language** → 日本語, as journey
   93's step 3 does. Load `/transactions`, open the panel, flush the page,
   and step 1's read. In a hidden pane one flush of `app-transactions` left
   every select empty and its label resting in the second run; await a
   microtask, then flush `app-transaction-filters` as well:

   ```js
   await Promise.resolve();
   ng.applyChanges(ng.getComponent(document.querySelector('app-transactions')));
   ng.applyChanges(ng.getComponent(document.querySelector('app-transaction-filters')));
   'flushed';
   ```

   **Pass:** `['種類', 'すべて', true, true]`,
   `['カテゴリ', 'すべて', true, true]`, `['通貨', 'すべて', true, true]`,
   `['国', 'すべて', true, true]` and `['目標', 'すべて', true, true]`.
   Shot: `100-filters-all-ja.png`. Then **Language** → **English** the same
   way, which ends the run's Japanese.

**What stays in the specs, and why.**

- **Every path to All.** `transaction-filters.component.spec.ts`, under *a
  filter's All option*, renders the real template: *All* in Type,
  Category, Currency and Country with nothing set, in Goal once there is a
  goal, after Income and then All, and after Clear all, with a pin that a
  preset still reads its own values. `app.smoke.spec.ts` opens the panel on
  `/transactions`, reads `transactions.all` on the four triggers, and runs
  the accessibility pass over the grid in both schemes.
- **The gate.** `material:check`'s second rule fails a select that offers
  an option bound to `null` or `undefined` without
  `canSelectNullableOptions`.
- **The labels' places, with the fonts pinned.** The same spec's *a compact
  field's label*, *rests an empty field's label at the centre of its box*
  and its pin, and *a select's label in a narrow compact field*, *shows the
  whole of a floated label, however narrow the field* and *keeps the
  arrow's room for a resting label (pin)*; and *a filter date beside its
  calendar button*, which shows a ten-character date whole beside its
  button in the grids of a 1024px pane and of both phones, and reads the
  stylesheet for any media rule that would set the tracks.
- **A preset that names `null`** still shows its field empty, since the
  *All* options are bound to `undefined`: ADR 0180's Known gaps. The gate
  reads templates, not models, and cannot see it.

**Cleanup.** The language is back on English (step 5). The goal goes with
the emulators at the [teardown](#teardown).

Three shots: the open panel in English, at 375px, and in Japanese.

### 101. The datepicker and the bottom bar in the account's language

**Emulators**, as Alex, at a desktop width of 1024px or more unless a step
says otherwise, after journey 100, in English ([the run
order](#emulator-journeys)). A date input took its locale once, at boot, from
the browser, and Material named its months, weekdays and buttons in English
whatever language the account spoke. Every picker now shows and reads the
account's date format in the account's language, a change of either
re-renders it with no reload, and nothing re-provides Material's adapter or
words
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md),
[locale-formatting.md](locale-formatting.md), [dates.md](dates.md)). The same
record gives the bottom bar's dashboard tab a word that fits in Japanese
([ui-overflow.md](ui-overflow.md), [accessibility.md](accessibility.md)).

**The account's language must differ from the browser's**, or the journey
proves nothing about the case the issue met: a Japanese account in an English
browser. Read `navigator.language` before step 1 and record it beside each
language the steps put on the account. The first run's was `en-US`. Where the
browser's own language is one a step puts on the account, choose another for
that step and read its words from that catalog.

**The profile is read once, as the page loads.** A write past the rules to
`preferences.*` reaches the page only after a reload. A switch that has to
show without one goes through the page's own write path, the call the
Settings selects make:

```js
await ng.getComponent(document.querySelector('app-header')).authService
  .updateUserPreferences({ language: 'tc', dateFormat: 'auto' });
'written';
```

or through the Settings controls themselves. Where a later journey names
this call with an argument, `{ language: 'ja' }` say, pass that argument
alone: the stored date format stays as it is. `authService` is private,
TypeScript's word, which the running page does not enforce, as journey 14
says. Read what the account holds, past the rules, with:

```bash
curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>" |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const f=JSON.parse(s).fields,p=f.preferences.mapValue.fields;console.log(JSON.stringify([f.displayName.stringValue,p.language.stringValue,p.dateFormat.stringValue]))})'
# ["Alex Chen","en","MM/DD/YYYY"]
```

The seed stores `language: 'en'` and `dateFormat: 'MM/DD/YYYY'` for Alex
(`seed.mjs`). The journey reads the transaction filters' two date inputs,
which the panel shows when it is opened from the toggle beside the period.
State only, with each read inlined
([In a hidden pane](#in-a-hidden-pane)); the date input's adapter is reached
through its `MatDatepickerInput`, whose field is private, as above.

1. **As seeded.** Load `/transactions`, open the filter panel by its toggle,
   and flush the page. Then:

   ```js
   const fields = [...document.querySelectorAll('app-transaction-filters .filter-grid mat-form-field')]
     .filter(field => field.querySelector('mat-datepicker-toggle'));
   const adapters = fields.map(field => ng.getDirectives(field.querySelector('input'))
     .find(directive => directive._dateAdapter)._dateAdapter);
   window.__a101 ??= adapters[0];
   ({
     browser: navigator.language,
     html: document.documentElement.lang,
     locale: adapters[0].locale,
     shared: adapters[0] === adapters[1],
     kept: adapters[0] === window.__a101,
     fields: fields.map(field => [field.querySelector('mat-label').textContent.trim(),
       field.querySelector('input').value,
       field.querySelector('mat-datepicker-toggle button').getAttribute('aria-label')]),
   });
   ```

   **Pass:** `browser` `'en-US'`, `html` `'en'`, `locale` `'en-US'`, `shared`
   `true` — one adapter serves both inputs — and `fields` `[['From',
   '10/01/2026', 'Open calendar: From'], ['To', '10/31/2026', 'Open calendar: To']]`:
   the month's own first and last day, in Alex's fixed `MM/DD/YYYY`, October
   2026 in the first run, and each calendar button named for its own field.
   The two read *Open calendar* alike until
   [ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
   filled `datepicker.openCalendarFor` with each field's label. The account
   and the browser agree here, so a page that still followed the browser
   would read the same; step 2 is where the two part.
2. **A Japanese account in an English browser.** Write the language past the
   rules, with the mask on that one field:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
     -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
     "$FS/users/<alex-uid>?updateMask.fieldPaths=preferences.language" \
     -d '{"fields":{"preferences":{"mapValue":{"fields":{"language":{"stringValue":"ja"}}}}}}'
   # 200
   ```

   Reload, which is the issue's own cold path, open the panel, flush the page
   and read step 1's read. **Pass:** `browser` still `'en-US'`, `html`
   `'ja'`, `locale` `'ja-JP'`, and `fields` `[['開始', '10/01/2026',
   'カレンダーを開く：開始'], ['終了', '10/31/2026', 'カレンダーを開く：終了']]`. The
   labels and the toggles' names are the account's language's, and the dates
   keep the account's fixed order: a language moves the words and the locale,
   never a pattern the account pinned. Shot: `101-filters-ja.png`, the open
   panel.
3. **The calendar's words.** With a real click on the first date field's
   toggle, *開始* (*From*), and the page flushed:

   ```js
   const calendar = document.querySelector('mat-calendar');
   const period = calendar.querySelector('.mat-calendar-period-button');
   const cell = calendar.querySelector('.mat-calendar-body-cell');
   ({
     period: period.querySelector('span[aria-hidden="true"]').textContent.trim(),
     periodLabel: period.getAttribute('aria-label'),
     paging: ['previous', 'next'].map(side => calendar.querySelector(`.mat-calendar-${side}-button`).getAttribute('aria-label')),
     weekdays: [...calendar.querySelectorAll('.mat-calendar-table-header th span[aria-hidden="true"]')]
       .map(span => span.textContent.trim()).join(''),
     weekdayNames: [...calendar.querySelectorAll('.mat-calendar-table-header th .cdk-visually-hidden')]
       .map(span => span.textContent.trim()),
     firstCell: [cell.getAttribute('aria-label'), cell.textContent.trim()],
     close: document.querySelector('.mat-datepicker-close-button').textContent.trim(),
   });
   ```

   **Pass:** `period` `'2026年10月'`, `periodLabel` `'年と月を選択'`, `paging`
   `['前の月', '次の月']`, `weekdays` `'日月火水木金土'`, `weekdayNames`
   `['日曜日', '月曜日', …, '土曜日']`, `firstCell` `['2026年10月1日',
   '1日']` and `close` `'カレンダーを閉じる'`, the visually hidden close
   button's text, which is its name: Material sets no `aria-label` on it.
   Shot: `101-calendar-ja.png`.
   Then the period button, with a real click, and the same read. **Pass:**
   `period` the page of 24 years that holds this year, `'2016年〜2039年'` in
   2026, `periodLabel` `'日付を選択'` and `paging` `['前の24年',
   '次の24年']`. Close the calendar with Escape.
4. **The format on Automatic, with no reload.** Settings → Profile → *日付形式*
   → *自動（言語に合わせる）* (the select's options are *自動（言語に合わせる）*,
   *MM/DD/YYYY*, *DD/MM/YYYY* and *YYYY-MM-DD*). On the same page, **言語** →
   **English** with the real select, flush the page and read the Date Format
   select's trigger:

   ```js
   [...document.querySelectorAll('app-profile-settings mat-select')]
     .find(select => ng.getComponent(select).value === 'auto')
     .querySelector('.mat-mdc-select-value').textContent.trim();
   ```

   **Pass:** `'Automatic (follow language)'`, the word of the language just
   picked, not the *自動（言語に合わせる）* the page opened with. Then
   **Language** → **日本語** the same way and the same read:
   `'自動（言語に合わせる）'`. Then back to `/transactions` by the sidebar and
   the panel open. **Pass**, step 1's read: `fields` `[['開始',
   '2026/10/1', …], ['終了', '2026/10/31', …]]` and `kept` `true`, the
   input's adapter the very object it was before the switch, since nothing
   reloaded the page in between. The profile read says `auto` for the
   format.
5. **Typing, day first and year first.** Write the format past the rules the same way
   (`preferences.dateFormat`, `"DD/MM/YYYY"`), reload, open the panel and
   read step 1's read. **Pass:** *開始* reads `'01/10/2026'`. Select that
   field's text, type `05/03/2026` with the real keyboard and press Tab,
   then:

   ```js
   const start = ng.getComponent(document.querySelector('app-transaction-filters')).filters.startDate;
   [start && [start.getFullYear(), start.getMonth() + 1, start.getDate(), start.getHours(), start.getMinutes()],
     ng.getComponent(document.querySelector('app-transactions')).transactions().length];
   ```

   **Pass:** `[[2026, 3, 5, 0, 0], <rows>]`: 5 March, read day first, at
   local midnight, and the list counting every row from then on: 58 in the
   first run, since the seed's rows begin in May. Then `08/09/2026`:
   `[2026, 9, 8, 0, 0]` and fewer rows, 10 in the first run, whose REST read
   of the account held no row from 8 to 30 September. Then `2026-03-05`,
   which a leading four-digit year reads year, month, day under every order: `[2026, 3, 5, 0, 0]` again, at midnight where the
   browser's own `Date.parse` would have read an ISO day as UTC and put it on
   the previous evening in a zone west of Greenwich, and the input redraws it
   as `05/03/2026`. Then `Aug 19 2026`:

   ```js
   const field = [...document.querySelectorAll('app-transaction-filters .filter-grid mat-form-field')]
     .find(f => f.querySelector('mat-label').textContent.trim() === '開始');
   [ng.getComponent(document.querySelector('app-transaction-filters')).filters.startDate,
     field.classList.contains('mat-form-field-invalid'), field.querySelector('mat-error') !== null,
     ng.getComponent(document.querySelector('app-transactions')).transactions().length];
   ```

   **Pass:** `[null, true, false, <rows>]`, with the count `05/03/2026`
   gave, 58 in the first run: the text names no day in this order, so the
   field is invalid and the filter is dropped. The error shows as the outline
   alone, with no sentence: the filter's compact fields have no room for one,
   which ADR 0182's *Known gaps* record. Clear the field.
6. **Quick add, switched live.** On `/transactions`, first read the insight
   chips above the list:

   ```js
   [...document.querySelectorAll('app-insight-chips .insight-chip span')].map(span => span.textContent.trim());
   ```

   **Pass:** each chip in Japanese, the seed's *New this month* chip, which
   names Electricity, among them as `'今月新規: 電気代'`. Then press `n`: quick add
   opens with today's date in the account's format, `21/10/2026` on the first
   run's day. It is `disableClose`, so Escape and a navigation leave it open
   and **Cancel** closes it. With it open, switch the language and the format
   through the page's write path, the call at the top
   (`{ language: 'tc', dateFormat: 'auto' }`), then, as a separate evaluation:

   ```js
   const dialog = document.querySelector('mat-dialog-container');
   const toggle = dialog.querySelector('mat-datepicker-toggle button');
   [dialog.textContent.includes('新增交易'), toggle.closest('mat-form-field').querySelector('input').value,
     toggle.getAttribute('aria-label')];
   ```

   **Pass:** `[true, '2026/10/21', '開啟日曆']`: the dialog's own title, date
   and toggle followed the switch with the dialog open. Press the toggle and
   read step 3's read on its calendar, which opens as a touch dialog.
   **Pass:** `period` `'2026年10月'`, `periodLabel` `'選擇年份和月份'`, `paging`
   `['上個月', '下個月']`, `weekdays` `'日一二三四五六'` and `close`
   `'關閉日曆'`. Shot: `101-quick-add-tc.png`. Close the calendar and press
   **取消**. Then the chip read again. **Pass:** each chip's sentence and the
   category inside it in Traditional Chinese, the same chip now
   `'本月新增: 電費'`: the category followed the switch with the sentence.
7. **A household goal.** Put the format back on `DD/MM/YYYY` through the
   write path (`{ dateFormat: 'DD/MM/YYYY' }`), leave the language on
   Traditional Chinese, and open `/household` → **New goal**
   (`household.plans.newGoal`). In the target date field
   (`household.planForm.targetDate`) type `31/02/2026` and press Tab, then
   read the dialog's `mat-error` text and whether its field carries
   `mat-form-field-invalid`. **Pass:** *請輸入有效的日期。* and `true`: a day that does not exist is
   refused with the catalog's sentence in the account's language, where the
   browser's parser would have rolled it into March. Cancel the dialog.
8. **A recurring rule's cleared start.** On `/budgets?tab=recurring`, open
   **Add Recurring Transaction** and fill its name, amount and category, so
   that the start date is the one thing holding **建立**. Wrap
   `console.error` first, with
   `window.__errors101 = 0; const raise = console.error; console.error = (...args) => { window.__errors101++; raise(...args); };`.
   Select the *Start Date* text with the keyboard and delete it, then press
   Tab, and read, as a separate evaluation:

   ```js
   const dialog = ng.getComponent(document.querySelector('app-recurring-form-dialog'));
   [document.querySelector('app-recurring-form-dialog input.mat-datepicker-input').value,
     dialog.startDate, dialog.isValid, document.querySelector('app-recurring-form-dialog .frequency-preview') !== null,
     window.__errors101];
   ```

   **Pass:** `['', null, false, false, 0]`, and **建立** disabled: a cleared
   start is no date, so the preview row is gone, no error was raised and the
   rule cannot be saved. A date typed again makes `isValid` `true`; the first
   run set the model directly, which is diagnostic. **Cancel** the dialog.
9. **The bottom bar, at 375px.** Load `/dashboard`, set the pane to 375px
   and read in the same step ([Panes and viewports](#panes-and-viewports)),
   the root font 16px:

   ```js
   [...document.querySelectorAll('app-bottom-nav a.nav-item')].map(link => {
     const label = link.querySelector('.nav-label');
     const style = getComputedStyle(label);
     return [label.textContent.trim(), link.getAttribute('aria-label'), style.fontSize, style.fontWeight,
       label.scrollWidth <= label.clientWidth, Math.round(label.getBoundingClientRect().height)];
   });
   ```

   With the language on Traditional Chinese, then Japanese and then English
   through the write path, each followed by the read. **Pass:** the
   dashboard tab, the active one, reads `['儀表板', '儀表板', '12px', '700',
   true, 12]`, `['ホーム', 'ホーム', '12px', '700', true, 12]` and
   `['Dashboard', 'Dashboard', '12px', '700', true, 12]`: one line, the
   accessible name the visible word, and every other label in the bar fits as
   well. In Japanese, the dashboard's greeting
   (`document.querySelector('.dashboard-subtitle').textContent.trim()`)
   reads *おかえりなさい、Alexさん*. Shot: `101-bottom-bar-375.png`, in
   Japanese. Clear the width.
10. **Restore.** Put the language and the format back past the rules, in one
    write, and read them back:

    ```bash
    curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
      -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
      "$FS/users/<alex-uid>?updateMask.fieldPaths=preferences.language&updateMask.fieldPaths=preferences.dateFormat" \
      -d '{"fields":{"preferences":{"mapValue":{"fields":{"language":{"stringValue":"en"},"dateFormat":{"stringValue":"MM/DD/YYYY"}}}}}}'
    # 200
    ```

    **Pass:** the profile read answers `["Alex Chen","en","MM/DD/YYYY"]`, and
    step 1's read, after a reload, is step 1's.

**What the second run found.** Step 3's `close` read `null`: Material names
the calendar's visually hidden close button by its text, and the read took
an `aria-label` it does not carry. The read now takes the text; the Pass is
unchanged. Beside the steps, the run loaded each page with the account in
Traditional Chinese, switched it to English through the write path and read
what stayed Chinese. Two surfaces did, each a word translated once and kept.
The transaction list's *New this month* chip read *New this month: 電費* on an
English page: the chips named their category when they were found, while the
sentence around it was translated on every check. *fix(i18n): the
transaction insight chips name a category in the language now showing* names
it where the chip is read. On Settings with the format on Automatic, picking
English turned Currency's select into *$ US Dollar (USD)* while Date Format's
still read *自動（跟隨語言）*: its label was translated once, when the page was
built. *fix(i18n): the date format's Automatic option follows a language
change made on the Settings page* translates it in the template (ADR 0182's
*What the browser runs found*). Steps 4 and 6 now read both. The re-check read step
4's trigger as *Automatic (follow language)* after English was picked, and
step 6's chip as `'本月新增: 電費'` after the switch.

**What stays in the specs, and why.**

- **The adapter's display and parse.** `app-date-adapter.spec.ts` holds each
  fixed pattern zero-padded in English and Japanese, `auto` as the language's
  own numeric date, a day-first reading, a typed ISO day as local midnight,
  text it cannot read as an invalid date and a blank input as none, and one
  re-render per switch of language or of format alone.
  `transaction-date.utils.spec.ts` holds the parse itself: a leading
  four-digit year, one separator per gap, and a month and a day not limited
  in length; `date-format.service.spec.ts` holds the order the stored format
  supplies.
- **The calendar's words.** `app-datepicker-intl.spec.ts`, under *a rendered
  picker*, reads each label from the catalog; `app.smoke.spec.ts` builds the
  app's own provider graph and reads the filters' two toggles as the
  `datepicker.openCalendarFor` key, since Karma serves no catalog, and the
  calendar's own labels as the root's; with no catalog it cannot tell the
  two apart, so `transaction-filters.component.spec.ts`, *names each
  calendar button for its own date field, in* en, ja and tc, reads each
  one's words.
- **The forms.** `transaction-filters.component.spec.ts`, the recurring
  dialog's spec (a cleared start, a parse error on the start and on the end,
  **Save** held) and `household-goal-dialog.component.spec.ts`.
- **The gates.** `lint` bans the date modules that would bring a page its own
  adapter and labels, `npm run build` (NG8113, with the template checks) and
  `test:ci` hold the pickers' standalone imports, and `i18n:check` reads the
  catalogs.
- **The bottom bar's word.** `nav-items.spec.ts`, `bottom-nav.component.spec.ts`
  and `bottom-nav.overflow.spec.ts` hold that the bar reads `shortLabelKey`
  and fits a stand-in font. Karma serves no fonts and a CJK width is never
  asserted there, so step 9 reads the real word at a real 375px.

**What it cannot show.** A typed date on a phone's Japanese keyboard: the
specs cover the parse, full-width digits and `年月日` included, and step 5
a day-first and a year-first entry; the simulator run typed none
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md#known-gaps)).
A calendar that is open when the language switches keeps its hidden close
button and comparison label in the language it opened in until it is
reopened; no step switches under an open calendar.

**Cleanup.** Step 10 restores the account. The emulators take the rest at
the [teardown](#teardown).

Four shots: the open panel and the open calendar in Japanese, quick add in
Traditional Chinese, and the bottom bar at 375px.

### 102. Material's words and the reports' amounts

**Emulators**, as Alex, at a desktop width of 1024px or more, after journey
101, in English. Material's stepper and sort header spoke English through
words of their own, and the reports formatted an amount with the build's
locale rather than the account's. The app's stepper words now come from the
catalog, the sort header's description is bound to it, and a report's amount
is written by the account's currency formatter, so a yen amount drops its
`.00` and a dollar amount reads in the account's language
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md),
[locale-formatting.md](locale-formatting.md), [i18n.md](i18n.md)). Language
switches are written as journey 101 says: past the rules, then a reload, or
through the page's own write path.

1. **The stepper's finished step.** Put Japanese on the account
   (`{ language: 'ja' }` through the write path), load `/import/file` and
   hand the wizard's input a backup built in the page, one row:

   ```js
   const backup = { transactions: [{ description: 'e2e-102-row', amount: 12.5, currency: 'USD',
     type: 'expense', date: { seconds: 1773576000, nanoseconds: 0 } }] };
   const dt = new DataTransfer();
   dt.items.add(new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   Press **AIで処理**. The wizard stops on the processing step, which reports
   what it found, *1件の取引が見つかりました*, with **続ける**; press **続ける**,
   and read once the review step shows:

   ```js
   [...document.querySelectorAll('app-import-wizard .mat-step-header')].map(header => [
     [...header.querySelector('.mat-step-icon').classList].find(name => name.startsWith('mat-step-icon-state-')),
     header.querySelector('.mat-step-icon-content .cdk-visually-hidden')?.textContent.trim() ?? null]);
   ```

   **Pass:** the upload step's header reads `['mat-step-icon-state-edit',
   '編集可能']`, as does every header the wizard has finished and left, and no
   header reads *Editable*; a step not yet reached reads
   `['mat-step-icon-state-number', null]`. Read before **続ける**, the review
   step's header already reads `edit` and *編集可能* though that step is not yet
   shown, since the wizard marks it completed ahead of reaching it. Shot:
   `102-stepper-ja.png`. Leave
   the wizard by its back arrow without pressing Import, then read that no
   row was written:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions?pageSize=300" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).documents??[]).filter(d=>d.fields.description?.stringValue==="e2e-102-row").length))'
   # 0
   ```

   The finished-and-sealed state, whose word is *完了*, exists only while an
   import is being written, and this journey never presses Import; the unit
   spec holds it.

   **What the second run found.** The step said to read as the processing
   finished and the review step showed, but nothing moves on by itself: the
   wizard stops on the processing step, with its count and **続ける**, and
   shows the review step only after it. The step now says to press **続ける**
   first. No code was wrong: pressed, the run read the Pass exactly, the
   upload step's header `['mat-step-icon-state-edit', '編集可能']` and no
   *Editable*.
2. **The sort headers' description.** `/transactions` at 1024px, in Japanese:

   ```js
   [...document.querySelectorAll('app-transaction-list th.mat-sort-header')].map(header => [
     header.querySelector('.mat-sort-header-content').textContent.trim(),
     document.getElementById(header.querySelector('.mat-sort-header-container').getAttribute('aria-describedby'))
       ?.textContent.trim()]);
   ```

   **Pass:** `[['日付', 'この列で一覧を並べ替えます'], ['説明', 'この列で一覧を並べ替えます'], ['金額', 'この列で一覧を並べ替えます']]`:
   each sortable header is described by the catalog's sentence, where
   Material's own is the English *Sort*. (The catalog's was the fragment
   *並べ替え* until [ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md) made it a sentence in each language.) Below 768px the list renders rows
   and no sortable header, which is why this step runs at the desktop width.
3. **A yen row in the reports.** Write one past the rules, in a category the
   seed's own *Bookshop* row (`tx-hh-5`, $23.99) already holds this month:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setDate(1); at.setHours(12, 0, 0, 0);
   const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
   const t = d => ({ timestampValue: d.toISOString() });
   const fields = { userId: s(uid), type: s("expense"), amount: n(1000), currency: s("JPY"),
     amountInBaseCurrency: { doubleValue: 6.67 }, exchangeRate: { doubleValue: 0.00667 },
     categoryId: s("education_booksAndSupplies"), description: s("e2e-102-yen"),
     date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: { booleanValue: false } };
   const res = await fetch(`${FS}/users/${uid}/transactions/e2e-102-yen`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   Load `/reports?tab=categories` in Japanese, open the *教材・文房具* panel by
   its header with a real click, and flush the page:

   ```js
   const panel = [...document.querySelectorAll('app-category-breakdown mat-expansion-panel')]
     .find(p => p.querySelector('.category-name').textContent.includes('教材・文房具'));
   [[...panel.querySelectorAll('.transaction-amount')].map(a => a.textContent.trim()),
     [...panel.querySelectorAll('.stat-value')].slice(0, 2).map(v => v.textContent.trim())];
   ```

   **Pass:** the rows hold `'￥1,000'`, the yen amount in the full-width yen
   sign and with no `.00`, and `'$23.99'`, and the total and the average read
   `['$30.66', '$15.33']`: $23.99 and the yen row's $6.67, and half of that.
   Shot: `102-category-panel-ja.png`. Then `/reports?tab=monthly`:

   ```js
   [...document.querySelectorAll('.monthly-table tr.mat-mdc-row')].map(row => [...row.querySelectorAll('td')]
     .map(cell => (cell.firstChild?.textContent ?? '').trim()));
   ```

   **Pass:** the current month's row carries its income, its expenses and its
   balance as `$6,800.00`, `$2,524.90` and `+$4,275.10` in the first run,
   whose figures the journeys before it had moved: a dollar sign, thousands
   separators, two decimals, and a `+` on a positive balance.
4. **Traditional Chinese, live.** Switch through the write path
   (`{ language: 'tc' }`) with the page open and read both again.
   **Pass:** the monthly row's amounts read `US$6,800.00` and the like, and
   the *書籍與文具* panel's rows read `'¥1,000'`, the half-width sign,
   and `'US$23.99'`, with the total `'US$30.66'`: the account's language, not
   the build's, writes the currency.
5. **Restore.** Put English on the account, past the rules as step 2 of
   journey 101 does with `"en"` and a reload, and delete the yen row:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X DELETE \
     -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions/e2e-102-yen"
   # 200
   curl -s -o /dev/null -w '%{http_code}\n' \
     -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions/e2e-102-yen"
   # 404
   ```

   **Pass:** the profile read answers `["Alex Chen","en","MM/DD/YYYY"]`, and
   the row reads 404. The first run kept the row for its sweep of the pages
   and the teardown took it.

**What stays in the specs, and why.**

- **The stepper's words.** `material-intl.spec.ts`, under *AppStepperIntl*,
  holds all three labels from the catalog, the *completed* word included, and
  `app.config.spec.ts` that `appConfig` does not provide the intl: the import
  wizard provides it itself, since a root provider would pull the lazy
  wizard's stepper into the initial bundle (ADR 0182's *Departures from the
  plan*).
- **The sort description.** The unit rendering describe in
  `transaction-list.component.spec.ts` reads each sortable column's
  description. Karma's 756px window is below the table's 768px breakpoint, so
  no smoke renders a sortable header: `material:check` holds the
  `MatSortModule` entry and the template lint rule holds the bound
  `sortActionDescription`.
- **The currency.** `locale-currency.pipe.spec.ts` holds the pipe, and
  `lint` fails a `| currency` binding, which formats against the build's
  locale ([locale-formatting.md](locale-formatting.md)).

**Cleanup.** Step 5 restores the language and deletes the row.

Two shots: the finished upload step in Japanese, and the category panel in
Japanese.

### 103. An account with no name

**Emulators**, as Alex, at a desktop width of 1024px or more, **last**, after
journey 116, in English ([the run order](#emulator-journeys)). A sign-in that
names nobody now stores an empty name, and every place that shows one reads a
word from the catalog in the reader's language: *No name set* for the account
in the header and Settings, *A member* for a household member, and a plain
*Welcome back* on the dashboard. A stored `User` is a name like any other
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md),
[i18n.md](i18n.md), [household.md](household.md)). The profile is read once,
as the page loads (journey 101), so each write past the rules is followed by
a reload. The journey ends on a household page, whose load rewrites a member
document, which is why it runs after every journey that reads a name there.

1. **No name.** Write it past the rules, with the mask on that one field:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
     -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
     "$FS/users/<alex-uid>?updateMask.fieldPaths=displayName" \
     -d '{"fields":{"displayName":{"stringValue":""}}}'
   # 200
   ```

   Reload on `/dashboard`:

   ```js
   [document.querySelector('.dashboard-subtitle').textContent.trim(),
     ng.getComponent(document.querySelector('app-header')).accountName()];
   ```

   **Pass:** `['Welcome back', 'No name set']`: the subtitle has no trailing
   comma and no name. Open the header's user menu and read
   `document.querySelector('.user-name').textContent.trim()`, then load
   `/settings` and read the same on the profile card, `span.user-name`.
   **Pass:** *No name set* for each. Alex has no photo, so no avatar `alt` is
   read. Then put Japanese on the account through the write path
   (`{ language: 'ja' }`) and read the three again: *おかえりなさい* and
   *名前未設定*, on the card too; and Traditional Chinese: *歡迎回來* and
   *未設定名稱*. Shot: `103-settings-no-name.png`, the card.
2. **A name typed.** Put English back, then Settings → Profile → *Display
   Name*, type `Ken Ito` and press Tab: the field saves on blur. **Pass:** the
   profile read answers `["Ken Ito", …]`, the header's `accountName()` reads
   `'Ken Ito'`, and the dashboard greets *Welcome back, Ken*: the first word
   of the name goes into the catalog's one sentence. In Japanese it reads
   *おかえりなさい、Kenさん* and in Traditional Chinese *歡迎回來，Ken*, each
   written by its own catalog.
3. **A stored `User` is a name.** Write `"User"` past the rules as step 1
   does, and reload. **Pass:** the subtitle reads *Welcome back, User*. An
   account created before this branch holds that string and keeps it until
   the name is changed (ADR 0182's *Known gaps*).
4. **A member with no name.** Write `""` again, reload and open
   `/household`:

   ```js
   [...document.querySelectorAll('app-member-chip')].map(chip => [
     chip.querySelector('.member-name').textContent.trim(),
     chip.querySelector('.member-placeholder') ? 'person' : chip.querySelector('.member-initial')?.textContent.trim() ?? null]);
   ```

   **Pass:** the chips and the members list read `['A member', 'person']` for
   Alex, the placeholder icon where an initial would be, and `['Sam Lee',
   'S']` for Sam. The visit itself wrote to the household: the service
   rewrites a member's own document when the profile shows the account
   otherwise, so `households/chen-home/members/<alex-uid>` now holds an empty
   name:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/households/chen-home/members/<alex-uid>" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s).fields.displayName)))'
   # {"stringValue":""}
   ```

   Shot: `103-household-a-member.png`.
5. **Restore.** Settings → *Display Name* → `Alex Chen` and Tab, then
   `/household`. **Pass:** the profile read answers `["Alex Chen", …]` and the
   member document's read answers `{"stringValue":"Alex Chen"}`: the page's own
   load put the member document back, as it took it out.

**What stays in the specs, and why.**

- **The helpers.** `person-name.utils.spec.ts` holds the account's word, the
  member's two forms, the greeting's first word split on any white space,
  the ideographic space included, and `User` read as a name.
- **Each surface.** `header.component.spec.ts` (the menu's name),
  `settings.component.spec.ts` (the card), `dashboard.component.spec.ts` (the
  greeting), `member-chip.component.spec.ts` and
  `household-members.component.spec.ts` (the chip and the list).
- **The store.** `auth.service.spec.ts` and `auth.service.smoke.spec.ts` hold
  that a sign-in naming nobody stores `''`, and `firestore-rules.smoke.spec.ts`
  that the rules admit an empty name on a profile and on a member document.
  `i18n:check`'s fifth scan fails an English name fallback in the source.
- **The member document's rewrite.** `household.service.spec.ts`.

**What it cannot show.** The avatar's `alt` on an account with a photo: the
seeded accounts have none.

**Cleanup.** Step 5 restores the name and the member document, and the
profile read confirms it.

Two shots: the Settings card with no name, and the household's *A member*.

### 104. A refund the cloud reads, in the form

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 102,
in English ([the run order](#emulator-journeys)), with
[a provider that answers from the page](#a-provider-that-answers-from-the-page).
Every cloud receipt prompt now asks which way the money moved, and a refund
the cloud reads fills the form as Income, its type flagged inside the
checked segment, which takes the flag in place of its trend icon. A category
the new side cannot hold is cleared, and the form says so; the way back
brings it back, aloud
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[receipt-import.md](receipt-import.md),
[accessibility.md](accessibility.md)). Where journey 79's step 7 had no
engine and no strip, the strip stands here, and the photo goes through the
form's own file input to the real `receiptParse` prompt, Gemini's transport,
the reader and the converter. The answer is the page's, state only,
diagnostic-grade, and recorded as such; the clicks on the toggle are real.

1. **The form.** Arm on a full load of `/import/file`, then move to
   `/transactions` through the header's router. The add button (named *Add
   Transaction*) opens a menu, and its **Add Transaction** item opens the
   form. Once the dialog carries `mdc-dialog--open`
   ([In a hidden pane](#in-a-hidden-pane)), choose **Groceries** in the
   *Category* select, still on **Expense**, and read:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const group = document.querySelector('app-transaction-form .type-toggle');
   const box = ['left', 'width'].map(k => group.getBoundingClientRect()[k]);
   sessionStorage.setItem('e2e.104.box', JSON.stringify(box));
   [!!document.querySelector('app-transaction-form .scan-receipt-btn'),
     f.form.get('type').value, f.form.get('categoryId').value, box, innerWidth];
   ```

   **Pass:** `[true, 'expense', 'food_groceries', [348, 320], 1024]`. The
   strip stands, since an engine is up, and the group sits at its 320px cap
   in the 500px dialog. The first run set the category from the page,
   `f.form.patchValue({ categoryId: 'food_groceries' })`, which is what the
   select's choice writes. Flush a hidden pane's dialog only once the form
   is there: a flush before the form has built its group throws the forms
   package's `NG01052` in the console evaluation.
2. **The scan.** Log what the form says, push the refund's answer and hand
   a photo to the form's own file input, in one console evaluation:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const announcer = f.announcer;
   window.e2eSaid = [];
   const say = announcer.announce.bind(announcer);
   announcer.announce = (message, ...rest) => { window.e2eSaid.push(message); return say(message, ...rest); };
   const d = new Date();
   const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
   window.e2eProvider.answers.push(JSON.stringify({
     merchant: 'e2e-104 form refund', amount: 14.03, currency: 'USD', date: today, location: '', country: '',
     items: [{ name: 'returned kettle', amount: 14.03 }], receiptDetails: 'returned kettle 14.03',
     suggestedCategory: 'Groceries', receiptCount: 1, amountConfidence: 0.9, dateConfidence: 0.9, type: 'income',
   }));
   const canvas = document.createElement('canvas');
   canvas.width = canvas.height = 16;
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([png], 'e2e-104-refund.png', { type: 'image/png' }));
   const input = document.querySelector('app-transaction-form input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'scanned';
   ```

   `announcer` is private, and the app's one `AnnouncerService`: wrap it once
   per load, as the notice log is armed
   ([In a hidden pane](#in-a-hidden-pane)). Then, as a separate evaluation:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const flag = document.querySelector('.type-toggle-container .verify-flag');
   const flagBox = flag?.getBoundingClientRect();
   const content = document.querySelector('app-transaction-form .dialog-content').getBoundingClientRect();
   ({
     type: f.form.get('type').value,
     category: f.form.get('categoryId').value,
     flag: flag && [flag.getAttribute('aria-hidden'), !!flag.closest('mat-button-toggle.mat-button-toggle-checked')],
     name: document.querySelector('.type-toggle-container .mat-button-toggle-checked button').getAttribute('aria-label'),
     box: ['left', 'width'].map(k => document.querySelector('app-transaction-form .type-toggle').getBoundingClientRect()[k]),
     before: JSON.parse(sessionStorage.getItem('e2e.104.box')),
     flagInside: !!flagBox && flagBox.left >= content.left && flagBox.right <= content.right,
     said: window.e2eSaid,
     requests: window.e2eProvider.requests.map(r => [r.handle, r.inlineDataCount,
       r.text.includes('"receiptCount": number of distinct receipts'),
       r.text.includes('Return each item as a SEPARATE JSON object'),
       r.text.includes('money given back to the customer'),
       r.text.includes('Given this transaction description')]),
   });
   ```

   **Pass — the refund fills the form as Income, flagged in its segment.**
   - `type` is `'income'` and `category` is `''`: the reading named
     Groceries, which the income side cannot hold, so the type change
     cleared it and holds it for the way back.
   - `flag` is `['true', true]`: hidden from assistive technology, and
     inside the checked segment. `name` is *Double-check income or expense —
     the scan could not tell a purchase from a refund for certain. Income*:
     the segment's button carries the sentence.
   - `box` is `before` within 0.5px, left and width; the first run read
     both `[348, 320]`. And `flagInside` is `true`.
   - `said` is *Category cleared: Groceries is not offered for this type*,
     then *Receipt scanned successfully*. The first run armed this log only
     at step 3, so it read the pair on a later scan made from the same
     state, Expense on Groceries, after step 4; at this step the live
     element had already moved on to the second sentence.
   - `requests` is `[['text', 1, true, false, true, false], ['text', 0,
     false, false, false, true]]`. One vision request, on the text handle,
     which a receipt read tries first, carrying `receiptParse`'s marker and
     the direction's clause and not the itemizer's. Then the form's own
     description suggestion, with no image, fired by the description the
     scan filled while the category was blank.

   Then the list that suggestion was offered:

   ```js
   const text = window.e2eProvider.requests[1].text;
   text.slice(text.indexOf('Available categories:'), text.indexOf('\n\nReturn ONLY'));
   ```

   **Pass:** six lines under the heading, `employment: Employment`,
   `self_employment: Self-Employment`, `investments: Investments`,
   `rental: Rental & Property`, `government: Government & Benefits` and
   `other_income: Other Income`: the income parents alone, the side the
   form stood on when the description landed (`filteredCategories`). The
   fake's `[]` names none of them, so the category stays blank. Shot:
   `104-form-refund-flag.png`.
3. **At 375px, reads only.** Set the pane's width to 375px and click nothing
   under it ([Panes and viewports](#panes-and-viewports)). No reload: the
   dialog is sized in CSS, 500px capped at 95vw, so it follows the width at
   once, and a reload would close the form and end the arm. In one console
   evaluation, discard the photo and read the box with no flag, then repeat
   step 2's push and hand-off for a second refund:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   f.removePendingReceipt(0);
   for (let i = 0; i < 20; i++) await Promise.resolve();
   document.querySelectorAll('.mat-mdc-dialog-component-host').forEach(host => ng.applyChanges(ng.getComponent(host)));
   const content = document.querySelector('app-transaction-form .dialog-content');
   sessionStorage.setItem('e2e.104.box375', JSON.stringify({ width: innerWidth,
     flag: !!document.querySelector('.type-toggle-container .verify-flag'),
     box: ['left', 'width'].map(k => document.querySelector('app-transaction-form .type-toggle').getBoundingClientRect()[k]),
     content: [content.clientWidth, content.scrollWidth] }));
   // …then step 2's push, with items: [] and receiptDetails: '', and its hand-off of e2e-104-refund-2.png
   ```

   Then read the same four as a separate evaluation, beside the stored
   ones, with `document.documentElement.scrollWidth <=
   document.documentElement.clientWidth` and `window.e2eSaid`. **Pass:** both
   readings are at `width` 375, the first with no flag and the second with
   it, and both boxes read `[25.375, 316.25]`: the group keeps its place and
   width in a phone's column too, within 0.5px. The content reads `[348,
   348]` both times, and nothing scrolls sideways. The type was income
   already, so the scan moved nothing: `said` gains *Receipt scanned
   successfully* alone, and the hold on Groceries stands, which step 4
   shows. Judge each segment's label on one line by a screenshot: a range
   over `.mat-button-toggle-label-content` returns the icon's box and the
   word's at different tops, which a count of tops reads as two lines where
   one shows. Shot: `104-form-toggle-375.png`. Clear the width.
4. **The way back, with real clicks.** At the pane's own width, click
   **Expense**, then read as a separate evaluation, twice, since the
   announcer places a message on a timer of its own (150ms):

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   [f.form.get('type').value, f.form.get('categoryId').value,
     !!document.querySelector('.type-toggle-container .verify-flag'),
     document.querySelector('.cdk-live-announcer-element')?.textContent, window.e2eSaid.at(-1)];
   ```

   **Pass:** `['expense', 'food_groceries', false, 'Category set back to
   Groceries', 'Category set back to Groceries']`: the held category comes
   back with the side it fits, and the form says so. The flag went with the
   click: a type the user changed is theirs. Shot: `104-form-restored.png`.
   Then click **Income**. **Pass:** the type `'income'`, the category `''`,
   and the log's last entry *Category cleared: Groceries is not offered for
   this type*.
5. **Leave.** **Cancel** — nothing is saved — then the vendor read, and the
   arm's end ([A provider that answers from the page](#a-provider-that-answers-from-the-page)).

**What stays in the specs, and why.**

- **The flag and the box.** `transaction-form.component.spec.ts`: *flags a
  doubted type in the checked segment, whose name leads with the flag's
  sentence*, and, under *the type toggle when the scan doubts the type*,
  *keeps the toggle group and the checked segment's label where they stood
  when the type flag appears*, *in the 500px dialog* and *at a 375px phone*
  (a 356px dialog), with the fonts pinned, since Karma serves none.
- **The category a type change clears and brings back.** The same spec:
  *announces the category a type change clears*, *brings a cleared category
  back when the type returns to the side it fits*, *announces the category
  it brings back* and *forgets the category a type change blanked once
  another is chosen*; and, *over a category held for the way back*, a scan
  that moves the type back and names a category of its own for that side,
  which fills it and says nothing set back.
- **The cloud read's direction.** `cloud-llm-provider.base.spec.ts`, under
  *direction*: *files a receipt the model read as a refund as income, its
  type graded for review*, *reads anything but exactly "income" as a
  purchase, with no type grade* and *never reads the direction off the sign
  of the total*. `ai-strategy.service.spec.ts`: *files a refund the cloud
  read off one photo as income, its type grade carried out*. The prompt's
  words, every receipt prompt's alike: `prompt-registry.spec.ts`, *asks
  every receipt prompt for the direction in one set of words, and leaves the
  statement prompt its own*.
- **The save.** `transaction-form.component.spec.ts`, *receipt_confirm for a
  scanned save*.

**What it does not drive.** A save: the form is cancelled, so its
`receipt_confirm` is the spec's. OpenAI's and Claude's `receiptParse`, which
read through the same shared base and prompt as Gemini's
(`cloud-llm-provider.base.spec.ts`, `prompt-registry.spec.ts`). And a keyed model reading
a real refund through the new prompts, which no run has made (ADR 0185's
Known gaps).

**Cleanup.** Step 5: nothing is saved, and the arm ends with the page.

Three shots: the flag at the pane's own width, the toggle at 375px, and the
category set back.

### 105. A refund the cloud reads, through the camera and the wizard

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 104,
in English ([the run order](#emulator-journeys)), with
[a provider that answers from the page](#a-provider-that-answers-from-the-page).
Gemini's itemizer, `receiptItems`, now asks which way the money moved, and
the camera's and the wizard's receipt pipelines carry the answer: a line the
model read as income reaches the review card as Income, flagged, on the
income side's catch-all, and the wizard's categoriser is offered that side
alone. A confirmed import's record counts the photos it could not attach
and the types its reader flagged
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[receipt-import.md](receipt-import.md), [import-fields.md](import-fields.md),
[analytics.md](analytics.md)). The answers and the refused photos are the
page's, state only, diagnostic-grade, and recorded as such; **Process with
AI** in the camera is a real click.

1. **The camera.** Arm on a full load of `/import/file`, then move to
   `/transactions` through the header's router. The add button's **Import
   from Camera** opens the camera dialog. Then, in one console evaluation,
   log the analytics events, push one photo's answer holding two receipts,
   an income kettle and an expense mug, and hand the photo to the library
   picker's input:

   ```js
   const camera = ng.getComponent(document.querySelector('app-camera-capture'));
   const analytics = camera.receiptAttempts.analytics;
   window.e2eEvents = [];
   const send = analytics.send.bind(analytics);
   analytics.send = (name, params) => { window.e2eEvents.push([name, JSON.parse(JSON.stringify(params))]); return send(name, params); };
   const d = new Date();
   const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
   const line = (description, amount, type, receiptId) => ({ date: today, description, amount, type, currency: 'USD',
     receiptId, confidence: 0.9, dateConfidence: 0.9, merchant: 'e2e-105 Shop', category: 'Groceries', receiptTotal: amount });
   window.e2eProvider.answers.push(JSON.stringify([
     line('e2e-105 returned kettle', 24.5, 'income', 1), line('e2e-105 bought mug', 6.4, 'expense', 2)]));
   const canvas = document.createElement('canvas');
   canvas.width = canvas.height = 16;
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([png], 'e2e-105-camera.png', { type: 'image/png' }));
   const input = document.querySelectorAll('app-camera-capture input[type=file]')[1];
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   The second input is the library picker's, `multiple` with no `capture`;
   the first, the camera's, carries `capture="environment"`. `send` is the
   one door every event goes through, ahead of the consent check, so the
   log hears an event whether or not this origin has consented; it is
   protected, and `receiptAttempts` private. The service is the root one:
   arm the log once per load, as the notice log is armed. Flush the dialog,
   then read its content's widths:

   ```js
   const content = document.querySelector('app-camera-capture mat-dialog-content');
   [content.clientWidth, content.scrollWidth];
   ```

   **Pass:** the second no larger than the first: nothing in the dialog
   scrolls sideways.

   **What the first run found.** It read `[500, 548]`: the dialog's content
   scrolled sideways under the photo controls, and the scan mode's badge ran
   past the dialog's edge. A `min-width` of 500px on the dialog's container,
   from 768px up, stood inside a 500px dialog that pads its content 24px a
   side. *fix(ui): the camera dialog keeps its content inside the dialog on a
   tablet or desktop* removed it, and the second run read `[500, 500]`, with
   no scrollbar.

   Press **Process with AI** with a real click. The dialog hands its rows to
   the wizard's review on `/import/file`. Then:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   ({
     step: w.stepper.selectedIndex,
     rows: w.extractedTransactions().map(r => [r.description, r.type, r.suggestedCategoryId, r.categoryConfidence, r.fieldConfidence?.type ?? null]),
     toggles: [...document.querySelectorAll('.transaction-card .type-toggle')].map(toggle =>
       [toggle.querySelector('.verify-flag')?.getAttribute('aria-hidden') ?? null, toggle.getAttribute('aria-label')]),
     requests: window.e2eProvider.requests.map(r => [r.handle, r.inlineDataCount,
       r.text.includes('Return each item as a SEPARATE JSON object'),
       r.text.includes('"receiptCount": number of distinct receipts'),
       r.text.includes('money given back to the customer')]),
     events: window.e2eEvents,
   });
   ```

   **Pass:**
   - `step` 2, the review, with two cards;
   - the kettle `['e2e-105 returned kettle', 'income', 'other_income', 0.3,
     0.5]`: Groceries, named for an income line, moved to the income side's
     catch-all at no more than an answer that resolved to nothing, and the
     type is graded for review. Its toggle reads `['true', …]`, named by the
     sentence and then *Income*, and its chip *Other Income*;
   - the mug `['e2e-105 bought mug', 'expense', 'food_groceries', 0.9,
     null]`, its toggle `[null, 'Expense']`, its chip *Groceries*;
   - `requests` is `[['vision', 1, true, false, true]]`: one request, the
     itemizer's, on the vision handle, carrying the direction's clause. No
     text request: the camera's converter asks no categoriser;
   - `events` is one `receipt_import`, `{ outcome: 'ok', path: 'camera',
     engine: 'cloud', provider: 'gemini', failure: 'none', duration:
     'under_5s' }`.

   Shot: `105-camera-refund-card.png`.
2. **Import, with the photos refused in the page.** Arm the notice log on
   `app-import-wizard` ([In a hidden pane](#in-a-hidden-pane)), then make
   the transaction service refuse the next two writes that carry a photo,
   once with each of the app's own photo refusals:

   ```js
   const tx = ng.getComponent(document.querySelector('app-import-wizard')).importService.transactionService;
   const add = tx.addTransaction.bind(tx);
   const refusals = ['RECEIPT_IMAGE_LIMIT_REACHED', 'RECEIPT_ATTACH_FAILED'];
   tx.addTransaction = (dto, options) => dto.receiptFiles?.length && refusals.length
     ? Promise.reject(new Error(refusals.shift())) : add(dto, options);
   'wrapped';
   ```

   Both rows carry the one photo they were read from, and the importer
   writes a row whose photo is refused again without it, counting the
   refusal (`ai-import.service.ts`, #334). `transactionService` is private.
   **Continue** → **Import 2 Transactions**. **Pass:** the page lands on
   `/transactions`; `window.e2eNotices` holds one notice, `info`, 9000ms,
   *Successfully imported 2 transactions. The transactions were saved, but 1
   receipt photo was not attached — image storage limit reached. The
   transactions were saved, but 1 receipt photo could not be uploaded. You
   can attach it from the transaction.*; and `window.e2eEvents` gains one
   `receipt_confirm`, `{ path: 'camera', engine: 'cloud', type_flagged:
   'one', type_flipped: 'none' }`. Then past the rules, journey 79's step 6
   read with `e2e-79` read as `e2e-105`:

   ```bash
   # e2e-105 bought mug expense food_groceries false
   # e2e-105 returned kettle income other_income false
   ```

   and the record:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/imports?pageSize=100" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const d of (JSON.parse(s).documents??[])){const f=d.fields;if(f.fileName?.stringValue!=="e2e-105-camera.png")continue;console.log(f.fileName.stringValue,f.status?.stringValue,"door",f.door?.stringValue,"skipped",f.receiptsSkipped?.integerValue,"failed",f.receiptsFailed?.integerValue,"flagged",f.typesFlagged?.integerValue,"flipped",f.typesFlipped?.integerValue)}})'
   # e2e-105-camera.png completed door camera skipped 1 failed 1 flagged 1 flipped undefined
   ```

   **Pass:** the kettle is income on `other_income` and the mug an expense
   on `food_groceries`, neither carrying `fieldConfidence`; the record
   counts one photo not attached, one not uploaded and one type flagged,
   and has no flipped count, which a record leaves out at zero.
3. **The wizard's door.** Move to `/import/history` and back to
   `/import/file` through the header's router, which builds a new wizard
   with no hand-off and keeps the arm. Empty the log,
   `window.e2eProvider.requests.length = 0`, then push one photo's answer
   holding one receipt of two income lines, as step 1 builds its lines:
   `e2e-105 returned lamp` at 12 and `e2e-105 returned shade` at 8, both
   `receiptId` 1, merchant `e2e-105 Lamp Shop`, category `Groceries` and
   `receiptTotal` 20. Hand a photo named `e2e-105-wizard.png` to the
   dropzone's input as journey 87's step 4 does, choose **Receipts**, then
   **Process with AI** and **Continue**. Read step 1's `rows` and `toggles`,
   the requests as `[handle, inlineDataCount, itemizer's marker,
   text.includes('Categorize these transactions')]`, and the categoriser's
   list:

   ```js
   const ask = window.e2eProvider.requests.find(r => r.text.includes('Categorize these transactions')).text;
   const start = ask.indexOf('Available categories:');
   ask.slice(start, ask.indexOf('\n\n', start)).split('\n').slice(1).map(line => line.split(':')[0]);
   ```

   **Pass:** one card, `['e2e-105 Lamp Shop', 'income', 'other_income', 0.3,
   0.5]` at 20, its toggle flagged and named by the sentence and *Income*:
   the two lines of one receipt merged under its merchant, and the merge
   graded the refund. The requests are `[['vision', 1, true, false],
   ['text', 0, false, true]]`: the itemizer, then the categoriser, asked
   because Groceries is the other side's. Its list holds the income side
   alone, parents and children, `employment` to
   `other_income_miscellaneous`, and no expense parent, no `food`,
   `transport` or `shopping`. That is journey 46's criterion, readable in
   this venue for the first time, and for the income side. The fake's `[]`
   answers nothing, so the row falls to `other_income` at 0.3. Shot:
   `105-wizard-refund-card.png`. Import is never pressed.
4. **Leave.** The vendor read, and the arm's end
   ([A provider that answers from the page](#a-provider-that-answers-from-the-page)).

**What stays in the specs, and why.**

- **The direction through the itemizer and the merge.**
  `prompt-registry.spec.ts` holds the prompt's words with every receipt
  prompt's; `receipt-consolidation.spec.ts`, under *type grade*, grades a
  lone income line and a merged receipt whose credits outweigh its
  purchases, and leaves a purchase ungraded; `ai-import.service.spec.ts`,
  *carries a type grade an extraction row brings, and invents none for a
  row without one*.
- **Each door against the emulators.** `import-wizard.smoke.spec.ts`: *a
  refund the cloud read through the camera reaches review as income,
  flagged, and is written on the income catch-all* and *a refund photo the
  cloud itemized reaches review as income, flagged on its toggle, and is
  written on the income catch-all*.
- **The categoriser's one side.** `categorization.utils.spec.ts`, under *a
  row type is given*.
- **The counts and the events.** `ai-import.service.spec.ts`, under *the
  reader's type flags*; `firestore-rules.smoke.spec.ts`, *accepts the type
  counts a confirmed receipt records* and *rejects a type count that is not
  a count*; `receipt-attempt.service.spec.ts`, under
  *buildReceiptConfirmPayload*; `import-wizard.component.spec.ts`, under
  *the receipt confirm event*; and `analytics.service.smoke.spec.ts`,
  *should send a receipt confirm's buckets through the real pipeline*.
- **The camera dialog's width.** `camera-capture.component.spec.ts`, under
  *in a 500px dialog*. Karma's window is 756px, under the 768px query, so
  the dialog at 1024px is this journey's.

**What it does not drive.** Several photos at once, which go through the
shared base's `multiImageReceipts`, as OpenAI's and Claude's readers of
these doors do (`cloud-llm-provider.base.spec.ts`, `prompt-registry.spec.ts`,
and the consolidation's specs above); and Gemini's `receiptSummary`, which
no screen reaches (ADR 0185's Known gaps). A real quota or a failed upload:
the page refused the photos.

**Cleanup.** The two rows and the record stay for journey 107 to read, and
go with the emulators at the [teardown](#teardown). The arm ends with the
page (step 4).

Two shots: the camera's flagged card, and the wizard's.

### 106. A second flip, a same-side merge, and a late catalogue

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 105,
in English ([the run order](#emulator-journeys)), with no provider. The
review card now remembers the category a change of side moved, and a flip
back brings it back at its grade; a merge files its survivor through the
same rule whichever side the net lands on; and when the account's
categories arrive after the rows, every row is filed on its own side once,
and said once. A confirmed import's record counts the types its reader
flagged and those flipped
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[receipt-import.md](receipt-import.md), [import-fields.md](import-fields.md),
[accessibility.md](accessibility.md)). The rows reach the card by journey
79's hand-off, converted while the catalogue is emptied in the page, and
step 3 puts a wrong-side id back the same way: state only,
diagnostic-grade, and recorded as such.

1. **Five rows converted with no catalogue.** On `/import/file`, once the
   wizard holds its catalogue, in one console evaluation:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const all = w.categoryService.categories();
   w.categoryService.categories.set([]);
   const today = new Date();
   const row = (description, amount, extra) => ({
     date: today, description, amount, currency: 'USD', confidence: 0.9, source: 'native', ...extra,
   });
   const rows = w.importService.convertStrategyResultToCategories({
     source: 'native', confidence: 0.9, processingTimeMs: 0,
     transactions: [
       row('e2e-106 doubted purchase', 6.4, { type: 'expense', suggestedCategoryId: 'food_groceries',
         fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 } }),
       row('e2e-106 refund', 5, { type: 'income', categoryAttempted: false,
         fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
       row('e2e-106 kept refund', 20, { type: 'income', suggestedCategoryId: 'food_groceries',
         fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
       row('e2e-106 misread refund', 3.3, { type: 'income', categoryAttempted: false,
         fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
       row('e2e-106 plain purchase', 4.2, { type: 'expense', suggestedCategoryId: 'food_groceries',
         fieldConfidence: { amount: 0.8, date: 0.8 } }),
     ],
   });
   w.categoryService.categories.set(all);
   const duplicates = await w.duplicateService.checkDuplicates(rows);
   history.replaceState({
     importResult: {
       source: 'image', fileType: 'receipt_image', fileName: 'e2e-106 hand-off', fileSize: 5, confidence: 0.9,
       warnings: [], duplicates, transactions: w.duplicateService.markDuplicates(rows, duplicates),
     },
     fromCamera: true, door: 'camera', multiImage: true,
   }, '');
   rows.map(r => [r.description, r.type, r.suggestedCategoryId, r.categoryConfidence]);
   ```

   **Pass:** the doubted purchase and the plain purchase on
   `food_groceries` at 0.9, the refund and the misread refund on
   `other_income` at 0.1, and the kept refund, an income, still on
   `food_groceries` at 0.9: an empty catalogue cannot show that Groceries
   is the other side's, so the converter kept it. `categoryService` is
   private, as are `importService` and `duplicateService` (journey 79).
   Then reload, and once the review shows:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   ({
     categories: w.categories().length,
     step: w.stepper.selectedIndex,
     rows: w.extractedTransactions().map(r =>
       [r.description, r.type, r.suggestedCategoryId, r.categoryConfidence, r.movedCategory?.suggestedCategoryId ?? null]),
     live: document.querySelector('.cdk-live-announcer-element')?.textContent,
   });
   ```

   **Pass — the catalogue's arrival files the kept refund on its side.**
   The catalogue is loaded (133 on the first run) and the step is 2, the
   review, with five cards. The kept refund reads `['e2e-106 kept refund',
   'income', 'other_income', 0.3, 'food_groceries']`: moved to the income
   side's catch-all, no higher than 0.3, with Groceries remembered. The
   other four are as converted, with nothing remembered. The live element
   reads *Rows filed under the other side's category moved to this side's
   catch-all now that your categories have loaded*, said once and with no
   count. The load bound the rows before the catalogue arrived, the order
   the arrival is for.
2. **The second flip.** A load drops any wrapper, so arm the analytics log
   now, as journey 105's step 1 does, on the wizard's own
   `ng.getComponent(document.querySelector('app-import-wizard')).analytics`,
   the same root service. Then click the doubted purchase's toggle, and read
   the live element as a separate evaluation. **Pass:** the row reads
   income on `other_income` at 0.3, and the live element *Category for
   e2e-106 doubted purchase changed to Other Income*. Click the toggle
   again, then:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const r = w.extractedTransactions().find(row => row.description === 'e2e-106 doubted purchase');
   const card = [...document.querySelectorAll('.transaction-card')].find(c => c.textContent.includes('e2e-106 doubted purchase'));
   const offers = type => ng.getComponent(card.querySelector('app-category-suggestion'))
     .sortedCategories().some(category => category.type === type);
   ({
     row: [r.type, r.suggestedCategoryId, r.categoryConfidence, r.movedCategory?.suggestedCategoryId ?? null,
       r.typeFlaggedAs ?? null, r.fieldConfidence?.type ?? null],
     flag: !!card.querySelector('.type-toggle .verify-flag'),
     offers: [offers('income'), offers('expense')],
     live: document.querySelector('.cdk-live-announcer-element')?.textContent,
   });
   ```

   **Pass — the flip back brings Groceries back.** `row` is `['expense',
   'food_groceries', 0.9, null, 'expense', null]`: the category the first
   flip moved is back at its old grade and the mark is gone; the side the
   reader flagged, expense, is kept through the second flip; and the type
   grade went with the first. No flag; the menu offers the expense side
   alone, `[false, true]`; and the live element reads *Category for e2e-106
   doubted purchase changed to Groceries*. Before this, a second flip left
   the row on Other, the expense side's catch-all (ADR 0162's Known gaps).
   Shot: `106-second-flip.png`.
3. **A merge on one side.** Step 1's arrival already moved the kept refund,
   so put its wrong-side id back from the page:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   w.extractedTransactions.update(rows => rows.map(r => r.description === 'e2e-106 kept refund'
     ? { ...r, suggestedCategoryId: 'food_groceries', categoryConfidence: 0.9, movedCategory: undefined } : r));
   'put back';
   ```

   Flush the page: the kept refund's chip reads *Groceries*. Then merge the
   refund into the kept refund, both incomes, with the method each target
   in the card's **Merge…** menu calls, `(click)="mergeInto(row, target)"`:

   ```js
   const table = ng.getComponent(document.querySelector('app-transaction-preview-table'));
   const find = description => table.transactions.find(r => r.description === description);
   table.mergeInto(find('e2e-106 refund'), find('e2e-106 kept refund'));
   'merged';
   ```

   Flush, then read
   `w.extractedTransactions().map(r => [r.description, r.type, r.amount, r.suggestedCategoryId, r.categoryConfidence, r.movedCategory?.suggestedCategoryId ?? null])`,
   with `w` bound as above, and the live element as a separate evaluation.
   **Pass:** four rows, and the survivor reads `['e2e-106 kept refund',
   'income', 25, 'other_income', 0.3, 'food_groceries']`: re-filed on the
   side it stays on, as a flip would file it. The live element reads
   *Category for e2e-106 kept refund changed to Other Income*. Before this,
   a merge on one side left a wrong-side category where it was (ADR 0162's
   Known gaps). Shot: `106-merge-refiled.png`.
4. **The misread refund flipped once.** Click its toggle, then read its
   `[type, suggestedCategoryId, categoryConfidence, typeFlaggedAs]` and the
   live element. **Pass:** `['expense', 'other_expense', 0.1, 'income']`:
   the expense side's catch-all at no more than the grade it had, with the
   reader's verdict, income, kept; and *Category for e2e-106 misread refund
   changed to Other*.
5. **Import.** **Continue**. **Pass:** the button reads *Import 3
   Transactions*: the doubted purchase is left out as a duplicate (below).
   Press it. **Pass:** the page lands on `/transactions`, and
   `window.e2eEvents` holds one `receipt_confirm`, `{ path: 'camera', engine:
   'none', type_flagged: 'several', type_flipped: 'one' }`: journey 79's
   hand-off is a camera one with no diagnostics. Then past the rules,
   journey 79's step 6 read with `e2e-79` read as `e2e-106`:

   ```bash
   # e2e-106 kept refund income other_income false
   # e2e-106 misread refund expense other_expense false
   # e2e-106 plain purchase expense food_groceries false
   ```

   and the record:

   ```bash
   curl -s -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/imports?pageSize=100" |
     node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const d of (JSON.parse(s).documents??[])){const f=d.fields;if(f.fileName?.stringValue!=="e2e-106 hand-off")continue;console.log(f.fileName.stringValue,f.status?.stringValue,"success",f.successCount?.integerValue,"skipped",f.skippedCount?.integerValue,"dups",f.duplicatesSkipped?.integerValue,"flagged",f.typesFlagged?.integerValue,"flipped",f.typesFlipped?.integerValue)}})'
   # e2e-106 hand-off completed success 3 skipped 1 dups 1 flagged 2 flipped 1
   ```

   **Pass:** the three rows as listed, none with `fieldConfidence`, and the
   record counting two types flagged and one flipped. The kept refund was
   flagged and stays income; the misread refund was flagged and now stands
   on the other side; the plain purchase was never flagged; the refund
   merged away counts as neither; and the doubted purchase was not written.

   **The duplicate.** On the first run the doubted purchase, an expense of
   6.40 today, was taken as an exact duplicate of journey 79's flipped row,
   `e2e-79 doubted purchase`, an income of 6.40 written the same day: the
   check's exact branch compared the day, the amount and the description,
   and not the type. *fix(import): a refund is never a duplicate of the
   purchase it returns* makes it compare the type too. On the fixed tree
   the doubted purchase meets journey 105's mug instead, an expense of 6.40
   written the same day, which the check takes as a likely duplicate (the
   same day, amount and side), so the import still writes three. The second
   run read it in the venue: before pressing Import, the doubted purchase's
   check,
   `w.duplicateChecks().find(c => c.transactionId === w.extractedTransactions().find(r => r.description === 'e2e-106 doubted purchase').id)`,
   had `matchType` `'likely'`, against journey 105's mug.

**What stays in the specs, and why.**

- **The card.** `transaction-preview-table.component.spec.ts`: *brings the
  category a flip moved back, at its grade, when the row is flipped back*,
  *keeps the reader's verdict through a second flip*, *announces a category
  a flip back brings back*, *re-files a survivor still holding the other
  side's category when the net stays on its side* and *announces a category
  a same-side merge moved*; and the describe *TransactionPreviewTableComponent,
  its catalogue arriving after its rows*, which files a row on its side
  once the catalogue arrives after the rows painted, files them silently
  when it arrives with the first binding, and leaves them alone when a
  loaded catalogue changes again.
- **The marks and the counts.** `import-review.utils.spec.ts`, under *the
  type the reader flagged*, and its split and merge cases for both marks;
  `ai-import.service.spec.ts`, under *the reader's type flags*.
- **The arrival against the emulators.** `import-wizard.smoke.spec.ts`: *a
  hand-off row filed before the categories loaded moves to its side when
  the wizard's catalogue arrives, and says so once*.
- **The duplicate.** `duplicate-detection.service.spec.ts`: *never marks a
  refund a duplicate of the purchase it returns, though the day, the amount
  and the description match*, and its case in
  `duplicate-detection.smoke.spec.ts`.

**What it does not drive.** The card at 375px: a reload at the size, which
the `BreakpointObserver` trap asks for, starts the review over from the rows
as handed, and journey 79's step 5 reads the same card there. The merge
menu's own click: step 3 calls what it calls. And a catalogue that changes
once loaded, a category edited in another tab, for which the merge's
re-file is the guard.

**Cleanup.** The three rows and the record stay for journey 107 to read,
and go with the emulators at the [teardown](#teardown).

Two shots: the doubted purchase after its second flip, and the merged
survivor.

### 107. Import History counts what the review saw

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 106,
in English ([the run order](#emulator-journeys)), with no provider. A
completed import's card now draws a tile for every count its record carries:
*Photos not attached* and *Photos not uploaded* beside *Duplicates
skipped*, which the duplicates tile is now called, and *Type flagged* and
*Type changed* for the two new counts. A tile's caption may break at its
edge, and its text is centred
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[import-fields.md](import-fields.md), [ui-overflow.md](ui-overflow.md)).
It reads the records journeys 105 and 106 wrote.

1. **In English.** Move to `/import/history`, flush it, then:

   ```js
   const read = name => {
     const card = [...document.querySelectorAll('.history-item')].find(c => c.textContent.includes(name));
     return card && {
       stats: [...card.querySelectorAll('.stat')].map(s =>
         [s.querySelector('.label')?.textContent.trim(), s.querySelector('.value')?.textContent.trim()]),
       chips: [...card.querySelectorAll('mat-chip, .mat-mdc-chip')].map(c => c.textContent.trim()),
     };
   };
   [read('e2e-105-camera.png'), read('e2e-106 hand-off')];
   ```

   **Pass:** journey 105's card, chips *Completed*, *Receipt*, its size,
   *Cloud AI*, *Gemini* and *Under 1 s*, reads *Transactions* 2, *Income*
   +$24.50, *Expense* -$6.40, *Photos not attached* 1, *Photos not uploaded*
   1 and *Type flagged* 1, and draws no *Type changed* tile. Journey 106's,
   chips *Completed*, *Receipt* and 5 B, reads *Transactions* 3, *Income*
   +$25.00, *Expense* -$7.50, *Duplicates skipped* 1, *Type flagged* 2 and
   *Type changed* 1, and draws no photo tile. A first read in a hidden pane
   can come back empty: flush and read again. Shot:
   `107-history-counts-en.png`.
2. **In Japanese and in Traditional Chinese.** Settings → Profile →
   **Language** → 日本語, as journey 91's step 2 does, then `/import/history`
   and step 1's read. **Pass:** the same figures, under *添付されなかった写真*,
   *アップロードできなかった写真*, *スキップした重複*, *要確認の種類* and
   *変更した種類*, and no tile reading English. Shot:
   `107-history-counts-ja.png`. Then 繁體中文: *未附加的照片*, *無法上傳的照片*,
   *已跳過重複項目*, *需確認類型* and *已變更類型*. Shot:
   `107-history-counts-tc.png`. Then **Language** → **English**. The first
   run did not run this step on these two cards; it read the two type
   tiles' labels in both languages on journey 79's record, with journey 91.
3. **At 375px, reloaded at the size.** Set the pane's width to 375px and
   reload `/import/history` at it, since the `BreakpointObserver` may not
   hear an emulated resize; then read only. Load the checkout's own
   axe-core and define `audit` as journey 77 does, then:

   ```js
   const cards = [...document.querySelectorAll('.history-item')].filter(c => /e2e-10[56]/.test(c.textContent));
   const out = [];
   for (const card of cards) {
     out.push([card.scrollWidth <= card.clientWidth + 1,
       [...card.querySelectorAll('.stat')].every(s => s.scrollWidth <= s.clientWidth + 1),
       Math.round(card.getBoundingClientRect().width), await audit(card)]);
   }
   [innerWidth, document.documentElement.scrollWidth <= document.documentElement.clientWidth, out];
   ```

   **Pass:** `[375, true, [[true, true, 303, []], [true, true, 303, []]]]`:
   nothing scrolls sideways, each card and every tile in it fits, each card
   is 303px wide, and axe finds nothing on either. Shot:
   `107-history-375.png`. Clear the width.

**What stays in the specs, and why.**

- **The tiles.** `import-history.component.spec.ts`, under *the counts a
  record carries*: the photo tiles, the duplicates label, the type tiles,
  the tiles a record without those counts does not draw, and *draws a tile
  for every optional count a completed record can carry*, the gate; and
  *keeps every tile of a record with photo counters inside the card at
  343px*. `import-history.component.smoke.spec.ts`: *a stored record's
  photo counters render on their own tiles* and *a stored record's type
  counts render on their own tiles*.
- **The record's shape.** `firestore-rules.smoke.spec.ts`: *accepts the
  type counts a confirmed receipt records*, and *rejects a type count that
  is not a count*, on the create and on the completion update.
- **The labels.** `translation-keys.spec.ts` holds ja and tc to the keys,
  and `contrast:check` scores the figures on `--surface-muted`.

**What it does not drive.** The cards in the dark theme, whose figures'
pairs `contrast:check` scores; and a record whose photos a real quota or a
real upload refused, since journey 105's page refused them.

**Cleanup.** The language is back on English (step 2). The records and the
rows go with the emulators at the [teardown](#teardown).

Four shots: the two cards in English, in Japanese and in Traditional
Chinese, and at 375px.

### 108. A queued refund drains onto its own side

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 107,
in English ([the run order](#emulator-journeys)), with
[a provider that answers from the page](#a-provider-that-answers-from-the-page)
and the queue empty, as journey 99's cleanup leaves it. The drain reads a
queued photo through the same cloud reader as the form, so a refund it reads
is now filed as income. And the reader resolves the category it names
against the account's catalogue once that has loaded, and the shipped one
until then, so a refund named for the expense side lands on the income
side's catch-all even while the category signal is empty, where every name
used to resolve to `other_expense`
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
[receipt-import.md](receipt-import.md)). The drain still writes unreviewed
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)'s
Known gaps). The answer and the emptied signal are the page's, state only,
diagnostic-grade, and recorded as such.

1. **A scan queued.** Arm on a full load of `/import/file`. Read the
   queue's count first:

   ```js
   (await ng.getComponent(document.querySelector('app-import-wizard')).importService.offlineQueue.getPendingImages()).length;
   ```

   **Pass:** 0. Then journey 87's step 4, with the image named
   `e2e-108-receipt.png`: offline, **Receipts**, **Process with AI**. Keep
   the pane in view until the scan is queued: a tab turning visible checks
   reachability again and puts the app back online. **Pass:** the offline
   card, *1 image queued for processing when online*; one entry,
   `'pending'`, `retryCount` 0; and `window.e2eProvider.requests` empty.
2. **The drain over an emptied signal.** Push a refund's answer as journey
   104's step 2 does, with `merchant: 'e2e-108 refund desk'`, `amount: 9.99`,
   `items: []`, `receiptDetails: ''`, `suggestedCategory: 'Groceries'` and
   `type: 'income'`. Then, in one evaluation, empty the category signal and
   bring the app back online, the event the queue drains on:

   ```js
   ng.getComponent(document.querySelector('app-import-wizard')).categoryService.categories.set([]);
   window.dispatchEvent(new Event('online'));
   'online';
   ```

   Then read, in separate evaluations until it stops changing:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   [(await w.importService.offlineQueue.getPendingImages()).length, w.categoryService.categories().length,
     window.e2eProvider.requests.map(r => [r.handle, r.inlineDataCount, r.text.includes('"receiptCount": number of distinct receipts')])];
   ```

   **Pass:** `[0, 0, [['text', 1, true]]]`. The queue is empty, and the
   signal is still empty: that is the step's control, and a signal the
   listener refilled before the drain read it makes the step inconclusive,
   never a pass. One vision request, `receiptParse` on the text handle. The
   bring-up the reconnection starts reads the patched key, which keeps
   Gemini up through it.
3. **Past the rules.** Journey 79's step 6 read, with `e2e-79` read as
   `e2e-108`. **Pass:** `e2e-108 refund desk income other_income false`: an
   income on the income side's catch-all, and no grade written, since the
   drain writes the row unreviewed. Groceries could not ride onto an
   income row, and with the signal empty the shipped catalogue answered
   for the account's. Then the vendor read and the arm's end
   ([A provider that answers from the page](#a-provider-that-answers-from-the-page)),
   and on `/transactions` the row. Shot: `108-drained-refund.png`.

**What stays in the specs, and why.**

- **The drain's filing.** `offline-queue-processor.service.spec.ts`: *files
  a cloud-read refund named for the expense side under the income catch-all
  while the account's categories have not loaded*, and *keeps an expense
  row's id no catalogue holds*. `offline-queue-processor.service.smoke.spec.ts`:
  *drains a refund the cloud read off one photo as income through the real
  strategy, its type grade unwritten*.
- **The catalogue it reads.** `category.service.spec.ts`, under
  *categoriesOrDefaults*: *answers the shipped catalogue until the account's
  has loaded, then the account's*; and `cloud-llm-provider.base.spec.ts`,
  *resolves a receipt's category name against the shipped catalogue while
  the account's has not loaded*.

**What it does not drive.** A drain read on the device, which no browser
has; and a review of the drained row, which has none (ADR 0185's Known
gaps).

**Cleanup.** The queue is empty (step 2). The row goes with the emulators at
the [teardown](#teardown).

One shot: the drained row on `/transactions`.

### 109. A shared file lands in the upload area

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 108,
in English ([the run order](#emulator-journeys)), with no provider. A file
shared from another app used to reach the wizard's selection and never the
dropzone's list: the upload area showed nothing while **Process with AI**
was enabled, and the next pick or remove dropped the shared file without a
word. A share the gate refused was dropped unsaid, one made while the wizard
was open waited for a later load, and two photos both named `image.jpg`
showed one preview twice. A share now lands on the upload area as a pick
does, its row, thumbnail and selection together; one made with the wizard
open joins the same list; the shares the gate refuses are named in the
dropzone's alert; and each row keeps its own preview, whatever its name
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
[share-import.md](share-import.md), [accessibility.md](accessibility.md),
[ui-overflow.md](ui-overflow.md)). Real clicks are made at the pane's own
width; 375px and 1280px are reads only, by emulation.

**The stash, written from the page.** The pane cannot send the share
target's POST, so each step writes the stash rows the way the worker's
`stashFiles` does (`public/share-target-sw.js`): a row per file in the
`pending` store of the `homeaccount-share-intake` database, version 2, keyed
by `id`, with the file's `name`, `type` and `blob`, its `receivedAt`, and as
`userId` the owner the app publishes to the `session` store's `current`
row. Then a full load of `/import/file?source=share`, the address the
worker redirects to. From the stash on, every step is the app's own code.
Ids are `share-e2e-109-<n>`, numbered in the order the steps seed them: the
stash hands its rows back in key order, which compares the ids as text, so
the alert names them in that order and an id of 10 sorts before 9. Start
the write, and read its flag in a **second** evaluation, as
[Signing in a seeded account](#signing-in-a-seeded-account) does; `SHARES`
is what each step edits:

```js
const tile = (colour, type) => new Promise(done => {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 64, 64);
  c.toBlob(done, type);
});
// [id, name, type, blob], one per row, in the worker's row shape.
const SHARES = async () => [['share-e2e-109-1', 'e2e-109-shared.png', 'image/png', await tile('#2e7d32', 'image/png')]];
sessionStorage.setItem('e2e.109', 'writing');
SHARES().then(shares => {
  const open = indexedDB.open('homeaccount-share-intake', 2);
  open.onupgradeneeded = () => {
    for (const store of ['pending', 'session']) {
      if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store, { keyPath: 'id' });
    }
  };
  open.onerror = () => sessionStorage.setItem('e2e.109', 'failed to open');
  open.onsuccess = () => {
    const db = open.result;
    const tx = db.transaction(['pending', 'session'], 'readwrite');
    let owner = null;
    const session = tx.objectStore('session').get('current');
    session.onsuccess = () => {
      owner = session.result?.userId ?? null;
      for (const [id, name, type, blob] of shares) {
        const row = { id, name, type, blob, receivedAt: Date.now() };
        if (owner) row.userId = owner;
        tx.objectStore('pending').put(row);
      }
    };
    tx.oncomplete = () => { db.close(); sessionStorage.setItem('e2e.109', `written ${shares.length}, ${owner ? 'owned' : 'ownerless'}`); };
    tx.onerror = () => { db.close(); sessionStorage.setItem('e2e.109', 'failed'); };
  };
});
'started';
```

Then `sessionStorage.getItem('e2e.109')`. **Pass:** `'written N, owned'`,
with N the rows the step seeded: the app has published Alex's uid to the
session store, and every row carries it. An ownerless row would still be
claimed for 30 minutes (`SHARE_CLAIM_WINDOW_MS`), but that is not this
journey's case.

**The read**, after each load or action, once flushed
([In a hidden pane](#in-a-hidden-pane)):

```js
const w = ng.getComponent(document.querySelector('app-import-wizard'));
const zone = ng.getComponent(document.querySelector('app-file-dropzone'));
const banner = document.querySelector('app-file-dropzone .error-banner');
({
  rows: [...document.querySelectorAll('app-file-dropzone .file-name')].map(n => n.textContent.trim()),
  thumbs: [...document.querySelectorAll('app-file-dropzone .file-thumbnail img')].map(i => i.getAttribute('src')),
  selection: w.selectedFiles().map(f => f.name),
  sameFiles: zone.selectedFiles().length === w.selectedFiles().length && zone.selectedFiles().every((f, i) => f === w.selectedFiles()[i]),
  processDisabled: document.querySelector('.upload-step .step-actions button').disabled,
  alert: banner && [banner.getAttribute('role'), banner.querySelector('.error-message').textContent.trim()],
  snackbars: document.querySelectorAll('.snackbar-error').length,
});
```

`sameFiles` asks whether the zone lists the very files the wizard holds.

**The stash's count**, in two evaluations the same way:

```js
sessionStorage.setItem('e2e.109.left', 'reading');
const open = indexedDB.open('homeaccount-share-intake', 2);
open.onsuccess = () => {
  const db = open.result;
  const n = db.transaction('pending').objectStore('pending').count();
  n.onsuccess = () => { db.close(); sessionStorage.setItem('e2e.109.left', String(n.result)); };
};
'started';
```

then `sessionStorage.getItem('e2e.109.left')`.

1. **One shared photo.** The write as above, then the full load. **Pass:**
   rows and selection `['e2e-109-shared.png']`, one thumbnail, a `blob:`
   URL; `sameFiles` `true`, `processDisabled` `false`, `alert` `null` and
   `snackbars` 0; and the stash's count `'0'`. The zone used to list
   nothing here, rows and thumbnails `[]` and `sameFiles` `false`, with
   **Process with AI** enabled over a file it did not show. Shot:
   `109-shared-row.png`.
2. **A file picked after it.** A CSV through the input's change handler,
   as journey 88's step 6 hands its file over:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File(['date,description,amount\n2026-10-01,e2e-109 coffee,-4.50\n'], 'e2e-109-statement.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   **Pass:** rows and selection both
   `['e2e-109-shared.png', 'e2e-109-statement.csv']`, and `sameFiles` `true`.
   The pick used to emit the zone's list alone, and the selection read
   `['e2e-109-statement.csv']`.
3. **That file removed.** A real click on **Remove file 1
   (e2e-109-statement.csv)**, the CSV's row's remove button, numbered among
   the files that are not photos. **Pass:**
   rows and selection `['e2e-109-shared.png']`, `sameFiles` `true` and
   `processDisabled` `false`. Shot: `109-after-remove.png`.
4. **A share made while the wizard is open**, diagnostic-grade. Keep the
   wizard, `window.e2eWizard = ng.getComponent(document.querySelector('app-import-wizard'))`,
   then write `e2e-109-second.png` as `share-e2e-109-2`, a tile of another
   colour, and read `'written 1, owned'`. With no load, make the call iOS's
   `pendingSharesChanged` listener makes:

   ```js
   await ng.getComponent(document.querySelector('app-import-wizard')).shareIntake.navigateIfPending();
   'asked';
   ```

   **Pass:** rows and selection
   `['e2e-109-shared.png', 'e2e-109-second.png']`, `sameFiles` `true`;
   `ng.getComponent(document.querySelector('app-import-wizard')) === window.e2eWizard`
   is `true`, the same wizard; `location.pathname + location.search` reads
   `'/import/file'`; and the stash's count `'0'`. The router reuses the
   open wizard, which used to read its query params once and leave the
   share for a later load; it now drains each share the params bring.
   `shareIntake` and `navigateIfPending` are private, TypeScript's word,
   which the running page does not enforce, as journey 14 says. The call is
   made from the console, so the step is diagnostic-grade: on the web the
   worker's redirect is a full load, and the open wizard is iOS's path.
   Shot: `109-second-share.png`.
5. **Shares the gate refuses.** Write, in id order:

   ```js
   const SHARES = async () => [
     ['share-e2e-109-3', 'e2e-109-big.png', 'image/png', new Blob([new Uint8Array(11 * 1024 * 1024)], { type: 'image/png' })],
     ['share-e2e-109-4', 'e2e-109-empty.pdf', 'application/pdf', new Blob([], { type: 'application/pdf' })],
     ['share-e2e-109-5', 'e2e-109-backup.json', 'application/json', new Blob(['{"transactions":[]}'], { type: 'application/json' })],
     ['share-e2e-109-6', 'e2e-109-run.exe', 'application/octet-stream', new Blob(['MZ'], { type: 'application/octet-stream' })],
   ];
   ```

   then the full load. **Pass:** `alert`
   `['alert', 'e2e-109-big.png is larger than the 10 MB limit. e2e-109-empty.pdf is empty. e2e-109-backup.json is a backup: pick it here to import it. e2e-109-run.exe is not a supported file type']`,
   a sentence per file in the stash's key order, each the share gate's
   reason (`shareRefusal`), in the dropzone's own words where the dropzone
   has a refusal of its own (too large, an unsupported type); rows and
   selection `[]`, and
   `processDisabled` `true`; `snackbars` 0, since these shares arrived and
   none was lost (journey 83's step 4 is the lost one);
   `location.pathname + location.search` `'/import/file'`; and the stash's
   count `'0'`. The banner has been brought into view:

   ```js
   const r = document.querySelector('app-file-dropzone .error-banner').getBoundingClientRect();
   [Math.round(r.top), Math.floor(r.bottom), innerHeight];
   ```

   **Pass:** the top 0 or more and the bottom no greater than
   `innerHeight`, the banner inside the window; the first run read it from
   679 to 768 in a 768px window. These shares used to be dropped with
   nothing said.
   Shot: `109-refused-share.png`.

   Then the alert in the reader's language. Switch the language with
   journey 101's call, `{ language: 'ja' }`, in this tab — a tab's profile
   does not follow a preference written in another — and read the alert's
   text again; then `{ language: 'tc' }`. **Pass:** with no load, the alert
   names the same four files in each catalog's sentences, joined by the
   catalog's 。 (`common.sentenceSeparator`), with no `. ` anywhere. It used
   to keep the language it was raised in, and to join its sentences with
   `. ` in every language. Then `{ language: 'en' }`, and a reload shows
   English held.
6. **Two photos of one name.** Write two rows named `image.jpg`, typed
   `image/jpeg`, from `tile('#c62828', 'image/jpeg')` and
   `tile('#1565c0', 'image/jpeg')`, as `share-e2e-109-7` and
   `share-e2e-109-8`; then the full load. Read the wizard's tiles beside
   the read:

   ```js
   [...document.querySelectorAll('.upload-step .preview-item img')].map(i => i.getAttribute('src'));
   ```

   **Pass:** rows `['image.jpg', 'image.jpg']` and `sameFiles` `true`, two
   distinct `blob:` URLs among the zone's thumbnails and two among the
   wizard's tiles, and the console holds no new `NG0955`, Angular's warning
   for two rows under one key. The rows' buttons:

   ```js
   [...document.querySelectorAll('app-file-dropzone .file-item button')].map(b => b.getAttribute('aria-label'));
   ```

   **Pass:** `['Move photo 1 (image.jpg) up', 'Move photo 1 (image.jpg) down', 'Remove photo 1 (image.jpg)', 'Move photo 2 (image.jpg) up', 'Move photo 2 (image.jpg) down', 'Remove photo 2 (image.jpg)']`:
   each names its photo by its place among the photos, the number its badge
   shows, and its name, where every row's used to read *Move up*, *Move
   down* and *Remove* alike. Switched as in step 5, the same read, in the
   next evaluation rather than the one that switches (the catalogue lands
   after the switch returns), gives the catalog's names, `1枚目の写真（image.jpg）を上へ移動` first in Japanese,
   and `將第 1 張照片（image.jpg）上移` first and `移除第 2 張照片（image.jpg）`
   last in Traditional Chinese; then back to English. Shot:
   `109-same-name.png`. Then a real click on **Remove photo 2 (image.jpg)**.
   **Pass:** the thumbnails read exactly
   `[<the first row's src read before>]`. The two rows used to share one
   preview, and removing either blanked the other.
7. **A photo row at a phone's width**, reads only. Set the pane to 375px.
   Write `e2e-109-shared.png`, `tile('#2e7d32', 'image/png')`, as
   `share-e2e-109-9` and `image.jpg`, `tile('#c62828', 'image/jpeg')`, as
   `share-e2e-109-10`, and do the full load at that width, since the
   `BreakpointObserver` may not hear an emulated resize. Then:

   ```js
   const rows = [...document.querySelectorAll('app-file-dropzone .file-item')].map(item => {
     const info = item.querySelector('.file-info');
     const name = item.querySelector('.file-name');
     const arrows = item.querySelector('.reorder-controls').getBoundingClientRect();
     return [getComputedStyle(item).display, Math.round(info.getBoundingClientRect().width),
       name.scrollWidth <= name.clientWidth, info.scrollWidth <= info.clientWidth,
       arrows.top >= info.getBoundingClientRect().bottom];
   });
   [innerWidth, document.documentElement.scrollWidth, rows];
   ```

   **Pass:** `[375, 375, [['grid', 129, true, true, true], ['grid', 129, true, true, true]]]`:
   the page is 375px wide; under a list narrower than 400px each photo row is
   a grid that puts its arrows and its remove button under the name, in the
   order Tab reaches them, which keeps a 129px column; the name fits it, its
   `scrollWidth` its `clientWidth`, and so do its size and type, the column's
   `scrollWidth` its own `clientWidth`. The column used to be 51px, the name
   broke over four lines, and its size and type ran past the column's edge,
   under the arrows. Set 1280px and read again, with no load: the rule is a
   container query on the list, which is wider than 400px at 1280px whichever
   layout the observer holds. **Pass:** each row `'flex'`, and `false` last,
   its arrows beside the name. Clear the width.

   The name's line count depends on the font, and the pass never counts
   lines: the pane draws the name in PT Sans at 14px, where
   `e2e-109-shared.png` is 120px and takes one line of its 129px column,
   and Karma's pinned Verdana breaks the same name in two. The column's
   width does not depend on the font. The dropzone's spec holds a floor
   under it at its own host's width, in *gives a multi-image row's name a
   column it reads in, and keeps the size and type inside it*, and the
   1280px row in *keeps a multi-image row on one line where the list has
   room*.

**What stays in the specs, and why.**

- **The drain onto the zone.** `import-wizard.component.spec.ts`, under *a
  shared file, on the zone*, renders each step's reading: *lists a shared
  file on the zone, its thumbnail with it, and selects that same file*,
  *keeps a shared file through the next pick, and when that pick is
  removed*, *adopts a share made while the wizard is open onto the same
  zone*, *names a share the gate refused in the zone's alert, and selects
  nothing for it*, *says a lost share in the snackbar and a refused one in
  the zone, each once* and *gives two shared photos of one name a thumbnail
  each, on the zone and in the wizard*. It also holds what no step drives:
  *keeps a file picked before the stash answered, beside the shared one*,
  the three cases that leave a share pending while the review holds rows,
  an import is being written or a run is under way, and *mints no previews
  for a share that answers after the wizard is gone*.
  `import-wizard.smoke.spec.ts`, over the real stash: *puts a stashed share
  on the dropzone and in the selection, and names the ones the gate
  refused* and *drains a second share into the wizard already open, beside
  the first*.
- **The zone's side.** `file-dropzone.component.spec.ts`, under *adopt*:
  *takes files its host received elsewhere onto the list, previews minted,
  without emitting*, *hands the next pick the adopted files with it* and
  *names the files a gate upstream refused in its banner, in its own words
  and ahead of its own refusals*. Through its own template: *names each
  row's remove and move buttons by the file's place and name*, *rewrites a
  standing refusal in the language the reader switches to*, *gives two
  photos of one name a row and a thumbnail each, and keeps the first one's
  when the second goes*, and, under *at a phone's width*, *gives a
  multi-image row's name a column it reads in, and keeps the size and type
  inside it*. Under *a pick that mixes photos and a CSV*, *names carry the
  badge's number in* en, ja and tc. The separator: *joins them with a Latin
  stop and a space in en, and 。 alone in ja and tc*.
- **The gate.** `share-intake.service.spec.ts`: *hands back oversized,
  unsupported, backup and empty files as refused, each with its reason*,
  *refuses a file for the reason the dropzone would give before calling it
  empty*, *names no share past the claim window among the refused*, and
  *navigates to the wizard when a signed-in session finds a stash*.

**What it does not drive.** The share target's POST, which the pane cannot
send, so neither the worker's own stash write nor its redirect, nor its
`error=1`, which journey 83's step 4 reads; the iOS Share Extension and its
plugin, whose `pendingSharesChanged` step 4 stands in for; a share made
signed out, which reaches the wizard through `ShareIntakeService`'s sign-in
effect on the next load of any page; a share the busy guard leaves waiting,
and one past the claim window (ADR 0186's Known gaps); and **Process with
AI** on a shared photo, which needs a provider.

**Cleanup.** Each load drained the stash, and steps 1, 4 and 5 read it
empty. The language is back on English (steps 5 and 6), its switches the
only writes that reached the emulators, and they go at the
[teardown](#teardown). The width is cleared (step 7). The stash database
stays in the origin until the next pre-flight's check 8.

Five shots: the shared row, the list after the remove, the second share
beside the first, the refused shares' alert, and two photos of one name.

### 110. The shipped parser on a rendered review card (diagnostic-grade)

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 109,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. A device reads a receipt's text with the shipped parser
(`receipt-text-parser.ts`). It used to take a regular price printed in
parentheses under the total for the total, and to read a priced line's
count and price as a date. It now reads the total past such an aside and
grades it under the bar, so the card asks about the amount, and a date
stops at a currency sign and a line break. A device row's amount and date
flags now name the scan rather than quoting a percentage nothing measured
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md),
[receipt-import.md](receipt-import.md), [dates.md](dates.md)). No browser
has Vision or Apple's on-device model, so each step stands in for the two
Capacitor bridges on a child of the app's own `NativeReceiptService`, which
stays untouched, and hands the reading to the review card through the
camera's converter, duplicate check and hand-off, as journey 79 does. The
whole journey is state only, diagnostic-grade, and recorded as such: what
reaches the parser is the text a step writes, never a photo read.

1. **A total over a regular price in parentheses.** Wait until the wizard
   holds its catalogue, as journey 79's step 1 does. Then, in one console
   evaluation:

   ```js
   const w = ng.getComponent(document.querySelector('app-import-wizard'));
   const native = w.importService.strategyService.nativeReceipt;
   const d = new Date();
   const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
   const text = `e2e-516 Harbour Supplies\n${day}\nTotal: $120.50\n(Reg $150.00)`;
   // The two Capacitor bridges, stood in for on a child; the service the app holds is untouched.
   const device = Object.create(native, {
     visionOcr: { value: {
       isAvailable: async () => ({ available: true }),
       recognizeText: async () => ({ text, blocks: [], confidence: 0.9, blockCount: 4 }),
     } },
     appleIntelligence: { value: { isModelAvailable: () => false } },
   });
   const read = await device.processImage(new File([new Uint8Array([1])], 'e2e-516.jpg', { type: 'image/jpeg' }));
   const rows = w.importService.convertStrategyResultToCategories(read);
   const duplicates = await w.duplicateService.checkDuplicates(rows);
   history.replaceState({
     importResult: {
       source: 'image', fileType: 'receipt_image', fileName: 'e2e-516.jpg', fileSize: 1, confidence: read.confidence,
       warnings: [], duplicates, transactions: w.duplicateService.markDuplicates(rows, duplicates),
     },
     fromCamera: true, door: 'camera', multiImage: false,
   }, '');
   [read.transactions[0].amount, JSON.stringify(read.transactions[0].fieldConfidence), rows[0].readOnDevice];
   ```

   **Pass:** `[120.5, '{"amount":0.6,"date":0.9,"type":0.3}', true]`: the
   total read past the aside and graded under the bar of 0.7, the day's date
   at 0.9, the type graded 0.3 because a reading that passes an aside asks
   which way the money moved
   ([ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)),
   and the row marked as read on the device. The parser used to read 150
   at 0.8, with no flag. `importService`, `duplicateService`,
   `strategyService` and `nativeReceipt` are private — TypeScript's word,
   which the running page does not enforce, as journey 14 says.

   Reload. **Pass:** the wizard opens on Review with one card; a reload
   that lands on the dropzone has lost the hand-off, so write it again.
   Then:

   ```js
   const card = document.querySelector('.transaction-card');
   ({
     amount: card.querySelector('.amount-text')?.textContent.trim(),
     flag: card.querySelector('.amount-section .verify-flag')?.getAttribute('aria-label') ?? null,
     dateFlag: !!card.querySelector('.date-chip .verify-flag'),
     check: card.querySelector('.card-select input')?.getAttribute('aria-label'),
   });
   ```

   **Pass:** amount `'-$120.50'`; `flag` *Double-check this amount — the
   scan could not read it for certain*, where a device row's flag used to
   say *the AI was only 60% sure*, with no model in the lane; `dateFlag`
   `false`, the date being today's; and `check` *Select e2e-516 Harbour
   Supplies*, the row's checkbox named for its row, where it used to have
   no name. Shot: `110-aside-flag.png`. Switched as journey 109's step 5
   does, the flag reads *この金額を確認してください。スキャンでは確実に読み取れませんでした*
   in Japanese and *請再確認此金額，掃描無法確定是否讀取正確* in Traditional Chinese,
   and the checkbox *e2e-516 Harbour Suppliesを選択* and
   *勾選「e2e-516 Harbour Supplies」*; then back to English. Leave without
   importing: `history.replaceState({}, '')` and a reload.
2. **A priced line over its total.** Step 1's evaluation with `text` set to
   `` `e2e-515 Harbour Supplies\nRope 1 $10.00\nTotal: $10.00\n01/15/2026` ``,
   its date printed year last. **Pass:**
   `[10, '{"amount":0.8,"date":0.9}', true]`: the date printed under the
   total, 15 January 2026, read at 0.9, and the priced line never read as a
   date. The amount told the two parsers apart on no form of this text; the
   date does. The parser used to read a date in 2000 off the priced line
   (`1 $10`, 10 January 2000, at 0.3), which the import then moved to today,
   flagged. With a date printed year first, as step 1's is, neither
   parser's date reader looks at the priced line. Reload, and step 1's card
   read. **Pass:** amount `'-$10.00'` and `flag` `null`, the amount asked
   about by nothing; and `dateFlag` `true`, for the day rather than the
   reading: the camera door files every row as a receipt, and the card asks
   about a receipt dated another day than today whatever read it, its date
   chip saying *This receipt is dated …, not today*. Shot:
   `110-priced-line.png`. Leave the same way.
3. **The model lane.** Step 1's evaluation, with step 1's text, without
   the `history.replaceState`, and with `appleIntelligence` answered as a
   model that agrees on the total:

   ```js
   appleIntelligence: { value: {
     isModelAvailable: () => true,
     parseReceiptText: async () => ({ merchant: 'e2e-516 Harbour Supplies', date: day, amount: 120.5, currency: 'USD', category: '', details: '' }),
   } },
   ```

   **Pass:** `[120.5, '{"amount":0.6,"date":0.8,"type":0.3}', true]`: the
   model's agreement keeps the parser's grade for a total read past an aside, so
   the amount stays under the bar, flagged; the date takes the model's 0.8.
   On 26.10.180 the parser read the aside, 150, and disputed the model's
   120.50 at 0.5, flagged. With the aside rule alone, agreement would have
   lifted 120.50 to 0.8; the lane keeps it at the parser's 0.6.

**What stays in the specs, and why.**

- **The readings.** `receipt-text-parser.spec.ts`, under *a labelled aside
  in parentheses*: *reads the total beside a regular price in parentheses,
  flagged*, with the aside's other shapes beside it; and under *date
  extraction*, *beside a price*: *reads a priced line with its sign before
  the price as money, never as a date*.
- **The device lane.** `native-receipt.service.spec.ts`, under *regex
  fallback parsing*: *should flag a total read past a regular price in
  parentheses below the verify threshold* and *reads the date printed under
  a priced line, and the price above it*; and under *Apple Intelligence
  parsing*, *field confidence*: *keeps the text parser's grade when it read
  the same total past an aside*.
- **The card.** `import-wizard.smoke.spec.ts`, through the real converter
  and hand-off: *an on-device scan whose total sits over a regular price in
  parentheses reaches the review card with its amount flagged* and *an
  on-device scan of a priced line with its sign before the price reaches
  the review card with the price as its amount and no flag on it*.
  `transaction-preview-table.component.spec.ts`: *names the doubted amount
  of a device reading by the scan on the flag a screen reader hears*.

**What it does not drive.** A device: Vision and Apple's model answer from
the page, so no photo is read and no model asked; the camera dialog's own
capture, whose hand-off the steps build; the form's Scan Receipt over the
same reader, whose device flags `transaction-form.component.spec.ts` holds;
and an import, which no step makes.

**Cleanup.** Each card is left without importing, and the duplicate check
only reads. The language is back on English (step 1), its switches the
only writes that reached the emulators, and they go at the
[teardown](#teardown).

Two shots: the aside's flagged card and the priced line's unflagged one.

### 111. The upload area's one control

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 110,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. The empty upload area was a `role="button"` with a tab stop
of its own, wrapped round its **Browse Files** button: Tab met two stops that
did one thing, Enter on Browse opened the picker twice, Space never reached
Browse, and the zone made Browse, the hint and the file types its
presentational children. The zone is now no control. Browse is its one tab
stop, described by the hint; a pointer click anywhere on the empty zone asks
the picker once, from the component's host, and a click on the list once a
file is picked asks nothing; and while Browse has keyboard focus the zone
draws the ring, 2px at a 2px offset and 3px under high contrast, with
Browse's own cleared
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[accessibility.md](accessibility.md), [receipt-import.md](receipt-import.md)).
Real clicks and keys are made at the pane's own width.

**The picker, counted.** A real click on the zone opens the operating
system's file picker, which no step may leave standing, so the hidden
input's `click()` is counted and never called through. Arm the count once
per load, in one evaluation:

```js
window.e2eNativeClick ??= HTMLInputElement.prototype.click;
window.e2ePicks = [];
window.e2eTargets = [];
HTMLInputElement.prototype.click = function () { window.e2ePicks.push(this.type); };
const PARTS = ['title', 'file-type', 'browse-btn', 'subtitle', 'add-more-btn', 'remove-btn', 'file-item', 'dropzone'];
document.addEventListener('click', e =>
  window.e2eTargets.push(PARTS.find(p => e.target.closest(`.${p}`)) ?? e.target.tagName.toLowerCase()), true);
'counting';
```

After each press or click, read and reset it as a separate evaluation:

```js
const read = [window.e2ePicks, window.e2eTargets];
window.e2ePicks = []; window.e2eTargets = [];
read;
```

`e2ePicks` holds one `'file'` for each time the zone asked its input, and
`e2eTargets` the part of the page each click landed in, the first of
`PARTS` that holds its target, so a click meant for the zone's padding is
known to have reached the zone and nothing inside it. Take every point from
an element's rect, never from a screenshot, whose pixels need not be CSS
pixels. A load puts the native `click()` back, and so does

```js
HTMLInputElement.prototype.click = window.e2eNativeClick;
String(HTMLInputElement.prototype.click).includes('[native code]');
```

which reads `true`.

**The list**, read after each pick, drop or press, once flushed
([In a hidden pane](#in-a-hidden-pane)); journey 112 reads it too:

```js
const rows = [...document.querySelectorAll('app-file-dropzone .file-item')];
({
  rows: rows.map(r => r.querySelector('.file-name').textContent.trim()),
  badges: rows.map(r => r.querySelector('.image-number')?.textContent.trim() ?? null),
  arrows: rows.map(r => [...r.querySelectorAll('.reorder-btn')].map(b => b.disabled)),
  names: rows.map(r => [...r.querySelectorAll('button')].map(b => b.getAttribute('aria-label'))),
  drag: rows.map(r => [r.classList.contains('cdk-drag') && !r.classList.contains('cdk-drag-disabled'),
    !!r.querySelector('.drag-handle')]),
  banner: !!document.querySelector('app-file-dropzone .error-banner'),
});
```

`arrows` is each row's up and down arrow, `true` where it is disabled, and
`drag` whether the row can be dragged and has a handle. A row that is no
photo is no drag item at all, so it carries neither `cdk-drag` nor
`cdk-drag-disabled`, and the read asks for the first before the second
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)):
the absent `cdk-drag-disabled` alone read a CSV's row as draggable.

1. **One tab stop.** Focus the stepper's first header from the console,
   `document.querySelector('.mat-step-header').focus()`, then press **Tab**
   once — a real key, so the browser takes the focus that follows as
   keyboard focus — and read:

   ```js
   document.getAnimations().forEach(a => { try { a.finish(); } catch {} });
   const zone = document.querySelector('app-file-dropzone .dropzone');
   const browse = zone.querySelector('.browse-btn');
   const style = getComputedStyle(zone);
   const hint = document.getElementById(browse.getAttribute('aria-describedby'));
   ({
     focused: document.activeElement === browse && browse.matches(':focus-visible'),
     zone: ['role', 'tabindex', 'aria-label'].map(a => zone.getAttribute(a)),
     ring: [style.outlineStyle, style.outlineWidth, style.outlineOffset],
     own: getComputedStyle(browse).outlineStyle,
     indicator: getComputedStyle(browse.querySelector(':scope > .mat-focus-indicator'), '::before').display,
     name: browse.querySelector('.mdc-button__label').textContent.trim(),
     icon: browse.querySelector('mat-icon').getAttribute('aria-hidden'),
     hint: !!hint && zone.contains(hint) && hint.textContent.trim(),
   });
   ```

   **Pass:** `focused` `true`; `zone` `[null, null, null]`, no role, no tab
   stop and no name; `ring` `['solid', '2px', '2px']`, drawn round the zone,
   and `own` and `indicator` both `'none'`, so one ring shows: Browse's own
   outline is cleared, and so is the focus indicator every other Material
   button draws inside itself since
   [ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md);
   `name` *Browse Files*, its glyph `'true'`, hidden; and `hint` *Supports
   CSV, PDF, images, and JSON backups*, the hint inside the zone that
   Browse's `aria-describedby` names, `dropzone-hint-<n>`. Tab used to land
   on the zone itself, and a second Tab on Browse. Read Browse's words from
   `.mdc-button__label`, not by walking its child nodes
   ([In a hidden pane](#in-a-hidden-pane)). The
   first run read the ring's colour as `rgb(63, 81, 181)`. The read
   finishes the page's animations first: the zone eases every property it
   changes, its outline included, and a hidden pane holds a transition at
   its first frame ([Panes and viewports](#panes-and-viewports)). Read
   without that, straight after the real Enter that took the last file in
   journey 112's step 4, the fourth run's ring gave `['solid', '3px', '0px']`
   in the text's colour, `rgb(17, 24, 39)`, and the settled read after the
   finish gave `['solid', '2px', '2px']` in `rgb(63, 81, 181)`. Shot:
   `111-browse-ring.png`, the ring round the zone and none on Browse.
2. **One request a press or a click.** Arm the count. With Browse still
   focused, press **Enter**, a real key, and read the count; then **Space**,
   reading `[scrollY, document.querySelector('.main-container').scrollTop]`
   before it and after. **Pass:** `[['file'], ['browse-btn']]` for each key,
   one request through Browse's own press, and Space moves neither scroll
   position. That last is a check only where `.main-container` can scroll,
   its `scrollHeight` above its `clientHeight`; at 1024×768 the second run
   read 967 against 768. Then the points, with the page as it loaded:

   ```js
   const zone = document.querySelector('app-file-dropzone .dropzone');
   const z = zone.getBoundingClientRect();
   const c = zone.querySelector('.dropzone-content').getBoundingClientRect();
   const mid = el => { const r = el.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; };
   const points = {
     title: mid(zone.querySelector('.title')),
     chips: [...zone.querySelectorAll('.file-type')].map(mid),
     padding: [[Math.round((z.left + c.left) / 2), Math.round(z.top + z.height / 2)],
       [Math.round(z.left + z.width / 2), Math.round((z.top + c.top) / 2)],
       [Math.round((c.right + z.right) / 2), Math.round(z.top + z.height / 2)]],
     browse: mid(zone.querySelector('.browse-btn .mdc-button__label')),
     outside: mid(document.querySelector('.wizard-header .subtitle')),
   };
   [points, Object.values(points).flat(Infinity).every((v, i) => i % 2 === 0 || (v > 0 && v < innerHeight))];
   ```

   The last value is `true`, every point inside the window; on a 768px
   window it was. Make a real click at each, reading the count after each.
   **Pass:** the title, `[['file'], ['title']]`; each of the four chips,
   `[['file'], ['file-type']]`; the zone's padding on the left, at the top
   and on the right, `[['file'], ['dropzone']]` each; Browse's label,
   `[['file'], ['browse-btn']]`, one request and not two, since a click from
   a control inside the zone is that control's own; and the subtitle above
   the step, outside the zone, `[[], ['subtitle']]`.
3. **A CSV dropped, and the list it leaves.** The frame round the zone takes
   the drop, so the event bubbles from the zone, with a file built as
   journey 88's step 6 builds its own:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File(['date,description,amount\n2026-10-01,e2e-111 coffee,-4.50\n'], 'e2e-111.csv', { type: 'text/csv' }));
   document.querySelector('app-file-dropzone .dropzone')
     .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
   'dropped';
   ```

   **Pass:** the list reads `rows` `['e2e-111.csv']`, `badges` `[null]`,
   `arrows` `[[]]`, `names` `[['Remove file 1 (e2e-111.csv)']]`, `drag`
   `[[false, false]]` and `banner` `false`. Shot: `111-csv-dropped.png`.
   Then real clicks on the list: the file's name (`.file-name`), the row's
   body (`.file-info`), and the zone's padding beside the list, halfway
   between the zone's left edge and the list's. **Pass:** `[[], ['file-item']]`
   for the two on the row and `[[], ['dropzone']]` beside it: once a file is
   picked the zone asks nothing, and adding more is **Add more files**'s. A
   real click on **Add more files**. **Pass:** `[['file'], ['add-more-btn']]`,
   once: the button stops nothing, and the host leaves a picked zone alone.
   A real click on **Remove file 1 (e2e-111.csv)**. **Pass:**
   `[[], ['remove-btn']]`, and the empty zone is back with **Browse Files**
   in it. Flush, and read in a later evaluation
   `[document.activeElement.tagName, document.activeElement.classList.contains('browse-btn')]`.
   **Pass:** `['BUTTON', true]`, focus on Browse. The remove takes its own
   focus out with its row, and the second run met focus on `<body>` here,
   before *fix(a11y): keyboard focus stays on the file list when a file is
   removed, and on Browse once none is left* handed it on. The focus lands
   after the next render, which a hidden pane may hold: read again in a later
   evaluation, and where it still reads `BODY` with the pane hidden, record
   that read unjudged, the dropzone's spec holding it. The third run, in a
   hidden pane, read Browse on the first evaluation after this click, and
   never read `BODY`. Where rows stay after the one removed, as after a
   middle row's remove, the first evaluation after a real click can still
   find the clicked remove focused, its row not yet drawn again, and the
   next finds the settled focus.
4. **The ring under high contrast.** Switch it on as
   [Switching the theme](#switching-the-theme) says, noting
   `highContrast()` first (`false` on the first run), and read
   `.high-contrast` on the root in a later evaluation. Focus the step
   header and press **Tab** once again, then read step 1's object and the
   room the step's clip leaves:

   ```js
   const zone = document.querySelector('app-file-dropzone .dropzone');
   const clip = zone.closest('.mat-horizontal-content-container').getBoundingClientRect();
   const box = zone.getBoundingClientRect();
   [box.top - clip.top, clip.right - box.right, clip.bottom - box.bottom, box.left - clip.left].map(Math.round);
   ```

   **Pass:** `focused` `true`, `ring` `['solid', '3px', '2px']`, a ring of 5,
   `own` and `indicator` `'none'`, and every side of the room at least 5:
   the first run read `[8, 24, 149, 24]` (journey 79's step 5 reads the
   same room at 375px, where the sides are 5). A zoom on the zone shows the
   ring whole, outside its dashed border. Shot:
   `111-ring-high-contrast.png`. Then `setHighContrast(false)`, and read the
   class gone.
5. **In Japanese.** Switch the language with journey 101's call,
   `{ language: 'ja' }`, in this tab, and read step 1's object again.
   **Pass:** `name` *ファイルを選択*, `hint` *CSV、PDF、画像、JSON
   バックアップに対応*, and `zone` still `[null, null, null]`. Shot:
   `111-ja.png`. Then `{ language: 'en' }`, and a reload shows English
   held, *Browse Files*.

**What stays in the specs, and why.**

- **The one control.** `file-dropzone.component.spec.ts`, through its own
  template: *offers Browse as the empty zone's one control, described by the
  hint*, *keeps one tab stop on the empty zone, Browse*, under *a key
  pressed on Browse* *opens the picker once for Enter* and *opens the picker
  once for Space, through Browse's own press*, *opens the picker once for a
  click on Browse*, *opens the picker once for a click anywhere on the empty
  zone, and not from the file list*, *opens the picker once for a click on
  Add more*, *opens nothing from the refusal banner*, and *opens the picker
  from a zone rendered inside a link of the page's own*. The input's own
  click, which bubbles back out through the zone, is made only by a call
  through, which the count never makes: *asks the input once a click,
  though the input's own click bubbles back out through the zone* holds it.
  Under *focus after a row is removed*, *hands focus to Browse when Enter
  removes the only file*; a click, step 3's, is handed on the same way. And
  *removes one file for an Enter held down on a remove*: the repeats of a
  key held across the hand-off press nothing where focus lands, so one file
  of three goes and the picker is never asked.
- **The ring.** *rings the zone while Browse has keyboard focus, 3px under
  high contrast, and clears Browse's own*, its outline and its focus
  indicator both. A real keyboard's
  `:focus-visible` and the clip at a real width are what the journey adds.
- **The step under axe.** `import-wizard.component.spec.ts`, under *the
  empty upload step, under the axe sweep*: *finds nothing on the step* and
  *scores the empty zone's title, hint, file types and Browse for contrast*,
  in either scheme. `app.smoke.spec.ts`'s walkthrough opens the empty
  `/import/file` and sweeps the upload area's contents in view.
- **The drop.** `import-wizard.smoke.spec.ts`: *a CSV dropped on the empty
  upload area imports into the ledger*, through to the rows the emulator
  holds.

**What it does not drive.** The picker itself, which no step calls through
to, so what it would hand back is what journey 88's input recipe hands; a
file dragged in from the desktop, for which the drop built in the page
stands in, and the zone's mark while a drag is over it, which the dropzone's
spec holds in *marks the zone while a drag is over it*; the Data page's
backup upload area, whose one request a press or a click and whose
cancelled Space `data-management.component.spec.ts` holds, under *the backup
upload area, pressed or clicked*; and a screen reader's own reading of
Browse's description.

**Cleanup.** The CSV was removed (step 3) and nothing was imported. The
input's `click()` is native again after the last load, high contrast is off
(step 4) and the language is back on English (step 5), its switches the only
writes that reached the emulators, and they go at the
[teardown](#teardown).

Four shots: Browse's ring, the dropped CSV's row, the ring under high
contrast, and the zone in Japanese.

### 112. Photos numbered among photos

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 111,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. In a pick that mixed photos and a CSV, the badges, the move
arrows and the buttons' names counted every file: with a CSV first the
photos read 2 and 3, a photo's arrow swapped it with the CSV beside it, and
in `[a, csv, b]` b's up arrow gave `[a, b, csv]`. Photos are now numbered
among photos, in place: the files keep the order they were picked in, a
photo's move or drop steps past a row that is no photo, and such a row is
never dragged and never moves. A photo's buttons read *Move photo N (name)
up*, *… down* and *Remove photo N (name)*, N its badge; any other file's
remove reads *Remove file N (name)*, N its place among the files that are
not photos
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[receipt-import.md](receipt-import.md), [accessibility.md](accessibility.md)).
Such a row is no drag item at all now, so a photo dragged past it no longer
slides it aside until the drop, and a drop's two indices count the photos
alone
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md);
journey 122 reads the row still mid-drag).
Every pick goes through the dropzone's hidden input, as journey 88's step 6
hands its file over. The picker is counted as journey 111 counts it, armed
after each load, and `e2ePicks` reads `[]` after every step: nothing here
asks the picker. Each read is journey 111's list read. Real clicks, keys and
the drag are made at the pane's own width.

1. **A CSV, then two photos.** The CSV first:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File(['date,description,amount\n2026-10-01,e2e-112 coffee,-4.50\n'], 'e2e-112.csv', { type: 'text/csv' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   Then, as a second evaluation, two tiles built in the page:

   ```js
   const tile = colour => new Promise(done => {
     const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
     const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 16, 16);
     c.toBlob(done, 'image/png');
   });
   const dt = new DataTransfer();
   dt.items.add(new File([await tile('#c62828')], 'e2e-112-a.png', { type: 'image/png' }));
   dt.items.add(new File([await tile('#1565c0')], 'e2e-112-b.png', { type: 'image/png' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   **Pass:** `rows` `['e2e-112.csv', 'e2e-112-a.png', 'e2e-112-b.png']`;
   `badges` `[null, '1', '2']`; `arrows`
   `[[], [true, false], [false, true]]`, photo 1's up and the last photo's
   down disabled; `names`
   `[['Remove file 1 (e2e-112.csv)'], ['Move photo 1 (e2e-112-a.png) up', 'Move photo 1 (e2e-112-a.png) down', 'Remove photo 1 (e2e-112-a.png)'], ['Move photo 2 (e2e-112-b.png) up', 'Move photo 2 (e2e-112-b.png) down', 'Remove photo 2 (e2e-112-b.png)']]`;
   and `drag` `[[false, false], [true, true], [true, true]]`, the CSV's row
   neither draggable nor handled. Shot: `112-csv-then-two-photos.png`.

   **A real drag.** Log the list's drop, then take the two points:

   ```js
   const zone = ng.getComponent(document.querySelector('app-file-dropzone'));
   window.e2eDrops = [];
   const drop = zone.onFileDrop.bind(zone);
   zone.onFileDrop = event => { window.e2eDrops.push([event.previousIndex, event.currentIndex]); return drop(event); };
   const rows = [...document.querySelectorAll('app-file-dropzone .file-item')];
   const handle = rows[2].querySelector('.drag-handle').getBoundingClientRect();
   const onto = rows[1].getBoundingClientRect();
   [[Math.round(handle.left + handle.width / 2), Math.round(handle.top + handle.height / 2)],
     [Math.round(handle.left + handle.width / 2), Math.round(onto.top + onto.height / 2)]];
   ```

   Drag photo 2 by its handle from the first point to the second, the
   middle of photo 1's row, as a real pointer: press, move at least twice,
   release. Aim at photo 1's row, not the CSV's above it: CDK sorts only
   among its drag items, and a pointer over a row that is none sorts
   nothing, so a photo carried onto the CSV's row without crossing photo
   1's drops where it started, as the dropzone's spec holds.
   **Pass:** `window.e2eDrops` `[[1, 0]]`, photo 2 to the first place among
   the photos; `rows`
   `['e2e-112.csv', 'e2e-112-b.png', 'e2e-112-a.png']`, the CSV still at
   index 0 and the two photos swapped; `badges` and `arrows` as before; and
   `names` renumbered, *Move photo 1 (e2e-112-b.png) up* first among the
   photos' and *Remove photo 2 (e2e-112-a.png)* last. Nothing of the drag
   is left:

   ```js
   [document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder').length,
     [...document.querySelectorAll('app-file-dropzone .file-item')].map(r => getComputedStyle(r).transform)];
   ```

   **Pass:** `[0, ['none', 'none', 'none']]`. CDK slides aside only its drag
   items, the photos' rows; the CSV's row is none, and holds its place
   throughout. The drop moves photo 2 to the first place among the photos
   and writes them back into the photos' own rows. While the CSV's row was a
   drag item that was only disabled, a photo dragged past it slid it aside,
   and it snapped back at the drop. Shot:
   `112-after-handle-drag.png`.

   **In Japanese and Traditional Chinese.** Switched as journey 109's step
   5 does, with no load. **Pass:** `names` in Japanese
   `[['1番目のファイル（e2e-112.csv）を削除'], ['1枚目の写真（e2e-112-b.png）を上へ移動', '1枚目の写真（e2e-112-b.png）を下へ移動', '1枚目の写真（e2e-112-b.png）を削除'], ['2枚目の写真（e2e-112-a.png）を上へ移動', '2枚目の写真（e2e-112-a.png）を下へ移動', '2枚目の写真（e2e-112-a.png）を削除']]`,
   and in Traditional Chinese
   `[['移除第 1 個檔案（e2e-112.csv）'], ['將第 1 張照片（e2e-112-b.png）上移', '將第 1 張照片（e2e-112-b.png）下移', '移除第 1 張照片（e2e-112-b.png）'], ['將第 2 張照片（e2e-112-a.png）上移', '將第 2 張照片（e2e-112-a.png）下移', '移除第 2 張照片（e2e-112-a.png）']]`:
   Japanese counts a photo with 枚目 and a file with 番目, Traditional
   Chinese with 張 and 個. The multi-image hint above the list stays whole,
   two lines in Japanese and one in Traditional Chinese:
   `document.querySelector('app-file-dropzone .multi-image-hint span')`'s
   `scrollWidth` is no larger than its `clientWidth`. Shots: `112-ja.png`
   and `112-tc.png`. Then back to English.
2. **A CSV between two photos.** Reload, arm the count, and pick three files
   at once, in this order:

   ```js
   const tile = colour => new Promise(done => {
     const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
     const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 16, 16);
     c.toBlob(done, 'image/png');
   });
   const dt = new DataTransfer();
   dt.items.add(new File([await tile('#c62828')], 'e2e-112-a.png', { type: 'image/png' }));
   dt.items.add(new File(['date,description,amount\n2026-10-01,e2e-112 coffee,-4.50\n'], 'e2e-112.csv', { type: 'text/csv' }));
   dt.items.add(new File([await tile('#1565c0')], 'e2e-112-b.png', { type: 'image/png' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   **Pass:** `rows` `['e2e-112-a.png', 'e2e-112.csv', 'e2e-112-b.png']`;
   `badges` `['1', null, '2']`, the photos 1 and 2 either side of the CSV;
   `arrows` `[[true, false], [], [false, true]]`; and `names` led by *Move
   photo 1 (e2e-112-a.png) up*, then *Remove file 1 (e2e-112.csv)*, then
   *Move photo 2 (e2e-112-b.png) up*. Shot: `112-a-csv-b.png`. Then a real
   click on **Move photo 2 (e2e-112-b.png) up**. **Pass:** `rows`
   `['e2e-112-b.png', 'e2e-112.csv', 'e2e-112-a.png']`, the CSV unmoved at
   index 1; `badges` `['1', null, '2']`; `names` renumbered, *Move photo 1
   (e2e-112-b.png) up* in the first row and *Move photo 2 (e2e-112-a.png)
   up* in the last; and `e2ePicks` `[]`. The arrow used to swap b with
   the CSV beside it. Shot: `112-after-up-click.png`.
3. **Focus after a move to either end.** From step 2's list, focus **Move
   photo 1 (e2e-112-b.png) down** from the console,
   `document.querySelector('[aria-label="Move photo 1 (e2e-112-b.png) down"]').focus()`,
   and press **Enter**, a real key. Flush, and read in a later evaluation:

   ```js
   [[...document.querySelectorAll('app-file-dropzone .file-name')].map(n => n.textContent.trim()),
     document.activeElement.getAttribute('aria-label') ?? document.activeElement.tagName];
   ```

   **Pass:** `[['e2e-112-a.png', 'e2e-112.csv', 'e2e-112-b.png'], 'Move photo 2 (e2e-112-b.png) up']`:
   the moved photo is last, the arrow pressed is disabled there, and focus
   is on that row's other arrow. Press **Enter** again. **Pass:**
   `[['e2e-112-b.png', 'e2e-112.csv', 'e2e-112-a.png'], 'Move photo 1 (e2e-112-b.png) down']`.
   The first run met focus on `<body>` after each such move: a disabled
   button gives its focus up, and with two photos every move ends at an
   end. *fix(a11y): keyboard focus stays with a photo moved to either end of
   the list* puts it back on the moved photo's row, and a run after the fix
   is the first to read it. The focus lands after the next render, which a
   hidden pane may hold: read again in a later evaluation, and where it still
   reads `BODY` with the pane hidden, record the step unjudged, the
   dropzone's spec holding it ([Panes and viewports](#panes-and-viewports)).
4. **Focus after a remove.** From step 3's list, focus **Remove file 1
   (e2e-112.csv)** from the console,
   `document.querySelector('[aria-label="Remove file 1 (e2e-112.csv)"]').focus()`,
   and press **Enter** once, a real key. Flush, and read step 3's pair in a
   later evaluation. **Pass:**
   `[['e2e-112-b.png', 'e2e-112-a.png'], 'Remove photo 2 (e2e-112-a.png)']`:
   the CSV is gone, and focus is on the remove of the row that took its
   place. Press **Enter** again. **Pass:**
   `[['e2e-112-b.png'], 'Remove photo 1 (e2e-112-b.png)']`, the row before,
   since the row removed was the last. Press **Enter** once more. **Pass:**
   `[[], 'BUTTON']`, `document.activeElement.matches('.browse-btn:focus-visible')`
   `true`, so the empty zone draws its ring, and `e2ePicks`
   `[]`: the press that took the last file did not reach Browse. The second
   run met focus on `<body>` after every remove, a real click's and a real
   Enter's: a focused button taken out with its row gives its focus to the
   page. *fix(a11y): keyboard focus stays on the file list when a file is
   removed, and on Browse once none is left* hands it on, and a run after the
   fix is the first to read it. Step 3's hidden-pane caveat holds here too.
   Press each Enter once. A key held down presses once as well: the
   hand-off drops the repeats of Enter and Space until the key is let go.
   Each repeat used to remove the next file, down to Browse, and the repeat
   after that asked the picker. A pane cannot hold a key down, so the
   dropzone's spec holds that. Nor does a burst of presses stand in for a
   held key: a key sent to the pane more than once arrives as separate
   presses, each with `event.repeat` `false`, and each a fresh press the
   guard lets through. In a hidden pane a burst also outruns the render.
   With a CSV and two photos listed, the fourth run's three presses on the
   first remove took two files, the third landing on a remove whose file
   had gone and whose row was not yet drawn away. With the three picked
   again, its two presses on the first photo's down arrow moved it once, to
   the end, the second finding the arrow not yet disabled. The guard drops
   only the presses marked `repeat`, so neither is its doing, and neither
   may be read as a pass: record a held key unjudged.

**What stays in the specs, and why.**

- **The numbers and the moves.** `file-dropzone.component.spec.ts`, under *a
  pick that mixes photos and a CSV*: *with a CSV picked first, the badges
  read 1 and 2 and the first photo's up arrow is disabled*, *with two photos
  before a CSV, the second photo's down arrow is disabled*, *a photo's arrow
  swaps it with the photo beside it, a CSV picked between them kept below
  the photos*, *a drop reorders photos among
  themselves* and *a downward drop reorders photos among themselves*, each
  handing `onFileDrop` the photos' own indices, *a drop on the CSV's row
  leaves the list as it was*, *offers no drag on a non-photo row*, whose
  drag items are the photos alone, *keeps a CSV's row below the photos
  while a photo is dragged onto the one above it* and *moves nothing for a
  photo dropped on the CSV's
  row*, both through mouse events the spec dispatches past CDK's start,
  *names two CSVs of one name apart, and the photo among the photos*, and
  *names carry the badge's number in* en, ja and tc. Under
  *focus after a photo moves*, its six cases, among them *hands focus to
  Move up when Enter moves a photo to the last place*, *follows a photo a
  click moves to the first place, a CSV picked between the photos* and
  *moves a photo one place
  for an Enter held down on its arrow*, which used to send it to one end and
  back for as long as the key was held. Under *focus after a row is
  removed*, its nine: *moves no focus when an unfocused remove is pressed,
  as a WebKit tap leaves it*, *moves no focus from an arrow the zone still
  shows when an unfocused remove is pressed*, *hands focus to the next
  row's remove when Enter removes a row between two*, *hands focus to the
  row before when a click on a focused remove, as a click in Chrome leaves
  it, removes the last row*, *hands focus on from a removed photo's focused
  remove, clicked, to the remove of the CSV that takes its place*, *hands
  focus to Browse when Enter removes the only file*, *hands focus to Browse
  when a click on the only file's focused remove, as a click in Chrome
  leaves it, removes it*, *removes one file for an Enter held down on a
  remove* and *removes the next file on a fresh Enter once the held one is
  let go (pin)*. A real pointer through CDK's drag threshold, and a real
  key, are what the journey adds; a held key is the spec's alone.
- **The order sent.** `import-wizard.component.spec.ts`: *sends the photos
  in badge order once a photo is moved past a CSV*.
  `import-wizard.smoke.spec.ts`: *a mixed pick confirms its photos in the
  order their badges show*, each stored receipt image's bytes read back
  from the Storage emulator against its photo, and *a photo dragged by its
  handle past the CSV is read where it was dropped, the CSV held still*, on
  the real wizard.

**What it does not drive.** **Process with AI** on the photos, which needs a
provider, and the order they are read in, which the smoke holds; a touch
drag, which [D1](#d1-a-touch-drag-in-the-upload-list) drives on the iPhone
simulator; a tap on a remove, which
[D2](#d2-a-tap-on-a-remove) drives there; focus after a drag, which moves
none, being a pointer gesture; and the
camera's own image list, whose names `camera-capture.component.spec.ts`
holds, *names each photo's arrows and remove by the photo's number in* en,
ja and tc.

**Cleanup.** Nothing was imported; each load dropped the picks. The language
is back on English (step 1), its switches the only writes that reached the
emulators, and they go at the [teardown](#teardown).

Six shots: the CSV and two photos, the list after the drag, the names in
Japanese and in Traditional Chinese, the CSV between two photos, and the list
after the up arrow.

### 113. A goal card at rest, and its names

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 112,
in English ([the run order](#emulator-journeys)), with no provider. The goal
card's secondary lines — the target date and its glyph, the target, the
linked breakdown, the status, the items' count, each item's amount and the
note — and the Goals tab's hint rested in a fade, an opacity of 0.7 to 0.8
over the text's own colour. Each now rests in the muted token at full
opacity, and `opacity:check` fails a resting fade. A done item's name is
read beside them, as the line that already rested in the muted token. The
card's Edit and Delete were named *Edit* and *Delete* on every card; each
now names its goal
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[goals.md](goals.md), [accessibility.md](accessibility.md)). Alex has no goal
with every part the card draws, so the journey writes one past the rules, as
journey 100 writes its own: a project with a target, a manual contribution,
a linked amount, a target date, a done and an open item, and a note. The
linked amount is the counter the card reads; no ledger row is linked.

```bash
node --input-type=module -e '
const [FS, uid] = process.argv.slice(1);
const now = new Date();
const target = new Date(now); target.setMonth(target.getMonth() + 3, 15); target.setHours(12, 0, 0, 0);
const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) });
const t = d => ({ timestampValue: d.toISOString() }), b = v => ({ booleanValue: v });
const item = (name, amount, done) => ({ mapValue: { fields: { name: s(name), amount: n(amount), done: b(done) } } });
const fields = { userId: s(uid), kind: s("project"), name: s("e2e-113-goal"), targetAmount: n(500),
  contributedAmount: n(120), linkedAmount: n(30), currency: s("USD"), targetDate: t(target),
  items: { arrayValue: { values: [item("e2e-113 done item", 80, true), item("e2e-113 open item", 150, false)] } },
  note: s("e2e-113 a note on the goal"), isActive: b(true), createdAt: t(now), updatedAt: t(now) };
const res = await fetch(`${FS}/users/${uid}/goals/e2e-113-goal`, { method: "PATCH",
  headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
  body: JSON.stringify({ fields }) });
console.log(res.status);' "$FS" <alex-uid>
# 200
```

**The probe**, pasted after [Reading a painted colour](#reading-a-painted-colour)'s
helpers in every evaluation that measures; journey 114 uses it too:

```js
const muted = el => {
  const probe = el.parentElement.appendChild(document.createElement('span'));
  probe.style.color = 'var(--text-muted)';
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
};
const chain = el => { let o = 1; for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
const line = el => [getComputedStyle(el).opacity, chain(el), getComputedStyle(el).color === muted(el), ratio(el)];
```

`line(el)` is the element's own opacity, the opacity of its whole chain,
whether its colour is the muted token as resolved where it sits, under the
same root classes, and its painted ratio.

1. **Every resting line, in light.** Load `/budgets?tab=goals` as a full
   load — the page reads `?tab=` once, as it is built — and wait for the
   card. It reads the target date three months out with its `event` glyph,
   */ $500.00*, *$120.00 manual · $30.00 from transactions*, *$350.00 to
   go*, *1 of 2 bought*, *$80.00* and *$150.00*, the done item struck
   through, and the note; the hint above the grid reads *Save toward
   targets and plan projects*. Then:

   ```js
   const card = [...document.querySelectorAll('app-goal-progress-card')]
     .find(c => c.querySelector('.goal-name')?.textContent.trim() === 'e2e-113-goal');
   const lines = ['.goal-date', '.goal-date mat-icon', '.target', '.linked-breakdown', '.status',
     '.items-count', '.item-amount', '.item-label.done', '.goal-note'];
   [...lines.flatMap(s => [...card.querySelectorAll(s)].map(el => [s, ...line(el)])),
     ['.goals-hint', ...line(document.querySelector('app-goals .goals-hint'))]];
   ```

   **Pass:** ten rows for the card, `.item-amount` twice, and one for the
   hint, each `['1', 1, true, r]`: the line and its whole chain at full
   opacity, its colour the muted token, and `r` at least 6.8. The first run
   read `--text-muted` `#4b5563`, `rgb(75, 85, 99)` on every line, and `r`
   6.82 on the card's `rgb(244, 242, 252)` and 6.93 for the hint on the
   page's `rgb(245, 245, 245)`. Nothing else under the tab rests faded:

   ```js
   [...document.querySelectorAll('app-goals *')]
     .filter(el => Number(getComputedStyle(el).opacity) < 1).map(el => el.getAttribute('class'));
   ```

   **Pass:** only Material's checkbox internals, `mdc-checkbox__native-control`,
   `mdc-checkbox__ripple`, `mdc-checkbox__mixedmark` and
   `mdc-checkbox__checkmark`, at 0 by design. Shot: `113-goal-light.png`.
2. **Dark, and high contrast.** Switch the theme and high contrast as
   [Switching the theme](#switching-the-theme) says, the preference noted
   first, reading the classes in a later evaluation each time, and run step
   1's read in each palette: dark, then dark with high contrast, then light
   with high contrast. **Pass:** every row `['1', 1, true, r]`, with `r` at
   least 7.2 in dark, and higher under high contrast than without it. The
   first run read, for the card and the hint:
   - dark, `--text-muted` `#a3a9b5`: 7.27 on `rgb(26, 27, 34)` and 7.94 on
     `rgb(18, 18, 18)`;
   - dark with high contrast, `#e5e7eb`: 13.86 and 15.13;
   - light with high contrast, `#374151`: 9.30 and 9.45.

   Shots: `113-goal-dark.png`, `113-goal-dark-hc.png` and
   `113-goal-light-hc.png`. Then light with high contrast off, the classes
   read back.
3. **The card's Edit and Delete.**

   ```js
   const card = [...document.querySelectorAll('app-goal-progress-card')]
     .find(c => c.querySelector('.goal-name')?.textContent.trim() === 'e2e-113-goal');
   [...card.querySelectorAll('.goal-actions button')].map(b =>
     [b.getAttribute('aria-label'), b.getAttribute('aria-labelledby'), b.querySelector('mat-icon').getAttribute('aria-hidden')]);
   ```

   **Pass:** `[['Edit e2e-113-goal', null, 'true'], ['Delete e2e-113-goal', null, 'true']]`.
   Switched as journey 109's step 5 does, the names read
   *「e2e-113-goal」を編集* and *「e2e-113-goal」を削除* in Japanese, and
   *編輯「e2e-113-goal」* and *刪除「e2e-113-goal」* in Traditional Chinese,
   with the hint *目標に向けて貯め、プロジェクトを計画しましょう* and
   *為目標儲蓄，並規劃專案*. Shots: `113-goal-ja.png` and `113-goal-tc.png`.
   Then `{ language: 'en' }`, and after a reload `<html lang>` reads `en`,
   the names read *Edit e2e-113-goal* and *Delete e2e-113-goal*, and the
   account read past the rules as journey 101 reads it holds `"en"`.

**What stays in the specs, and why.**

- **The colours.** `goal-progress-card.component.spec.ts`: *rests every
  secondary line in the muted token, at AA on the card, in all four
  palettes*, and *lets the reached note keep the card's own colour, unfaded
  and at AA, in all four palettes*; `goals.component.spec.ts`: *rests its
  hint in the muted token, at AA on the page, in all four palettes*. They
  read the token and the painted ratio with no fonts served; the journey
  reads both as a browser paints them, on the real card.
- **The fade.** `opacity:check` fails a resting fade written in a
  stylesheet or a template, from one file.
- **The names.** `goal-progress-card.component.spec.ts`: *names its Edit,
  Delete, View Transactions and Contribute by the goal in* en, ja and tc.
  `icon-labels:check`'s sixth rule reads a component that another template
  stamps per item, as the Goals tab stamps this card, and since
  [ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
  reads a control's own words as well as its `aria-label`. The card's View
  Transactions and Contribute, which read the same on every card, now name
  the goal too, and journey 121's step 3 reads them.
- **The sweep.** `app.smoke.spec.ts`'s walkthrough writes a goal with every
  part the card draws, through the client, and sweeps the card's header,
  progress, items, note and actions under axe in view.

**What it does not drive.** A goal reached, whose note keeps the card's own
colour, which the spec holds; a contribution, a link or a save, none of
which the card's colours depend on; and a household's goals, whose cards
the household page draws with the same component.

**Cleanup.** The theme is back on light with high contrast off (step 2), and
the language on English (step 3); none of the three switches writes the
theme, and a reload confirms each. The goal stays: journey 115 opens it, and
it goes with the emulators at the [teardown](#teardown).

Six shots: the card in light, in dark, in dark and in light with high
contrast, and in Japanese and Traditional Chinese.

### 114. The forecast's notes

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 113,
in English ([the run order](#emulator-journeys)), with no provider. The
forecast's note under its header, the bucket note a long range adds under
the chart, and the rate caption beside the summary rested in a fade, as the
goal card's lines did; each now rests in the muted token at full opacity
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[forecast.md](forecast.md), [accessibility.md](accessibility.md)). The
forecast draws only while the account has a rule. Alex's seed holds four,
and the journey writes one more past the rules, due in five days, with
journey 85's script, its loop given the one rule `'e2e-114-rule 5'` and run
in bash as that journey says. **Pass:** `e2e-114-rule 200`. Five days ahead,
the rule posts nothing during the run.

**The read**, after [Reading a painted colour](#reading-a-painted-colour)'s
helpers and journey 113's probe:

```js
const f = ng.getComponent(document.querySelector('app-forecast'));
const token = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();
({
  horizon: f.horizon(),
  bucketDays: f.bucketDays(),
  lines: ['.forecast-note', '.forecast-bucket-note', '.rate-caption'].map(s => {
    const el = document.querySelector(`app-forecast ${s}`);
    return el ? [s, ...line(el)] : [s, null];
  }),
  chart: [f.chartTheme.palette().textMuted === token, f.chartOptions().scales.x.ticks.color === token],
  fits: document.documentElement.scrollWidth <= innerWidth,
});
```

`chart` asks whether the chart's palette and its axis ticks read the root's
muted token, the theme the page is in. `chartTheme` is private, TypeScript's
word, which the running page does not enforce, as journey 14 says.

1. **This month, at 30 days.** Load `/reports?tab=forecast` as a full load,
   and confirm the active tab is *Cash-flow Forecast*: an in-app navigation
   may not switch it. Read the label's visible text, not the tab's
   `textContent`, which also holds its glyph's name and a hidden short
   label. **Pass:** `horizon` 30 and `bucketDays` 1; the note
   and the caption each `['1', 1, true, r]` with `r` at least 6.8, and the
   bucket note `null`, absent while each point is one day; `chart`
   `[true, true]`; `fits` `true`. The first run read 6.82 for both on the
   card's `rgb(244, 242, 252)`. Shot: `114-forecast-30d-light.png`.
2. **A long range, at 90 days.** A real click on **This Year** in the
   period selector, then on **90 days**. The period's click moves the
   horizon's toggles, 32.5px at 1024px on the second run, so find **90
   days** again before its click. The bucket note and `bucketDays` follow
   the period: they appear on **This Year** while the horizon is still 30,
   and the 90 days moves only the horizon. In a hidden pane the summary
   sentence keeps the 30-day figure until `app-forecast` is flushed, in an
   evaluation that switches nothing; read it, or shoot it, after that.
   **Pass:** `horizon` 90 and `bucketDays` above 1, and the bucket note
   there, *Each point covers 7 days, ending on the date shown.* on the first
   run, in November, with `bucketDays` 7. This Year folds its points once
   the year is about 110 days old; earlier in the year, choose a period that
   opens further back.
   Every line `['1', 1, true, r]` with `r` at least 6.8, the first run's
   6.82 for all three; `chart` `[true, true]`; `fits` `true`. Shot:
   `114-forecast-year-90d-light.png`.

   Then the other three palettes, switched as
   [Switching the theme](#switching-the-theme) says, never flushing in the
   evaluation that switches: dark, dark with high contrast, and light with
   high contrast. **Pass:** each line `['1', 1, true, r]`, with `r` at least
   7.2 in dark and higher under high contrast than without it, and `chart`
   `[true, true]` in each. The first run read 7.27, 13.86 and 9.30 for all
   three lines. Only Material's toggle overlay rests below full opacity under
   `app-forecast`, `mat-button-toggle-focus-overlay` at 0, and 0.08 on the
   focused **90 days**. Shots: `114-forecast-year-90d-dark.png`,
   `114-forecast-year-90d-dark-hc.png` and
   `114-forecast-year-90d-light-hc.png`. Then light with high contrast off,
   the classes read back.

**What stays in the specs, and why.**

- **The colours.** `forecast.component.spec.ts`: *rests its note, its bucket
  note and its rate caption in the muted token, at AA on the card, in all
  four palettes*. `opacity:check` fails a resting fade. The chart's palette
  following a switch in a real page, beside the lines, is the journey's.
- **The sweep.** `app.smoke.spec.ts`'s walkthrough sweeps the Forecast
  tab's header and summary under axe in view, once a rule exists.

**What it does not drive.** The 60-day horizon; the empty state of an
account with no rule; the chart's own pixels, for which its palette is the
evidence; and a rule posting, since the one written is days ahead.

**Cleanup.** The theme is back on light with high contrast off, and a reload
confirms it. The rule goes with the emulators at the [teardown](#teardown).

Five shots: this month at 30 days, and the year at 90 days in four palettes.

### 115. Names that tell items apart

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 114,
in English ([the run order](#emulator-journeys)), with no provider. Two
Material controls handed the control a screen reader lands on no name: the
budget dialog's alert slider, whose range input had none, and the AI page's
Auto sync switch, named by Material's own empty label. Sign out lost its only
name below 480px, where its label was taken out with `display: none`. And
controls stamped once per item — a review card's fields and overrule, the
search removes, the list's note and receipt buttons, a goal's item deletes —
gave every copy the same words. Each now has a name of its own. The
filters' toggle, which the first run met named only by its badge, says what
it opens and whether it is open, and Save search, which the third run met
sharing its name with the open box's own button, says whether its box is
open
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[accessibility.md](accessibility.md), [import-fields.md](import-fields.md)).
Every name is read from the DOM ([In a hidden pane](#in-a-hidden-pane)).
Real clicks, keys and typing are made at the pane's own width; 375px is a
read only, by emulation.

1. **The alert slider.** On `/budgets`, a real click on **Add Budget**.
   Flush the dialog once it carries `mdc-dialog--open`
   ([In a hidden pane](#in-a-hidden-pane)), then:

   ```js
   const input = document.querySelector('app-budget-form mat-slider input');
   const by = input.getAttribute('aria-labelledby');
   [by, document.getElementById(by)?.textContent.trim(), input.getAttribute('aria-label'),
     input.closest('mat-slider').getAttribute('aria-labelledby'), input.getAttribute('aria-valuetext'),
     document.querySelectorAll('#threshold-label').length];
   ```

   **Pass:** `['threshold-label', 'Alert when spending reaches', null, null, '80', 1]`:
   the range input named by the label's words alone, where the visible line
   reads *Alert when spending reaches: 80%*, and its value said by
   Material's own `aria-valuetext`. The name used to sit on the
   `mat-slider` host, which forwards nothing to its thumb. Close with a real
   click on **Cancel**. Shot: `115-budget-slider.png`.
2. **The Auto sync switch.** Load `/ai`, then:

   ```js
   const switches = [...document.querySelectorAll('app-ai-settings-page button[role=switch]')];
   const by = switches[0].getAttribute('aria-labelledby');
   [switches.length, by, document.getElementById(by)?.textContent.trim()];
   ```

   **Pass:** `[1, 'auto-sync-label', 'Auto-sync when online']`: the page's
   one switch, named by the words beside it. Shot: `115-ai-auto-sync.png`.
3. **Sign out at a phone's width**, a read only. Set the pane to 375px and
   load `/settings` at that width, since the `BreakpointObserver` may not
   hear an emulated resize. Then:

   ```js
   const label = document.querySelector('app-settings .sign-out-label');
   const button = label.closest('button');
   const s = getComputedStyle(label);
   const inner = label.getBoundingClientRect(), outer = button.getBoundingClientRect();
   [innerWidth, document.documentElement.scrollWidth, s.position, s.width, s.height, s.clipPath, s.display,
     label.textContent.trim(), button.querySelector('mat-icon').getAttribute('aria-hidden'),
     inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom];
   ```

   **Pass:** `[375, 375, 'absolute', '1px', '1px', 'inset(50%)', 'block', 'Sign Out', 'true', true]`:
   the label clipped in place inside the button, not taken out, so the
   button is named *Sign Out* from its content, its glyph hidden. Shot:
   `115-settings-375-sign-out.png`. Clear the width.
4. **A review card's fields.** On `/import/file`, drop a two-row CSV as
   journey 111's step 3 drops its file:

   ```js
   const dt = new DataTransfer();
   dt.items.add(new File(['date,description,amount\n2026-10-30,e2e-115 coffee beans,-12.50\n2026-10-31,e2e-115 bus pass,-40.00\n'], 'e2e-115.csv', { type: 'text/csv' }));
   document.querySelector('app-file-dropzone .dropzone')
     .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
   'dropped';
   ```

   Real clicks on **Process with AI** and **Continue**: a CSV needs no
   reader, and its rows reach the review. The zone is still moving just
   after a drop, and the second run read **Process with AI** 40px lower
   before a paint than after one: aim each click from a read taken after a
   paint. Open each field on both rows, the
   call each field's trigger makes, and read the names:

   ```js
   const t = ng.getComponent(document.querySelector('app-transaction-preview-table'));
   const read = {};
   for (const field of ['description', 'amount', 'split', 'place', 'tag', 'notes']) {
     for (const row of t.transactions) t.startEdit(row, field);
     ng.applyChanges(ng.getComponent(document.querySelector('app-import-wizard')));
     read[field] = [...document.querySelectorAll('.transaction-card')].map(card =>
       card.querySelector(field === 'notes' ? '.notes-input' : '.inline-input')?.getAttribute('aria-label') ?? null);
   }
   for (const row of t.transactions) t.cancelEdit(row);
   ng.applyChanges(ng.getComponent(document.querySelector('app-import-wizard')));
   read;
   ```

   **Pass:** `description`
   `['Description of e2e-115 coffee beans', 'Description of e2e-115 bus pass']`,
   `amount` *Amount of …*, `split` *Amount to split off …*, `place` *Place
   name for …*, `tag` *New tag for …* and `notes` *Notes for …*, each
   naming its own row, where every row's used to read the same bare words.
   `transactions` is a plain array input, not a signal. Then the triggers:

   ```js
   [...document.querySelectorAll('.transaction-card')].map(card =>
     ['.description-section .inline-edit', '.split-trigger', '.merge-trigger', '.remove-trigger']
       .map(s => card.querySelector(s)?.getAttribute('aria-label') ?? null));
   ```

   **Pass:** the first card
   `['Edit description (e2e-115 coffee beans)', 'Split e2e-115 coffee beans into two rows', 'Merge e2e-115 coffee beans into another row', 'Remove e2e-115 coffee beans']`,
   and the second the same for *e2e-115 bus pass*. A blank description
   names nothing: `t.announceDescription({ ...t.transactions[0], description: '' })`,
   and the same with `'   '`, both read *an untitled row*.
   `announceDescription` is protected, TypeScript's word, which the running
   page does not enforce, as journey 14 says.

   A real click on **Edit description (e2e-115 coffee beans)**, then
   `[document.activeElement.getAttribute('aria-label'), document.activeElement.matches(':focus-visible')]`.
   **Pass:** *Description of e2e-115 coffee beans* first. A real **Escape**,
   and the same read. **Pass:**
   `['Edit description (e2e-115 coffee beans)', true]`, focus back on the
   trigger. Shot: `115-review-two-rows.png`. Then real clicks on
   **Continue**, its badge reading 2, and **Import 2 Transactions**, with
   the notice log armed on `app-import-wizard` first, as
   [In a hidden pane](#in-a-hidden-pane)'s *Reading a notice* says: its
   three seconds can pass between two reads. **Pass:** the notice reads
   *Successfully imported 2 transactions*.
5. **A re-import's overrule.** A full load of `/import/file`, the same CSV
   dropped the same way, and **Process with AI** and **Continue** again.
   Then:

   ```js
   [document.querySelector('.duplicate-warning mat-panel-title span')?.textContent.trim(),
     [...document.querySelectorAll('.transaction-card')].map(card =>
       [card.classList.contains('duplicate'), card.querySelector('.duplicate-clear')?.getAttribute('aria-label')])];
   ```

   **Pass:**
   `['2 potential duplicates detected', [[true, 'Not a duplicate — import e2e-115 coffee beans'], [true, 'Not a duplicate — import e2e-115 bus pass']]]`.
   Hover the first card's overrule with a real pointer. **Pass:** the
   tooltip, `document.querySelector('.mat-mdc-tooltip')?.textContent.trim()`,
   reads the same words as the name, and the button carries no
   `aria-describedby`: the CDK adds none for a tooltip that says what the
   name says. Shot: `115-not-a-duplicate.png`. Leave without importing,
   with the next step's load.
6. **The search removes.** A full load of `/transactions`, and the filter
   panel opened with a real click on its toggle. Click into the search box,
   `.search-input`, and type *e2e-115 bus*, both real. The bookmark button
   beside it, *Save search*, says the box it opens is shut: its
   `aria-expanded` reads `'false'`. With the search box holding focus, read
   its pill's ring:

   ```js
   const pill = document.activeElement.closest('.search-wrapper, .save-search-row');
   [document.activeElement.matches(':focus-visible'), getComputedStyle(document.activeElement).outlineStyle,
     ...(s => [s.outlineStyle, s.outlineWidth, s.outlineOffset])(getComputedStyle(pill))];
   ```

   **Pass:** `[true, 'none', 'solid', '2px', '-2px']`: the ring drawn inside
   the pill, and none on the box. Neither text box showed a ring before
   *fix(a11y): the filter panel's search box and save-search box draw the
   focus ring round their pills*, and a run after the fix is the first to
   read it. The ring follows `:focus-visible`; where the first value reads
   `false` with the pane hidden, record the read unjudged, the filters' spec
   holding it.

   Then a real click on the bookmark button. Flush `app-transactions`, and
   read in a later evaluation:

   ```js
   const box = document.querySelector('app-transaction-filters .save-label-input');
   const toggle = document.querySelector('app-transaction-filters .save-search-button');
   [document.activeElement === box, box.value, box.selectionStart, box.selectionEnd,
     toggle.getAttribute('aria-label'), toggle.getAttribute('aria-expanded'),
     [...box.closest('.save-search-row').querySelectorAll('button')].map(b => b.getAttribute('aria-label'))];
   ```

   **Pass:** `[true, 'e2e-115 bus', 0, 11, 'Save search', 'true', ['Save', 'Cancel']]`:
   the label box takes focus as it opens, offering the query as the search's
   name, selected whole; the bookmark button keeps its name and says the box
   is open; and the box's own buttons are *Save* and *Cancel*. The third run
   met the box's check also named *Save search*, though the bookmark button
   of that name closes the box unsaved, and no `aria-expanded` on the
   bookmark button, before *fix(a11y): Save search says whether its box is
   open, and the box's own button reads Save*. Read the pill's ring again,
   the box focused. **Pass:** the same five values, round
   `.save-search-row`. Then the room the row leaves the filter grid under
   it:

   ```js
   const panel = document.querySelector('app-transaction-filters .filter-panel');
   const row = panel.querySelector(':scope > .save-search-row').getBoundingClientRect();
   const labels = [...panel.querySelectorAll('.filter-grid .mdc-floating-label--float-above')];
   [panel.querySelector('.filter-grid').getBoundingClientRect().top - row.bottom, labels.length,
     labels.every(l => l.getBoundingClientRect().top >= row.bottom + 1)];
   ```

   **Pass:** `12`, at least `2` and `true`: the row ends 12px above the
   grid, as the search pill does, and every floated label, Type's and
   Category's among them, starts below the ring's widest reach, the 1px the
   high-contrast ring stands past the row. The grid's outlined fields float
   a filled field's label onto their top border, half of it above the
   grid's own box. The fourth run met the row flush on the grid and its ring
   running through the top 1 to 3.5px of those labels, in light and dark;
   the row now leaves the room the search pill leaves, and a run after that
   is the first to read it. With the box still focused, switch high contrast
   on as [Switching the theme](#switching-the-theme) says, and read the
   ring again. **Pass:** `'3px'` in place of `'2px'`, the offset still
   `'-2px'`. Switch it off, and the dark theme on. **Pass:** `'2px'` again,
   and the pill's colour,
   `getComputedStyle(document.activeElement.closest('.save-search-row')).outlineColor`,
   `rgb(121, 134, 203)`, which the fourth run read at 3.99:1 against the
   pill's `rgb(45, 45, 45)`, as it read the light ring at 6.24:1,
   `rgb(63, 81, 181)` on `rgb(243, 244, 246)`; with high contrast on as
   well, `'3px'`. The fourth run read the same values round the search
   pill, its own box focused. Put both back as noted. Shot:
   `115-save-search-ring.png`, the ring round the open box.

   Type *e2e-115 saved bus*, which replaces the name, and press **Enter**,
   both real; flush, and in a later evaluation:

   ```js
   const toggle = document.querySelector('app-transaction-filters .save-search-button');
   [document.activeElement === toggle, toggle.getAttribute('aria-expanded'),
     !!document.querySelector('app-transaction-filters .save-search-row')];
   ```

   **Pass:** `[true, 'false', false]`, focus back on the bookmark button,
   which says the box is shut, and the box gone. The second run met the box
   without focus, which stayed on the bookmark button, and a click into it
   left the caret after the query, so a typed name joined it; once Enter
   closed the box, focus was on `<body>`. *fix(transactions): the save-search
   box takes focus as it opens, its suggested name selected, and closes on
   Escape* and *fix(a11y): keyboard focus lands on the filter toggle after
   Clear all, and back on Save search when the save-search box closes* put it
   in the box and back. Both land after the next render, which a hidden pane
   may hold: read again in a later evaluation, and where focus is still
   elsewhere with the pane hidden, record that read unjudged, and before
   typing click into the box and select its text from the console,
   `document.querySelector('app-transaction-filters .save-label-input').select()`.

   Two closes that save nothing follow. A real click on the bookmark button
   opens the box again, focused as before, and a real **Escape** closes it.
   **Pass:** `[true, 'false', false]`, read as above. Open it once more, and
   click the bookmark button again. **Pass:** `[true, 'false', false]`: the
   second press closes the box as Cancel does, with focus on the bookmark
   button. A Chromium click focuses the button it lands on, so this shows
   the close and nothing more: a WebKit tap focuses nothing, which is why
   the second press hands focus on, and the filters' spec holds that.

   Select the search box's text from the console,
   `document.querySelector('app-transaction-filters .search-input').select()`,
   then a real **Backspace**, type *e2e-115 coffee*, and click outside the
   search area, which records it as recent. Click into the box once more,
   select its text the same way and press **Backspace**: with the box empty
   and focused, the panel shows *Saved searches* and *Recent searches*.
   Then:

   ```js
   [[...document.querySelectorAll('app-transaction-filters .suggestion-remove')].map(b => b.getAttribute('aria-label')),
     (p => [p.scrollWidth, p.clientWidth])(document.querySelector('app-transaction-filters .search-suggestions'))];
   ```

   **Pass:** the names hold *Remove saved search e2e-115 saved bus* and
   *Remove recent search e2e-115 coffee*, each remove naming its search, and
   every `.suggestion-icon` carries `aria-hidden="true"`. *e2e-115 bus* is
   not also among the recent ones: the box took focus out of the search area
   as it opened, which recorded the query as recent, and the save pinned that
   same entry. And the panel's two widths are equal: it does not scroll
   sideways. Two more reads on the panel tell that from a bar: its
   `offsetHeight` less its `clientHeight` is 2, its borders alone, and its
   `scrollLeft`, set to 50, reads back 0. The second run read 690 against
   686, with a scrollbar under the last row: each remove's 48px touch
   target reached 4px past its 40px button on every side, and past the
   panel's end, before *fix(ui): the search suggestions never scroll
   sideways, and each remove's touch target stays on its own row*. Shot:
   `115-search-suggestions.png`.
7. **The list's note and receipt.** Write a row with both past the rules
   ([Reading past the rules](#reading-past-the-rules)), as journey 88's
   step 1 writes its own; the receipt's address is a made-up one on the
   Storage emulator, which no step opens:

   ```bash
   node --input-type=module -e '
   const [FS, uid] = process.argv.slice(1);
   const at = new Date(); at.setHours(12, 0, 0, 0);
   const s = v => ({ stringValue: v }), d = v => ({ doubleValue: v }), n = v => ({ integerValue: String(v) });
   const t = x => ({ timestampValue: x.toISOString() });
   const fields = { userId: s(uid), type: s("expense"), amount: d(7.25), currency: s("USD"),
     amountInBaseCurrency: d(7.25), exchangeRate: n(1), categoryId: s("food_restaurants"),
     description: s("e2e-115 noted lunch"), note: s("e2e-115 a note on the lunch"),
     receiptUrl: s("http://127.0.0.1:9199/v0/b/demo-home-account.appspot.com/o/e2e-115-none.png?alt=media"),
     date: t(at), createdAt: t(at), updatedAt: t(at), isRecurring: { booleanValue: false } };
   const res = await fetch(`${FS}/users/${uid}/transactions/e2e-115-noted`, { method: "PATCH",
     headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
     body: JSON.stringify({ fields }) });
   console.log(res.status);' "$FS" <alex-uid>
   # 200
   ```

   A full load of `/transactions`, whose table stands at 1024px, then:

   ```js
   const row = [...document.querySelectorAll('app-transaction-list tr.mat-mdc-row')]
     .find(r => r.querySelector('.description-text')?.textContent.trim() === 'e2e-115 noted lunch');
   [row.querySelector('.note-button').getAttribute('aria-label'),
     row.querySelector('.receipt-icon-button').getAttribute('aria-label')];
   ```

   **Pass:** `['View note for e2e-115 noted lunch', 'View receipt for e2e-115 noted lunch']`;
   the seeded *Hardware store* row's note button reads *View note for
   Hardware store*. Shot: `115-list-note-receipt.png`.

   Then a real click on **View note for e2e-115 noted lunch**, and the
   dialog flushed once open. Material names a dialog by every word under
   the title its `aria-labelledby` points at, so read the name from the DOM,
   as [In a hidden pane](#in-a-hidden-pane)'s *Reading a name* says:

   ```js
   const c = document.querySelector('mat-dialog-container');
   const title = document.getElementById(c.getAttribute('aria-labelledby')).cloneNode(true);
   const buttons = title.querySelectorAll('button').length;
   title.querySelectorAll('[aria-hidden="true"]').forEach(n => n.remove());
   [c.getAttribute('role'), c.getAttribute('aria-modal'), title.textContent.trim(), buttons];
   ```

   **Pass:** `['dialog', 'false', 'Note', 0]`: a dialog, named by its title
   alone, with no control inside the title; `aria-modal` is Material's
   `false`, the page behind being `aria-hidden` instead. The second run
   read no role, and the name *Note Close*, the receipt viewer's and the
   share dialog's ending in *Close* the same way, before *fix(a11y): every
   dialog has the dialog role, and the app's dialog options keep Material's
   other defaults* and *fix(a11y): a dialog is named by its title alone, its
   close button beside the title and not in it*. Close with a real click on
   **Close**: no dialog is left.
8. **The goal form's item deletes.** A full load of `/budgets?tab=goals`, a
   real click on **Edit e2e-113-goal** (journey 113's goal), and the dialog
   flushed once open. Then:

   ```js
   [...document.querySelectorAll('app-goal-form .item-row')].map(r =>
     [r.querySelector('input[formcontrolname=name]').value, r.querySelector('button[mat-icon-button]').getAttribute('aria-label')]);
   ```

   **Pass:** `[['e2e-113 done item', 'Delete item 1'], ['e2e-113 open item', 'Delete item 2']]`,
   each delete naming its item's place. Close with a real click on
   **Cancel**: no dialog is left. Shot: `115-goal-item-deletes.png`.
9. **The filters' toggle.** A full load of `/transactions`, then:

   ```js
   const toggle = document.querySelector('app-transaction-filters .filter-toggle');
   const badge = toggle.querySelector('.filter-badge');
   [toggle.getAttribute('aria-label'), toggle.getAttribute('aria-expanded'),
     badge?.textContent.trim() ?? null, badge?.getAttribute('aria-hidden') ?? null];
   ```

   **Pass:** `['Filters, 2 active', 'false', '2', 'true']`: this month's
   start and end are two filters, the badge says so to the eye and is
   hidden from the name that already carries it. A real click on the
   toggle, and the same read. **Pass:** `aria-expanded` `'true'`. A real
   click on **Clear all**, then, in a hidden pane, a flush of
   `app-transactions` before the read: the second run's read straight after
   the click still gave the old name, though the third run's gave the new
   one. **Pass:** `['Filters', 'true', null, null]`,
   and in a later evaluation
   `document.activeElement.classList.contains('filter-toggle')` reads
   `true`: **Clear all** goes once no filter is left, and focus goes to the
   toggle, which stays and heads the panel. The second run met focus on
   `<body>` there, before *fix(a11y): keyboard focus lands on the filter
   toggle after Clear all, and back on Save search when the save-search box
   closes*; the read is judged as step 6's focus reads are. The
   first run met this toggle named by its badge alone, *2*, and by nothing
   once no filter was set, with no `aria-expanded`
   (*fix(a11y): the transaction filter toggle says it opens the filters and
   whether they are open*); a run after the fix is the first to read it.
   Shot: `115-filter-toggle.png`.

**What stays in the specs, and why.**

- **The names, in three languages.** Each surface's spec renders its real
  template and reads each name, in en, ja and tc unless said otherwise
  ([ADR 0144](ADR/0144-a-blanked-template-is-paired-with-a-describe-that-renders-it.md)):
  `budget-form.component.spec.ts`, under *names (real template)*, *names the
  alert slider's range input by the label's words* and *leaves axe nothing
  to find over the form*; `ai-settings-page.component.spec.ts`, under *the
  Auto sync switch (real template)*, *is named by the words beside it*;
  `settings.component.spec.ts`, under *Sign out under the phone rule*,
  *names Sign out by its label under it* and *takes the label out of the
  button's room under it, leaving the icon*;
  `transaction-preview-table.component.spec.ts`, under *every field and
  button on a card names its row*, *names each field by the row as it
  opens, on two rows open at once* and *names the overrule, the location's
  remove, the currency dismiss and the notes by the row*, which read each
  name as the key and the row it is handed, through the stub that echoes
  both, and in Traditional Chinese alone through its catalog, under *in tc*,
  *names a row whose description is "" by the stand-in, unquoted, and a
  titled row in quotes* and the same for `"   "`; the split field's name is
  read in all three under *the split field's hint*;
  `transaction-filters.component.spec.ts`, *names each suggestion's remove
  by its search*, and under *the filter toggle (real template)*, *is named
  by the filters it opens, and how many are set* and *says whether the
  panel is open, before and after a click*;
  `transaction-list.component.spec.ts`, *names each row's note and receipt
  button by the row's description*; and `goal-form.component.spec.ts`,
  *names each item's delete by the item's place*. The journey reads the
  same names in a real layout, Sign out at a real 375px.
- **A dialog's role and name.** `dialog-header.component.spec.ts`: *holds
  only the title, glyph and words, in the element that names the dialog*,
  and, under *DialogHeaderComponent in a real dialog, in* en, ja and tc,
  *names the transactions.note dialog by its title alone*, and the receipt
  viewer's and the share dialog's the same way; `dialog.config.spec.ts`,
  *is a dialog, named by its title*; and `app.config.spec.ts`, *hands every
  dialog one set of options, which carries the dialog role*.
- **Where focus goes, and the suggestions' width.**
  `transaction-filters.component.spec.ts`, under *focus after Clear all, a
  suggestion or the save-search box takes the pressed control away (real
  template)*: *hands focus to the filter toggle when Clear all clears the
  last filter*, *keeps focus in the search box once a suggestion reached by
  ArrowDown applies*, *gives focus back to Save search once … closes the
  box* for Enter, the row's Save, its Cancel and Escape, *gives focus to the
  search box, which opens its suggestions, once Cancel closes the box over
  an emptied query* and *cancels the Enter that saves, and leaves an Enter
  that ends a composition to the IME*; under *an Enter held down through
  the hand-off*, *keeps the panel open through the repeats of an Enter held
  down on Clear all*, *keeps the box shut through the repeats of an Enter
  held down …* in the box, on the row's Save and on the row's Cancel, and
  the pins *closes the panel on a fresh Enter on the toggle once the Enter
  held on Clear all is let go (pin)* and *lets a held key repeat again once
  the Enter held on Clear all is let go (pin)*; and under *the save-search
  box, as it opens*, *takes focus, its suggested name selected*, *takes a
  typed name in place of its suggested one, and saves under it*, *stays
  open through an Escape that ends a composition, and closes on a plain
  one*, *gives focus back to Save search once a second press on it closes
  the box, focus still in the box*, *stays shut through the repeats of an
  Enter held down on Save search to close the box*, *lets a key held in the
  box repeat after a tap opened it (pin)* and *saves nothing on the repeat
  of an Enter held down from Save search*. The repeats of a key held across
  a hand-off press nothing where focus lands, so a held Enter presses once:
  it used to fold the panel **Clear all** left open, and open the box a
  close had just shut. `transaction-preview-table.component.spec.ts`, under
  *editing the description and the amount*, *opens the editor once for an
  Enter held down on its trigger, and keeps it open*, on the description's
  trigger that step 4 clicks, whose editor opened and closed for as long as
  the key was held. And *keeps each 40px suggestion remove and its touch
  target on its own row, and the panel never scrolls sideways*, at the
  712px host a 1024px pane gives and the 336px one a phone gives. A press
  that focuses nothing, as a WebKit tap does, an IME's keys and a held Enter
  are the spec's alone; the journey adds real keys in a real layout. A pane
  cannot hold a key down: a key sent to it more than once arrives as
  separate presses, each with `event.repeat` `false`, as the fourth run
  recorded on the window ahead of the app's guard, and each such press acts
  as a plain one. So no step here reads a held Enter; a run that tries one
  records it unjudged, as journey 112's step 4 says.
- **Save search's state, and the pills' ring.**
  `transaction-filters.component.spec.ts`, under *Save search and the box
  it opens, told apart*: *says whether its box is open, through a press, a
  second press and the Enter that saves* and *names the box's Save apart
  from Save search, which keeps its name open or closed, in* en, ja and tc;
  and under *the two text boxes' ring (real template)*, *rings the search
  pill and the save-search pill while their box has keyboard focus, inset,
  3px under high contrast, and clears each box's own ring*, *ends the open
  save-search pill, its ring included, above the filter grid's floated
  labels*, and its pin for the closed box, *ends the search pill, its ring
  included, above the filter grid's floated labels (pin)*. The journey
  reads the ring as a browser computes it from a real key's or a real
  click's `:focus-visible`.
- **The gate.** `icon-labels:check`'s sixth rule fails a control a template
  stamps per item whose name carries none of the item, and since
  [ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
  it reads a control's own words as well as its `aria-label`. The eighth
  now reads a plain button too, and fails one whose only words sit inside
  an `@if` with no plain `@else`, an `@switch` with no `@default` or an
  `@for` with no `@empty`, which is how the filters' toggle went unnamed in
  one state (ADR 0187's *Known gaps*); and the ninth fails two controls of
  one template that can show together under one bare `aria-label` key
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**What it does not drive.** The other per-item names ADR 0187 gives, which
their specs hold: the camera's, the receipt manager's and the form's image
controls, About's feedback list, the saved answers' pin and delete, and the
insights' recurring groups; the names in Japanese and Traditional Chinese,
which the run's sweep read in place and the specs read, but for the review
card's in Japanese, where only the split field's is read; the names of the
other dialogs drawn with the shared header, which its spec reads through
three titles; a suggestion applied from the keyboard, whose focus the
filters' spec holds, and a suggestion's remove pressed from the keyboard,
which still drops focus, since its row goes only once Firestore removes it
(ADR 0187's *Known gaps*); and a screen reader's own reading of any of
them.

**Cleanup.** The two imported rows and their import record, the saved and
the recent search, and the row written in step 7 stay; they go with the
emulators at the [teardown](#teardown). The re-import was left at the
review (step 5), the dialogs were cancelled, and the width is cleared
(step 3).

Ten shots: the slider, the switch, Sign out at 375px, the review card's two
rows, the overrule's tooltip, the open save-search box's ring, the search
removes, the list's note and receipt buttons, the goal form's deletes, and
the filters' toggle.

### 116. Sentences end in the reader's stop

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 115
([the run order](#emulator-journeys)), in Japanese from step 1, with
[a provider that answers from the page](#a-provider-that-answers-from-the-page).
Two sentences joined in code gave up the first's own stop and then took a
Latin `". "` in every language, so the date chip of a Japanese row dated
another day was named `…別の日を選んでください. 日付を変更…`. The join now
takes its stop from the catalog, `common.sentenceSeparator`: `". "` in
English, and `。` alone in Japanese and Traditional Chinese. A first
sentence that asks keeps its own mark, and the join adds only what the
separator holds after its stop: a space in English, nothing in Japanese
and Traditional Chinese
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[i18n.md](i18n.md), [receipt-import.md](receipt-import.md)). Every name and
tooltip below is a joined pair, read where a reader meets it: the review
card's date chip and its keep button, and the form's flag on a scanned date.
`<date>` stands for the receipt's day as Japanese writes it,
*2026年10月28日* on the first run.

**The check**, on each joined string `n`:
`[n.includes('。'), n.includes('.'), n.includes('。。'), n.includes('？。')]`.
**Pass:** `[true, false, false, false]`: the Japanese stop, no Latin one,
never two stops together, and no stop after a question's own mark.

1. **Japanese.** Switch with journey 101's call, `{ language: 'ja' }`, then
   a full load of `/import/file`. **Pass:** `<html lang>` reads `ja`, the
   heading *スマートインポート*, and
   `(await fetch('/assets/i18n/ja.json').then(r => r.json())).common.sentenceSeparator`
   is `'。'`.
2. **Arm.** Once the wizard holds its catalogue, arm the provider as
   [Arming](#a-provider-that-answers-from-the-page) says, its source kept
   in the tab's `sessionStorage` under `e2e.arm`. **Pass:** the section's
   own, `[{ gemini: true, openai: false, claude: false }, 'gemini', true]`.
3. **A receipt dated another day, on the card.** Push the itemizer's answer,
   one row dated six days back, read with confidence, and drop a photo on
   the zone as journey 111's step 3 drops its file:

   ```js
   const d = new Date(); d.setDate(d.getDate() - 6);
   const back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
   window.e2eProvider.answers.push(JSON.stringify([{ date: back, description: 'e2e-116 noodles', amount: 8.5,
     type: 'expense', currency: 'USD', receiptId: 1, confidence: 0.9, dateConfidence: 0.95,
     merchant: 'e2e-116 Shop', category: 'Restaurants', receiptTotal: 8.5 }]));
   const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([png], 'e2e-116-receipt.png', { type: 'image/png' }));
   document.querySelector('app-file-dropzone .dropzone')
     .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
   'dropped';
   ```

   Leave the image kind on レシート, and make real clicks on **AIで処理** and
   **続ける**. Then:

   ```js
   window.e2eProvider.requests.map(r => [r.handle, r.inlineDataCount,
     r.text.includes('Return each item as a SEPARATE JSON object'), r.text.includes('Categorize these transactions')]);
   ```

   **Pass:** `[['vision', 1, true, false]]`: the itemizer read the photo on
   the vision handle, and no categoriser request follows. The answer names
   its category, *Restaurants*, an expense category on the row's own side,
   so the batch is all categorised and `categorizeMultiImageTransactions`
   asks the categoriser nothing; journey 105's step 3 is the case that asks
   it. The first run read a second request, `['text', 0, false, true]`,
   because its answer named no category; the second run, with this answer,
   read one. On the review step:

   ```js
   const card = document.querySelector('.transaction-card');
   const keep = card.querySelector('.date-check .extra-accept');
   [card.querySelector('.date-chip').classList.contains('not-today'),
     card.querySelector('.date-chip').getAttribute('aria-label'),
     keep.getAttribute('aria-label'), keep.querySelector('.extra-text').textContent.trim()];
   ```

   **Pass:** `true`, the chip asking about the day; the date chip
   *このレシートの日付は今日ではなく <date> です。日付が違うと、目に付かない場所に記録されてしまいます — このままにするか、別の日を選んでください。日付を変更（現在 <date>）— タップして別の日を選択*;
   the keep button
   *日付は <date> です — このままにしますか？このレシートの日付は今日ではなく <date> です。日付が違うと、目に付かない場所に記録されてしまいます — このままにするか、別の日を選んでください。*,
   no stop after the question's own `？`; and the words the keep button
   shows, *日付は <date> です — このままにしますか？*, which its name opens
   with; the two names passing the check. The keep button's name used to
   open with the reason and end in *<date> のままにする*, and did not hold
   the words the button shows, so a speech-input user saying them did not
   reach it; the third run met it so, before *fix(a11y): the keep-date and
   currency-offer buttons are named first by the words they show, then by
   why they ask*, and a run after the fix is the first to read it. The same two names for
   a date the reader doubted, read on a copy so the row is not changed:

   ```js
   const t = ng.getComponent(document.querySelector('app-transaction-preview-table'));
   const row = t.transactions[0];
   const doubted = { ...row, fieldConfidence: { ...row.fieldConfidence, date: 0.5 } };
   [t.keepDateLabel(doubted), t.dateChipLabel(doubted)];
   ```

   **Pass:** *日付は <date> です — このままにしますか？この日付を確認してください。AIの読み取り確信度は50%です*
   and
   *この日付を確認してください。AIの読み取り確信度は50%です。日付を変更（現在 <date>）— タップして別の日を選択*,
   each passing the check. Then hover the keep button with a real pointer.
   Move the pointer off the card first and hover once the card is in view:
   a tooltip opened where the **続ける** click left the pointer kept its
   place when the card scrolled in, 80px below its button, in the second
   run's hidden pane, and 64px in the third's. The fourth run's card needed
   no scroll, and the tooltip it found open after the click sat above the
   keep button, where a fresh hover puts it: the offset comes with the
   scroll, so it shows only where the card scrolls in, and moving the
   pointer off first is right either way. **Pass:** the tooltip,
   `document.querySelector('.mat-mdc-tooltip')?.textContent.trim()`, reads
   the keep button's name whole, the chip's question and then the not-today
   sentences, and the button carries no `aria-describedby`: the CDK adds
   none for a tooltip that says what the name says. The second run's
   tooltip read the not-today sentences alone, and the button was described
   by them, so a screen reader heard them twice, before *fix(a11y): a screen
   reader hears the keep-date and currency-offer reasons once, and their
   tooltips show the whole name*. Shot:
   `116-card-keep-date-ja.png`, the card with that tooltip open.
4. **The form's flag on a scanned date.** Leave the review without
   importing, through the header's router, which keeps the arm:
   `await ng.getComponent(document.querySelector('app-header')).router.navigateByUrl('/transactions')`.
   A real click on **取引を追加**, then on the menu's **取引を追加**, aimed
   from a read of its rect taken once the panel is placed: the third run's
   first read came before the overlay had positioned it. Flush the dialog
   once it is open and the app has ticked it: a flush of its host in the
   evaluation straight after the click, before the form's first tick, throws
   NG01052, *formGroup expects a FormGroup instance*, into that evaluation,
   though nothing reaches the console and the next read finds the form
   whole.
   Then, in one evaluation, empty the log, push the form reader's answer, a
   date six days back that the reader doubts, and hand a photo to the
   form's own input as journey 104's step 2 does:

   ```js
   window.e2eProvider.requests = [];
   const d = new Date(); d.setDate(d.getDate() - 6);
   const back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
   window.e2eProvider.answers.push(JSON.stringify({
     merchant: 'e2e-116 Form Cafe', amount: 6.4, currency: 'USD', date: back, location: '', country: '',
     items: [{ name: 'coffee', amount: 6.4 }], receiptDetails: 'coffee 6.40',
     suggestedCategory: 'Restaurants', receiptCount: 1, amountConfidence: 0.9, dateConfidence: 0.5, type: 'expense',
   }));
   const canvas = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
   const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([png], 'e2e-116-form.png', { type: 'image/png' }));
   const input = document.querySelector('app-transaction-form input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'scanned';
   ```

   Then, as a separate evaluation, once flushed:

   ```js
   const f = ng.getComponent(document.querySelector('app-transaction-form'));
   const flag = document.querySelector('app-transaction-form mat-form-field:has(input[formcontrolname=date]) .verify-flag');
   const r = window.e2eProvider.requests[0];
   [[r.handle, r.inlineDataCount, r.text.includes('"receiptCount": number of distinct receipts')],
     f.form.get('description').value, f.form.get('amount').value,
     flag.getAttribute('aria-label') === f.verifyFieldTooltip('date'), f.verifyFieldTooltip('date')];
   ```

   Where the read throws on `r.handle`, because `requests[0]` is still
   `undefined`, the reader has not sent its request yet: read again.
   **Pass:** `['text', 1, true]`, the single-photo reader on the text
   handle with the photo; *e2e-116 Form Cafe* and 6.4 filled; `true`, the
   flag named by its own tooltip; and the tooltip
   *この日付を確認してください。AIの読み取り確信度は50%です。このレシートの日付は今日ではなく <date> です。日付が違うと、目に付かない場所に記録されてしまいます — このままにするか、別の日を選んでください。*,
   passing the check. At 1024×768 the flag can lie below the part of the
   dialog's content in view, where the dialog's actions row is drawn, and
   `document.elementFromPoint` at its centre then misses it, as the fourth
   run found: bring it into view first,
   `document.querySelector('app-transaction-form mat-form-field:has(input[formcontrolname=date]) .verify-flag').scrollIntoView({ block: 'center' })`,
   and aim the pointer from a read of its rect taken after. Hover the flag
   with a real pointer. **Pass:**
   `document.querySelector('.mat-mdc-tooltip')?.textContent.trim()` reads
   the same sentence. Shot: `116-form-verify-tooltip-ja.png`. Close with a
   real click on **キャンセル**: no dialog is left, and nothing was saved.
   Then, in a later evaluation,
   `document.activeElement.classList.contains('add-fab')` reads `true`:
   focus is back on the button whose menu opened the form, the first
   **取引を追加**. The menu's entry leaves the page with its menu, and a
   dialog an entry opened used to hand focus back to that entry as it
   closed, which dropped it to the page, before *fix(a11y): focus goes back
   to a menu's button when a dialog one of its entries opened closes*; a run
   after the fix is the first to read it. The focus lands once the dialog
   has gone, which a hidden pane may hold: read again in a later
   evaluation, and where focus is still on `<body>` with the pane hidden,
   record that read unjudged, `dialog.config.spec.ts` holding it.
5. **Ending**, as the section says, on the armed page. **Pass:** the vendor
   read `[]`. Then `sessionStorage.removeItem('e2e.arm')` and a reload,
   after which `window.e2eProvider` is `undefined`.
6. **Back to English.** `{ language: 'en' }`, then a full load. **Pass:**
   `<html lang>` reads `en`, and the account read past the rules as journey
   101 reads it holds `"en"`.

**What stays in the specs, and why.**

- **The join.** `import-review.utils.spec.ts`, under *joinSentences*:
  *drops the leading sentence's own stop before adding one*, *joins a ja
  lead ending in 。 with 。 alone*, *joins en with a stop and a space*,
  *keeps a question's own mark, and adds only the space the reader's stop
  leaves*, *joins a ja or tc question ending in ？ with nothing after its
  mark* and the cases beside them.
- **Where a reader meets it.** `transaction-preview-table.component.spec.ts`:
  *names the keep button and the date chip of a ja row dated another day
  in ja's own marks: nothing after the keep's ？, one 。 after the date
  chip's reason*. `transaction-form.component.spec.ts`: *scanReceipt joins
  the ja doubt and not-today sentences of a scanned date with 。, not the
  Latin stop*. `import-wizard.component.spec.ts`: *raises a two-part notice
  in ja as one snackbar joined by 。*. `file-dropzone.component.spec.ts`:
  *joins the files it refuses with the reader's own stop*, through a
  stand-in that answers 。, beside *joins them with a Latin stop and a space
  in en, and 。 alone in ja and tc*, which reads the separator each catalog
  holds.
- **The names open with what the chips show.**
  `transaction-preview-table.component.spec.ts`, under *a chip that asks is
  named first by the words it shows*: *opens the keep and offer names with
  the chip's words, then its reason, in* en, ja and tc, over an assumed
  date, a receipt dated another day, a doubted date and two currency
  offers.
- **The tooltips that say the name.**
  `transaction-preview-table.component.spec.ts`: *shows the keep button's
  whole name as its tooltip, so a screen reader reads its reason once, in*
  en and ja, *shows the offered currency's whole name as its tooltip, so a
  screen reader reads its reason once, in* en and ja, and, under *a tooltip
  a reader reaches on the card*, *says its control's whole name, so no
  description repeats the name, in* en and ja, which walks every tooltip on
  the card a reader reaches.
- **Focus after the form.** `dialog.config.spec.ts`, under *a dialog opened
  under provideAppDialogs (Material's container)*: *hands focus back to the
  menu's trigger once a dialog its entry opened has gone*, with the pins
  *leaves focus where a dialog an entry opened was told to return it (pin)*
  and *leaves focus a dialog no menu opened dropped on the document, for the
  page's own recovery (pin)*; and `transaction-list.component.spec.ts`,
  under *TransactionListComponent focus after a dialog a row menu opened
  (real template)*, *hands focus to the row's menu button when its Delete
  confirm is cancelled*, from the desktop actions menu, the phone's trailing
  menu and the phone's swipe drawer.
  The journey reads it on a real menu and a real form.
- **The gate.** `i18n:check` fails a sentence joined in code with a literal
  stop.

The journey reads the joins through the real provider transport, reader and
converter onto a real card and form, in the language a live switch put the
page in.

**What it does not drive.** Traditional Chinese, whose stop is the same 。
and whose joins the specs read; the import's own notice, which no step
raises, since nothing is imported; the type toggle's and the currency
chip's joined names; the offered currency's name and tooltip, which the
spec reads and no step meets, since the journey's row is offered no
currency; the dropzone's alert, which journey 109's step 5 reads in each
language; and a real reader of a real photo.

**Cleanup.** Nothing was imported or saved: the review was left (step 4) and
the form cancelled. The arm ended with the vendor read and a reload (step 5),
and the language is back on English (step 6), its switches the only writes
that reached the emulators, and they go at the [teardown](#teardown).

Two shots: the card's keep button in Japanese, and the form's flag and its
tooltip.

### 117. Totals read by where their figures are printed (diagnostic-grade)

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 116,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. The device's text parser read the largest figure beside a
currency mark as the total on five kinds of receipt where it is not: the item
or the subtotal above a coupon, the cash over a round total, the cash beside
a total or a change that prints no currency mark, the subtotal under a total
printed as a bare whole number, and the count beside a sign spaced from two
bare figures. It now reads where the figures are printed: the total before
the cash and the change after it, the total a discount leaves after the
figure it was taken from, a subtotal and its tax together
([ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md),
[receipt-import.md](receipt-import.md)). Each reading it moves on a sum is
graded under the bar, so the card asks about the amount. No browser has
Vision or Apple's on-device model, so every step stands in for the two
Capacitor bridges exactly as [journey 110](#110-the-shipped-parser-on-a-rendered-review-card-diagnostic-grade)
does, and the whole journey is state only, diagnostic-grade, and recorded as
such.

Every step is journey 110's step 1 evaluation with its `text` replaced and
the photo named `e2e-117.jpg`, then a reload and journey 110's card read.
`${day}` is today's date, as there.

1. **A coupon under its item.** `text`:
   `` `e2e-527 Harbour Supplies\n${day}\nRope 1 $3.00\nCoupon -$1.00\nTotal: $2.00` ``.
   **Pass:** `[2, '{"amount":0.6,"date":0.9}', true]`: the total the coupon
   leaves, graded under the bar. The parser used to read the item, 3 at 0.8.
   Reload. **Pass:** amount `'-$2.00'`; `flag` *Double-check this amount —
   the scan could not read it for certain*; `dateFlag` `false`. Then the
   flag's own room:

   ```js
   const card = document.querySelector('.transaction-card');
   const flag = card.querySelector('.amount-section .verify-flag').getBoundingClientRect();
   Math.round(card.querySelector('.amount-text').getBoundingClientRect().left - flag.right);
   ```

   **Pass:** `4`, where it used to read `0`, the icon's ring against the
   minus. Shot: `117-coupon-flag.png`. Leave without importing:
   `history.replaceState({}, '')` and a reload.
2. **The same layout in Japanese.** `text`:
   `` `e2e-527 弁当屋\n${day}\n弁当 ¥598\nお茶 ¥151\n小計 ¥749\n値引 -¥100\n合計 ¥649` ``.
   **Pass:** `[649, '{"amount":0.6,"date":0.9}', true]`, where the parser
   used to read the subtotal, 749 at 0.8. Reload. **Pass:** amount `'-¥649'`
   and the flag. Switched as journey 109's step 5 does, the flag reads
   *この金額を確認してください。スキャンでは確実に読み取れませんでした* in Japanese,
   with the amount `'-￥649'` as that locale writes the sign, and
   *請再確認此金額，掃描無法確定是否讀取正確* in Traditional Chinese; then back to
   English. Leave the same way.
3. **Cash over a round total.** `text`:
   `` `e2e-530 Harbour Supplies\n${day}\nTotal: $15.00\nCash $20.00\nChange $5.00` ``.
   **Pass:** `[15, '{"amount":0.6,"date":0.9}', true]`, where the parser used
   to read the cash, 20 at 0.8. Reload. **Pass:** amount `'-$15.00'` and the
   flag. Shot: `117-round-cash.png`. Leave the same way.
4. **A change with no currency mark.** `text`:
   `` `e2e-530 Corner Shop\n${day}\nMilk $17.76\nAmount Due: $19.18\nTax 8% $1.42\nCASH $20.00\nCHANGE DUE 0.82` ``.
   **Pass:** `[19.18, '{"amount":0.6,"date":0.9}', true]`, where the parser
   used to read the cash at 0.8. Reload. **Pass:** amount `'-$19.18'` and the
   flag. Leave the same way.
5. **A bare total over its subtotal.** `text`:
   `` `e2e-528 Diner\n${day}\nItem $11.04\nSubtotal $11.04\nTotal 12 $0.96` ``.
   **Pass:** `[11.04, '{"amount":0.6,"date":0.9}', true]`: the subtotal is
   still read, and now asked about, because it and the tax add up to the 12
   beside them. It used to read at 0.8. Reload. **Pass:** amount `'-$11.04'`
   and the flag. Leave the same way.
6. **Two readings that carry no flag.** `text`:
   `` `e2e-530 Stall\n${day}\nItem 24 $ 5\nTotal $ 5` ``. **Pass:**
   `[5, '{"amount":0.8,"date":0.9}', true]`, where the parser used to read
   the 24; reload, amount `'-$5.00'` and `flag` `null`. Shot:
   `117-spaced-sign.png`. Then
   `` `e2e-530 Deli\n${day}\nSubtotal $15.00\nTax $5.00\nTotal $20.00` ``.
   **Pass:** `[20, '{"amount":0.8,"date":0.9}', true]`, as before; reload,
   amount `'-$20.00'` and `flag` `null`: a round total whose round parts are
   printed together before it is no cash. Leave the same way.
7. **The model lane.** Journey 110's step 3 form, without the
   `history.replaceState`, on step 1's text with the model answering `3`
   and then `2`, and on step 3's text with it answering `20` and then `15`.
   **Pass:** `[3, '{"amount":0.5,"date":0.8}', true]`, a model that reads the
   item, disputed; `[2, '{"amount":0.6,"date":0.8}', true]`, one that agrees
   with the total a sum picked, still flagged;
   `[20, '{"amount":0.5,"date":0.8}', true]`, one that reads the cash,
   disputed; and `[15, '{"amount":0.8,"date":0.8}', true]`, one that agrees
   with a cash-tendered pick, lifted.

**What stays in the specs, and why.**

- **The readings.** `receipt-text-parser.spec.ts`: *reads the total a figure
  printed negative … leaves under a larger item or subtotal, graded under the
  bar*, *adds one figure printed under the larger one back …*, *reads cash
  over a round total as cash where the total is printed before it and the
  change after*, *keeps a round total whose round parts are printed
  together, before it or after it*, *pairs a total or a change that prints no
  currency mark with the cash that stands between the two*, *grades the
  figure read under the bar where it and another figure of its tier add up
  to a larger count*, and *gives a sign spaced between two bare figures to
  the one the receipt prints again as money on another line*, with each
  known gap pinned beside them. `receipt-text-parser.battery.spec.ts` records
  every row that moved and the four lists of rows read silently.
- **The device lane.** `native-receipt.service.spec.ts`, under *field
  confidence*: *flags a model that reads the item a discount was taken from,
  and keeps the parser's grade on one that reads the total* and *disputes a
  model that reads the cash over a change printed with no currency mark, and
  lifts one that reads the total*. `native-receipt.service.smoke.spec.ts`
  holds the discount's two over the live catalog.
- **The card.** `import-wizard.smoke.spec.ts`, through the real converter and
  hand-off: *an on-device scan whose total sits under a coupon and a larger
  item reaches the review card as that total, with its amount flagged* and
  *an on-device scan of cash over a round total reaches the review card as
  the total, with its amount flagged*.
  `transaction-preview-table.overflow.spec.ts`: *stands the amount's flag
  clear of the amount it asks about, inside the card*.
- **The counts.** `scripts/measure-receipt-parser.mjs`, which reads generated
  receipts on two versions of the parser ([testing.md](testing.md)).

**What it does not drive.** A device, as in journey 110: Vision and Apple's
model answer from the page. An import, which no step makes. The receipts the
rules still read silently, each pinned as a known gap in
`receipt-text-parser.spec.ts`.

**Cleanup.** Each card is left without importing, and the duplicate check
only reads. The language is back on English (step 2), its switches the only
writes that reached the emulators, and they go at the
[teardown](#teardown).

Three shots: the coupon's flagged card, round cash, and the spaced sign's
unflagged one.

### 118. Dates that take no price, a total with no mark, asides and a code-only receipt (diagnostic-grade)

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 117,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. The device's text parser used to take a price into a run of
numbers that only looked like a date, to lose a date OCR wrapped or printed
year first with two digits and read what it left as money, to read the
largest marked figure over a total printed with no currency mark, to read a
regular price whose parenthesis OCR lost as the total, and to file a refund
whose total is a labelled aside as a purchase nobody asked about; and the
device lane lifted any model total on a receipt that prints a currency code
and no sign. It reads each of them now, or asks
([ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md),
[receipt-import.md](receipt-import.md), [dates.md](dates.md)). No browser has
Vision or Apple's on-device model, so every step stands in for the two
Capacitor bridges exactly as [journey 110](#110-the-shipped-parser-on-a-rendered-review-card-diagnostic-grade)
does, and the whole journey is state only, diagnostic-grade, and recorded as
such.

Every step is journey 110's step 1 evaluation with its `text` replaced and
the photo named `e2e-118.jpg`, read as
`[amount, fieldConfidence, the row's date as year-month-day]`, then a reload
and journey 110's card read where the step names one. `${day}` is today's
date year first, `${us}` the same day as `MM/DD/YYYY` and `${de}` its day and
month as `DD.MM.`, with the year in `${year}`.

1. **A date after a price a sign is spaced from.** `text`:
   `` `e2e-524 Harbour Supplies\nRope 1 $10.00\nTotal $ 27.01 ${us}` ``.
   **Pass:** `[27.01, '{"amount":0.8,"date":0.9}', today]`. The parser used
   to read the run `27.01` and the month as a date and the year's last two
   digits as the total.
2. **A date wrapped onto two lines.** `text`:
   `` `e2e-524 Harbour Supplies\n${de}\n${year}\nTotal: $12.50` ``.
   **Pass:** `[12.5, '{"amount":0.8,"date":0.9}', today]`, where the date was
   lost and the year stood in the amount hunt.
3. **A two-digit year printed first.** `text`:
   `` `e2e-524 Market\n26.10.30 JPY\nお茶 ¥150\n弁当 ¥480\n合計 ¥630` ``.
   **Pass:** `[630, '{"amount":0.8,"date":0.3}', '2026-10-30']`: read day
   first the date lies in 2030, so it is read year first, at 0.3, and its
   three groups are no figure of 2,610.30. Reload. **Pass:** amount
   `'-¥630'`, `flag` `null`, and `dateFlag` `true` on a chip that reads
   today's date: a date graded under the bar is moved to today and asked
   about ([dates.md](dates.md)), so what the rule changes on the card is the
   amount. Then, at 375px:

   ```js
   const list = document.querySelector('.transactions-list');
   [list.classList.contains('lone'), getComputedStyle(list).maxHeight, list.scrollHeight <= list.clientHeight + 1];
   ```

   **Pass:** `[true, 'none', true]`: the one card, with its date question, is
   shown whole, where it stood 618px tall in a list folded at 568px. Shot:
   `118-lone-card.png`. Back to 1024px; leave without importing:
   `history.replaceState({}, '')` and a reload.
4. **A total printed with no currency mark.** `text`:
   `` `e2e-526 Corner Shop\n${day}\nEggs $10.86\nTax $0.87\nTotal 11.73` ``.
   **Pass:** `[11.73, '{"amount":0.6,"date":0.9}', today]`: the item and the
   tax add up to the figure with no mark, which is read, under the bar. The
   parser used to read the item, 10.86 at 0.8. Reload. **Pass:** amount
   `'-$11.73'`; `flag` *Double-check this amount — the scan could not read it
   for certain*, 4px clear of the amount. Shot: `118-bare-total.png`. Leave
   the same way.
5. **A balance under a marked total, the rule's cost.** `text`:
   `` `e2e-526 Corner Shop\n${day}\nTotal: $12.50\nPoints balance 1,847` ``.
   **Pass:** `[12.5, '{"amount":0.6,"date":0.9}', today]`: the total is kept,
   and asked about, because nothing in the print tells the balance from a
   total printed bare. It used to read at 0.8.
6. **A regular price whose parenthesis OCR lost.** `text`:
   `` `e2e-529 Harbour Supplies\n${day}\nTotal: $12.50\n(Reg $15.00` ``.
   **Pass:** `[12.5, '{"amount":0.6,"date":0.9,"type":0.3}', today]`, where
   the parser read 15 at 0.8. Reload. **Pass:** amount `'-$12.50'` with the
   amount's flag, and the type toggle flagged, its name *Double-check income
   or expense — the scan could not tell a purchase from a refund for certain.
   Expense*. Switched as journey 109's step 5 does, the toggle reads
   *収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした。支出*
   in Japanese and *請再確認是收入還是支出，掃描無法確定這是消費還是退款。支出* in
   Traditional Chinese; then back to English. Shot: `118-aside-type.png`.
   Leave the same way.
7. **A refund whose total is a labelled aside.** `text`:
   `` `e2e-529 REFUND\n${day}\n(Total $64.79)` ``. **Pass:**
   `[64.79, '{"amount":0.6,"date":0.9,"type":0.3}', today]`: still read as a
   purchase, and its type asked about, where nothing asked. The amount is
   under the bar here only because the name this protocol gives the receipt
   holds a number; `REFUND` alone over the aside reads it at 0.8
   (`native-receipt.service.spec.ts`).
8. **A total the receipt marks, kept.** `text`:
   `` `e2e-526 Corner Shop\n${day}\nEggs $10.86\nTax $0.87\nTotal $11.73` ``.
   **Pass:** `[11.73, '{"amount":0.8,"date":0.9}', today]`, as before, with
   no flag.
9. **The model lane, on a receipt that prints a code and no sign.** Journey
   110's step 3 form, without the `history.replaceState`, on
   `` `e2e-525 Backerei\n${de}${year} 14:32 EUR\nBrot 2,50\nKaffee 3,20\nSumme 5,70\nBar 10,00\nRuckgeld 4,30` ``
   with the model answering `10` and then `5.7` in `EUR`. **Pass:**
   `[10, '{"amount":0.5,"date":0.8}', today]`, a model that reads the cash,
   disputed where it used to be lifted to 0.8; and
   `[5.7, '{"amount":0.8,"date":0.8}', today]`, one that reads the total the
   parser read too, lifted.

**What stays in the specs, and why.**

- **The readings.** `receipt-text-parser.spec.ts`, under *date extraction*,
  *beside a price*: *reads a day-first date printed right after a
  whole-number price a sign is spaced from*, *reads a price a run would cut
  as money, and no date*, *reads a two-digit-year date printed year first
  where day first it would lie ahead*, *reads a date written whole whose year
  OCR wrapped onto the next line*, *reads a date written whole that a number
  is glued to by another mark, and takes the number with it* and *reads no
  figure of money out of a second date the receipt writes whole*; under
  *amount extraction*: *reads a total that prints no currency mark where a
  marked figure and one more add up to it* and *keeps the marked figure,
  under the bar, where nothing adds up to a larger one printed with no mark*;
  and under *a labelled aside in parentheses*: *reads a figure after a
  parenthesis nothing closes as an aside*, *reads a label glued to its sign
  as a label, and the figure as an aside* and *reads past a price with tax,
  or a total, printed as an aside, and asks about the amount and the type*,
  with each known gap pinned beside them.
  `receipt-text-parser.battery.spec.ts` records every row that moved, the
  sixty's new score and the four lists of rows read silently.
- **The device lane.** `native-receipt.service.spec.ts`, under *field
  confidence*: *disputes a model total the text parser does not back on a
  receipt that prints a currency code and no sign*, *disputes a model that
  reads the subtotal over a total that prints no currency mark* and
  *disputes a model total where the text parser reads a regular price
  printed with no parenthesis*; under *regex fallback parsing*: *should file
  a refund total printed as a labelled aside as an expense whose type is
  asked about*. `native-receipt.service.smoke.spec.ts` holds the bare total
  and the code-only receipt over the live catalog.
- **The card.** `import-wizard.smoke.spec.ts`, through the real converter and
  hand-off: *an on-device scan whose total prints no currency mark under
  marked lines reaches the review card as that total, with its amount
  flagged*, *an on-device scan of a refund whose total is printed as a
  labelled aside reaches the review card as an expense, with its type
  flagged* and *an on-device scan whose date wrapped onto two lines reaches
  the review card dated, with no flag on the amount*.
  `transaction-preview-table.overflow.spec.ts`: *caps the list at its fold
  only where there is more than one card to scroll past*.
- **The counts.** `scripts/measure-receipt-parser.mjs`
  ([testing.md](testing.md)).

**What it does not drive.** A device, as in journey 110: Vision and Apple's
model answer from the page. An import, which no step makes. The receipts the
rules still read silently, each pinned as a known gap in
`receipt-text-parser.spec.ts`.

**Cleanup.** Each card is left without importing, and the duplicate check
only reads. The language is back on English (step 6), its switches the only
writes that reached the emulators, and they go at the
[teardown](#teardown).

Three shots: the bare total's flagged card, the lost parenthesis's two
flags, and the lone card at 375px.

### 119. Review sentences that name where a grade came from

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 118,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. The review card's category dot used to quote a percentage
whatever had graded the category: *High confidence (95%) — the AI is confident
about this category* for a merchant answered from memory, *(100%)* for a
category the reviewer had picked. It names where the grade came from now, and
keeps a percentage for a categorizer answer that carried its own
([ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md), [import-fields.md](import-fields.md#what-the-chip-says-of-its-grade)).
With no provider and no device the journey reaches five of the sentences: the
file's, the reviewer's, memory's, the backup's and the unsourced one. The
reader's, the device's and the two amount reasons are held by
`import-wizard.smoke.spec.ts` and the specs.

Each file is built in the page and put on the dropzone's hidden input
([Feeding the dropzone](#fixtures)); **Process with AI**, **Continue**, the
chip's menu, the type toggle and **Import** are real clicks. Every step reads
the dots the same way:

```js
[...document.querySelectorAll('.confidence-dot')].map(dot => [
  dot.className.match(/(high|medium|low)-confidence/)[0],
  dot.getAttribute('aria-label'),
  dot.parentElement.querySelector('.category-name').textContent.trim()]);
```

1. **A category the file names, and one it does not.** A CSV with the
   detailed header and two expense rows of this month in USD: *E2E Sourced
   Bakery*, whose Category cell is `Food & Drinks`, and *E2E Sourced Kiosk*,
   whose cell is `Not A Category`. **Process with AI**. **Pass:**
   `[['high-confidence', 'This category is the one the file names', 'Food & Drinks'], ['low-confidence', 'No category could be suggested — please pick one', 'Other']]`.
   The first read *High confidence (100%)*. Hovering the green dot shows the
   same sentence as its tooltip. Shot: `119-file-and-unresolved.png`.
2. **A pick is the reviewer's.** **Continue** to the review step. On the
   Kiosk row, open the chip's menu and choose **Entertainment**. **Pass:**
   that row reads
   `['high-confidence', 'You picked this category', 'Entertainment']`, where
   a pick read *(100%)*.
3. **In the reader's language.** Switch the account's language with the card
   open, through the page's own write
   (`ng.getComponent(document.querySelector('app-header')).authService.updateUserPreferences({ language })`),
   to `ja`, to `tc` and back to `en`, reading the two names each time.
   **Pass:** `このカテゴリはファイルに記載されているものです` and
   `このカテゴリはあなたが選びました`; `此類別是檔案中所列的類別` and
   `此類別是您選擇的`; and the English pair again. No name holds a figure.
4. **Import them.** **Continue**, then **Import 2 Transactions**. **Pass:**
   the page lands on `/transactions?showAll=true` with *Successfully imported
   2 transactions*. The import writes the two merchants to the category
   memory, which the next step reads.
5. **A merchant filed before.** On `/import/file`, a second CSV: the same two
   merchants with empty Category cells, and *E2E Sourced Stranger*, on three
   other days. **Process with AI**. **Pass:**
   `[['high-confidence', 'You filed this merchant here before', 'Food & Drinks'], ['high-confidence', 'You filed this merchant here before', 'Entertainment'], ['low-confidence', 'No category could be suggested — please pick one', 'Other']]`.
   The first two read *High confidence (95%) — the AI is confident about this
   category*, of a category no model was asked about. In Japanese the first
   reads `以前、この店舗をこのカテゴリに分類しました` and the last
   `カテゴリを提案できませんでした — 選択してください`; in Traditional Chinese
   `您之前曾將這家商店歸在此類別` and `無法建議類別 — 請自行選擇`.
6. **A flip takes the source with the category, and brings both back.**
   **Continue**, and click the Kiosk row's **Expense** toggle. **Pass:** the
   row is income, its chip *Other Income*, its dot
   `['low-confidence', 'No category could be suggested — please pick one', 'Other Income']`,
   and the card's row holds
   `movedCategory: { suggestedCategoryId: 'entertainment', categoryConfidence: 0.95, categorySource: 'memory' }`
   with no `categorySource` of its own
   (`ng.getComponent(document.querySelector('app-transaction-preview-table')).transactions[1]`).
   Click the toggle again. **Pass:** *Entertainment*, green, *You filed this
   merchant here before*, and no `movedCategory`. A catch-all nobody chose
   never says the reviewer filed the merchant there.
7. **A backup's own category.** Leave the wizard without importing. On
   `/import/file`, a file `sourced-backup.json`, `{ transactions: [...] }`
   with two expense rows: one with `categoryId: 'food'`, one with an id the
   account never had. **Process with AI**. **Pass:**
   `[['high-confidence', 'This category comes from the backup', 'Food & Drinks'], ['low-confidence', 'No category could be suggested — please pick one', 'Other']]`,
   and in Japanese and Traditional Chinese `このカテゴリはバックアップのものです`
   and `此類別來自備份` for the first. Leave without importing.
8. **At a phone's width**, a read only. Set the pane to 375px, load
   `/import/file`, feed step 5's file again and press through to the review
   step from the console. **Pass:** `document.documentElement.scrollWidth` is
   375, no element of the card ends right of the viewport, and every button,
   input and graphic on it has a name.

The journey leaves two imported rows and their two memory entries in Alex's
account, which go with the emulators. A fixture row dated the same day and of
the same amount as a seeded one is offered as a possible duplicate: tick it,
or choose another amount.

### 120. The reader's language, late: a sort, a filter date, an open calendar and a tab link

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 119,
in English ([the run order](#emulator-journeys)), with no provider. Four
places still followed the device, or the language of an earlier moment, or
said nothing: the description sort collated as the device's language does,
From and To refused text with an outline and no reason, a calendar open
across a switch kept its close button's old words, and a link to a budgets
tab did nothing on a budgets page already open
([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md), [locale-formatting.md](locale-formatting.md),
[accessibility.md](accessibility.md), [reminders.md](reminders.md)). The
reminders booked again in a new language are not in a browser's reach; the
service's spec and `reminder.service.smoke.spec.ts` hold them.

The language is switched through the page's own write, as in journey 119's
step 3: the calendar is a modal, and the account document is read once, so
neither Settings nor a second tab can switch it while one is open.

1. **Three rows that order differently.** On `/import/file`, a CSV of three
   expense rows of one day in USD, each `Food & Drinks`: *東京*, *家賃* and
   *apple*. Import all three (one may be offered as a duplicate of a seeded
   row of that day and amount; tick it). **Pass:** *Successfully imported 3
   transactions*.
2. **The sort collates as the account does.** On
   `/transactions?showAll=true`, scroll to the foot of the list until the
   description header is no longer disabled (it sorts the complete list
   only), switch to `ja`, and click the **説明** header. Read the
   descriptions in order:

   ```js
   const names = [...document.querySelectorAll('td.col-description .description-text')].map(e => e.textContent.trim());
   ['apple', '家賃', '東京'].map(name => names.indexOf(name));
   ```

   **Pass:** `apple` among the Latin rows at the head, and the list ending
   `家賃`, `東京`. Switch to `tc` with the sort standing and read again,
   clicking nothing. **Pass:** the list begins `東京`, `家賃`, and the Latin
   rows follow: the order a Traditional Chinese reader's collator gives, and
   the list re-sorted itself. Switch to `en`. **Pass:** the Japanese order.
   Before, all three read as the device ordered them. Shot:
   `120-sort-tc.png`.
3. **The header's description is a sentence.** In each language, the id the
   description header's `.mat-sort-header-container` names in
   `aria-describedby`. **Pass:** `この列で一覧を並べ替えます`, `依此欄排序清單`
   and `Sort the list by this column`, where English read *Sort by*.
4. **A filter date says why it is refused.** In English, open the filters,
   click **From**, type `next tuesday`, and read before leaving the field:

   ```js
   const [from, to] = [...document.querySelectorAll('.filter-grid input.mat-datepicker-input')];
   const described = input => (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
     .map(id => document.getElementById(id)?.textContent.trim()).join('|');
   [described(from), from.getAttribute('aria-invalid'), described(to)];
   ```

   **Pass:** `['', 'false', '']`: nothing is said while the reader types.
   Press Tab. **Pass:** `['Enter a valid date.', 'true', '']`, the field
   outlined in the error colour, the grid where it was and
   `document.documentElement.scrollWidth` equal to `innerWidth`. The
   describing text is 1px square, clipped, and `aria-live="polite"`. At
   375px, a read only: the same three values and no sideways scroll. Shot:
   `120-from-refused.png`.
5. **An open calendar takes the new language.** Click **To**'s calendar
   button. Read the close button, then switch to `ja`, to `tc` and back with
   the calendar open, reading each time:

   ```js
   [document.querySelectorAll('mat-datepicker-content').length,
     document.querySelector('.mat-datepicker-close-button').textContent.trim(),
     document.querySelector('.mat-calendar-period-button').textContent.trim()];
   ```

   **Pass:** `[1, 'Close calendar', 'NOV 2026']`, then
   `[1, 'カレンダーを閉じる', '2026年11月']`, `[1, '關閉日曆', '2026年11月']`
   and the first again, the month being the run's own: one calendar
   throughout, the same button element, still open. The close button kept
   the language it opened in before. Press Escape.
6. **A tab link on a page already open.** Load `/budgets`, click **Goals**,
   and hand the page what a notification's tap hands it:

   ```js
   navigator.serviceWorker.dispatchEvent(new MessageEvent('message',
     { data: { type: 'notification-route', route: '/budgets?tab=budgets' } }));
   ```

   **Pass:** the Budgets tab is the active one
   (`.mdc-tab--active` is the first `.mdc-tab`) and the address is
   `/budgets`, the parameter gone. Click **Goals** and send it again.
   **Pass:** the same. The tab used to stay on Goals, and would have stayed
   there the second time for a different reason: the router ignores a
   navigation to the address it is already on. Wait ten seconds after the
   load before sending: the page arms its tap listener from an idle task.

The journey leaves three imported rows. Clear From, or leave the page, and
end in English.

### 121. Names per item and per sibling, holding the words they show

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 120,
in English ([the run order](#emulator-journeys)), with no provider. Controls
stamped once per item still read alike where their name was their own text:
a goal's *View Transactions* and *Contribute*, the review card's *Add
location*, *Add tag* and *Notes*, an import record's buttons, an insight
card's, the dashboard's two *View All* and every receipt thumbnail's alt.
Sibling controls that can show together shared one bare name: the form's two
*Close* dismissals, and the AI page's three key removals, three links and
three test buttons. The review card's *Split* and merge triggers were not
named by the words they show, and the filter panel's two text boxes were
named by their placeholders alone. Each is now named by its item or by what
it acts on, and each name holds the words the control shows
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[accessibility.md](accessibility.md)). The first run met four more of the
same kind on the way, the AI page's two *Forget all*, the filters' two *Open
calendar*, the period chip's clear named *Close* and a toggle group with no
name, and read each again after its fix (steps 8, 10 to 12). Every name is
read from the DOM ([In a hidden pane](#in-a-hidden-pane)); real clicks, keys
and typing are made at the pane's own width, and 320px is a read only, by
emulation. The language is switched through the page's own write, as in
journey 119's step 3, to `ja`, to `tc` and back to `en`, and a step that
names Japanese and Traditional Chinese reads again after each switch.

**Reading a name against its words.** Paste these first in every evaluation
that reads names. `shown` is what the control shows with its glyphs left
out; `holds` is the house test, the shown words whole inside the name,
compared in the page's language with any case; a trailing ellipsis is left
out of the shown words, as *Merge…* shows one:

```js
const nameOf = el => el.getAttribute('aria-label') ?? (el.getAttribute('aria-labelledby') ?? '')
  .split(/\s+/).filter(Boolean).map(id => document.getElementById(id)?.textContent.trim()).join(' ');
const shown = el => {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"], mat-icon').forEach(n => n.remove());
  return copy.textContent.replace(/\s+/g, ' ').trim();
};
const holds = el => {
  const l = document.documentElement.lang || 'en';
  return nameOf(el).replace(/\s+/g, ' ').toLocaleLowerCase(l)
    .includes(shown(el).replace(/…$/, '').toLocaleLowerCase(l));
};
const read = (selector, root = document) => [...root.querySelectorAll(selector)].map(el => {
  const r = el.getBoundingClientRect();
  return [nameOf(el), shown(el), holds(el), Math.round(r.width), Math.round(r.height)];
});
```

1. **Three rows with receipts.** On `/transactions`, through the page's own
   service, three expense rows of today holding one, two and three images
   built in the page, their ids kept in the tab for journey 123:

   ```js
   const tx = ng.getComponent(document.querySelector('app-transactions')).transactionService;
   const tile = colour => new Promise(done => {
     const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
     const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 16, 16);
     c.toBlob(done, 'image/png');
   });
   const ids = [];
   for (const [count, description] of [[1, 'e2e one image'], [2, 'e2e two images'], [3, 'e2e three images']]) {
     const receiptFiles = [];
     for (let i = 0; i < count; i++) {
       receiptFiles.push(new File([await tile(['#c62828', '#1565c0', '#2e7d32'][i])], `e2e-121-${count}-${i}.png`, { type: 'image/png' }));
     }
     ids.push(await tx.addTransaction({ type: 'expense', amount: count * 5, currency: 'USD',
       categoryId: 'food_restaurants', description, date: new Date(), receiptFiles }));
   }
   sessionStorage.setItem('e2e.receiptRows', JSON.stringify(ids));
   ids;
   ```

   **Pass:** three ids, the rows listed after a reload. `transactionService`
   is private, TypeScript's word, which the running page does not enforce,
   as journey 14 says.
2. **The dashboard's two View All.** On `/dashboard`,
   `read('.view-all-link')`. **Pass:**
   `[['View All Recent Transactions', 'View All', true, 68, 40], ['View All Upcoming Bills', 'View All', true, 68, 40]]`:
   each link names its card around the words it shows, at the 40px floor.
   Both read *View All* alone before, at 68 by 21, under the 24px minimum.
3. **A goal's four actions.** On `/budgets?tab=goals`, make two goals with
   real clicks and typing through **Add Goal**, *e2e-121 bike* and *e2e-121
   trip*, each with a target. On `/transactions`, link *Bookshop* to *e2e-121
   bike* through its edit form's goal control, and save. Back on the Goals
   tab, flushed:

   ```js
   [...document.querySelectorAll('app-goal-progress-card')].map(card => [
     card.querySelector('.goal-name').tagName,
     read('.goal-actions button, mat-card-actions button', card),
     [...card.querySelectorAll('.goal-actions button')].map(b => Math.round(b.getBoundingClientRect().left))]);
   ```

   **Pass:** each goal's name an `H2`; on *e2e-121 bike*'s card *Edit
   e2e-121 bike* and *Delete e2e-121 bike*, 40 by 40, then *View
   Transactions for e2e-121 bike* and *Contribute to e2e-121 bike*; on
   *e2e-121 trip*'s card the same with no *View Transactions*, which shows
   only once a row feeds the goal; any other goal's card, such as journey
   113's, is read the same way; and every `holds` `true`. Edit and Delete
   stand 8px apart: the first run read them at x 528 and 576, where they had
   stood at 536 and 576, butting, their touch spans overlapping. In Japanese and
   Traditional Chinese **Pass:** every `holds` `true`, the names in their
   catalogs' words, *「e2e-121 bike」の取引を表示* and *「e2e-121 bike」に積み立てる*,
   *檢視交易：「e2e-121 bike」* and *存入「e2e-121 bike」*. Shot:
   `121-goals-1024.png`.
4. **The form's three closes.** On `/transactions`, a real click on **Add
   Transaction**, and the dialog flushed once it carries `mdc-dialog--open`.
   Hand the form both offers in its model, as a scan would:

   ```js
   const form = ng.getComponent(document.querySelector('app-transaction-form'));
   form.suggestedCurrency.set({ code: 'JPY', reason: 'session' });
   form.suggestedCoordinates.set({ lat: 35.68, lng: 139.77 });
   'offered';
   ```

   Flush the dialog, then
   `read('app-transaction-form .dialog-header-close, app-transaction-form .suggestion-dismiss')`.
   **Pass:** three names, each its own: *Close* for the dialog, *Dismiss
   the currency suggestion* and *Dismiss the location suggestion*; in
   Japanese *閉じる*, *通貨の提案を閉じる* and *場所の提案を閉じる*; in
   Traditional Chinese *關閉*, *關閉貨幣建議* and *關閉地點建議*. The two
   dismissals' boxes read 32 by 32; Material's 48px touch span stays round
   each, unmeasured, and they are left so. Leave through the form's
   **Cancel**.
5. **The review card's six, on two rows.** On `/import/file`, drop a two-row
   CSV named `rows.csv` as journey 115's step 4 drops its file, both rows
   dated today:

   ```js
   const d = new Date().toLocaleDateString('en-CA');
   const dt = new DataTransfer();
   dt.items.add(new File([`date,description,amount\n${d},e2e-121 coffee beans,-12.50\n${d},e2e-121 bus pass,-40.00\n`], 'rows.csv', { type: 'text/csv' }));
   document.querySelector('app-file-dropzone .dropzone')
     .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
   'dropped';
   ```

   Real clicks on **Process with AI** and **Continue**, then:

   ```js
   [...document.querySelectorAll('.transaction-card')].map(card =>
     read('.split-trigger, .merge-trigger, .remove-trigger, .location-add, .tag-add, .add-notes-btn', card));
   ```

   **Pass:** six entries a card, every `holds` `true` and every height at
   least 40, each name holding its own card's description, so the two cards
   read apart: on the first, *Split e2e-121 coffee beans into two rows*
   showing *Split*, *Merge e2e-121 coffee beans into another row* showing
   *Merge…*, *Remove e2e-121 coffee beans*, *Add location to e2e-121 coffee
   beans*, *Add tag to e2e-121 coffee beans*, and *Notes for e2e-121 coffee
   beans* at 74 by 40, where Notes stood 74 by 36. In Japanese and
   Traditional Chinese the same, every `holds` `true`. Shot:
   `121-review-names.png`. Then real clicks on **Continue** and **Import 2
   Transactions**.
6. **The import record.** On `/import/history`,
   `read('app-import-history mat-card-actions button')`. **Pass:** the
   record's two, *View transactions (2) from rows.csv (11/19/2026 5:33 PM)*
   on the first run and *Delete rows.csv (…) from import history* with the
   same date and time, the import's own; each `holds` `true`, in Japanese
   and Traditional Chinese too.
7. **Insight cards.** On `/reports`, a real click on the **Insights** tab,
   and the open tab body flushed ([In a hidden pane](#in-a-hidden-pane));
   then `read('app-insight-card mat-card-actions button')`. **Pass:** among
   them *View transactions: Falling (Groceries)* and *Show transactions:
   Payday effect*, the cards the seed's rows raise, each `holds` `true`, in
   Japanese and Traditional Chinese too.
8. **The AI page.** Load `/ai`, and put a made-up value into each key's
   model, never into its field: nothing is typed, no field loses focus and
   nothing is pressed, so no key is saved and none is tested:

   ```js
   const page = ng.getComponent(document.querySelector('app-ai-settings-page'));
   for (const key of ['geminiApiKey', 'openaiApiKey', 'claudeApiKey']) page[key].set('e2e-121-not-a-key');
   ng.applyChanges(page);
   'set';
   ```

   Then:

   ```js
   [...document.querySelectorAll('app-ai-settings-page mat-card')].filter(c => c.querySelector('.api-key-field'))
     .map(card => [card.querySelector('.api-key-field mat-label').textContent.trim(),
       read('.api-key-field button, mat-card-actions a, mat-card-actions button', card)]);
   ```

   **Pass:** three cards, their fields labelled *Gemini API key*, *OpenAI
   API key* and *Claude API key*; on each *Remove the Gemini API key*, *Get
   API Key for Gemini* showing *Get API Key*, and *Test Key for Gemini*
   showing *Test Key*, and the same for OpenAI and Claude; every `holds`
   `true`, in Japanese and Traditional Chinese too. The page's switch,
   `read('app-ai-settings-page button[role=switch]')`, reads *Auto-sync when
   online*. Then the memory clears,
   `read('app-ai-settings-page button[mat-stroked-button]')`. **Pass:**
   among them *Forget all remembered categories* and *Forget all remembered
   tags*, each showing *Forget all*, `holds` `true`, 40px tall; in Japanese
   *記憶したカテゴリをすべて削除* and *記憶されたタグをすべて忘れる*, in Traditional
   Chinese *將已記住的分類全部忘記* and *將已記住的標籤全部忘記*. The first run met
   both named *Forget all*, the same in English and in Traditional Chinese
   and apart in Japanese only by the catalog's chance, before *fix: the AI
   page's two Forget all buttons say what they forget*; it read them apart
   after the fix. At 320px, a read only, made on a page reloaded at that
   width after each language switch:
   `[...document.querySelectorAll('app-ai-settings-page .api-key-field .mdc-floating-label')].every(l => l.scrollWidth <= l.clientWidth)`
   is `true` in each language: every label whole. After a live resize or a
   live language switch the first read finds the labels cut, since the
   field measures its label's notch from an observer
   ([In a hidden pane](#in-a-hidden-pane)). Shot: `121-ai-names.png`.
   Reload: the made-up values go with the page.
9. **The filter panel's two boxes.** On `/transactions`, open the filters
   with a real click on their toggle, then:

   ```js
   const box = document.querySelector('app-transaction-filters .search-input');
   const before = [box.getAttribute('aria-label'), box.getAttribute('placeholder')];
   box.removeAttribute('placeholder');
   [before, box.getAttribute('aria-label')];
   ```

   **Pass:** `[['Search transactions', 'Search transactions...'], 'Search transactions']`:
   named in the placeholder's words without its dots, and still named with
   the placeholder gone; *取引を検索* in Japanese, *搜尋交易* in Traditional
   Chinese. A reload puts the placeholder back. Type *Parking* into the box
   and click **Save search**, both real; flush, and with
   [Reading a painted colour](#reading-a-painted-colour)'s arithmetic pasted:

   ```js
   const box = document.querySelector('app-transaction-filters .save-label-input');
   const label = document.querySelector(`app-transaction-filters label[for="${box.id}"]`);
   [box.value, label.textContent.trim(), getComputedStyle(label).fontSize, ratio(label),
     read('.save-search-row button', document.querySelector('app-transaction-filters')).map(([name, , , w, h]) => [name, w, h])];
   ```

   **Pass:** `['Parking', 'Name for this search', '12px', 6.87, [['Save', 40, 40], ['Cancel', 40, 40]]]`:
   a real label, shown while the box holds the query, where nothing said
   what the box was for. In the other palettes, switched as journey 122
   switches them, the caption reads 9.37 with high contrast, 5.84 in dark
   and 11.12 in dark with high contrast; in Japanese *この検索の名前*, in
   Traditional Chinese *此搜尋的名稱*. Hold the panel's host at 280px,
   `document.querySelector('app-transaction-filters').style.width = '280px'`,
   flush, and in a later evaluation:

   ```js
   const host = document.querySelector('app-transaction-filters');
   const label = host.querySelector('.save-name-label');
   const pill = host.querySelector('.save-search-row').getBoundingClientRect();
   [label.scrollWidth <= label.clientWidth, Math.round(label.getBoundingClientRect().width),
     [Math.round(pill.width), Math.round(pill.height)],
     [...host.querySelectorAll('.save-search-row button')].map(b => (r => [Math.round(r.width), Math.round(r.height),
       r.left >= pill.left && r.right <= pill.right])(b.getBoundingClientRect()))];
   ```

   **Pass:** the caption whole, 152px wide, the pill 256 by 60, and Save
   and Cancel 40 by 40 inside it, as the first run read. Put the width back
   (`style.width = ''`) and close the box with a real click on **Cancel**.
   Shot: `121-save-caption.png`. Then
   `read('app-transaction-filters .clear-btn')`. **Pass:**
   `[['', 'Clear all', false, 94, 40]]`: the button has no `aria-label`, so
   `nameOf` reads nothing, and it is named by its own words, *Clear all*,
   at 94 by 40, where it stood 94 by 33.
10. **The calendar buttons.** With the filters open,
    `read('app-transaction-filters mat-datepicker-toggle button')`.
    **Pass:** *Open calendar: From* and *Open calendar: To*, 40 by 40, each
    holding its field's label; in Japanese *カレンダーを開く：開始* and
    *カレンダーを開く：終了*, in Traditional Chinese *開啟日曆：從* and
    *開啟日曆：至*. On `/budgets?tab=recurring`, **Add** and then **Add end
    date**, and the same read on the dialog, `mat-datepicker-toggle button`.
    **Pass:** *Open calendar: Start Date* and *Open calendar: End Date
    (Optional)*; *：開始日* and *：終了日（任意）* after the same words in
    Japanese, *：開始日期* and *：結束日期（選填）* in Traditional Chinese.
    Cancel. On `/household`, **New budget**, and the same read. **Pass:**
    *Open calendar: Starts on* and *Open calendar: Ends on (optional)*, and
    in Japanese and Traditional Chinese the rule's two. Cancel. The
    transaction form's one date field keeps *Open calendar*. The first run
    met the filters' two both named *Open calendar*, before *fix: the
    filters' two calendar buttons name their date field*; the two dialogs
    had the same pair and were named in the same fix.
11. **The period chip's clear.** On `/dashboard`, choose last month through
    the period picker: real clicks on **Select Month**, on **Select Month**
    in its menu and on the month. Then
    `read('app-period-selector .period-chip .clear-btn')`. **Pass:** the
    first run's `[['Clear Oct 2026', '', true, 24, 24]]`, the chip's words
    whole in the name; *2026年10月をクリア* in Japanese and *清除 2026年10月*
    in Traditional Chinese. It was named *Close* before *fix: the period
    chip's clear button says what it clears*. Focus the clear from the
    console, press **Enter**, a real key, flush, and in a later evaluation:

    ```js
    const toggle = document.activeElement.closest('mat-button-toggle');
    [!!document.querySelector('app-period-selector .period-chip'), !!toggle && ng.getComponent(toggle).value,
      toggle?.classList.contains('mat-button-toggle-checked'), document.activeElement.matches(':focus-visible')];
    ```

    **Pass:** `[false, 'thisMonth', true, true]`: the chip gone and focus on
    the checked **This Month** toggle, the clear having taken its own focus
    with it.
12. **Single-choice groups.** On each page below, flushed, the names of
    `mat-button-toggle-group, mat-radio-group, [role=radiogroup]` through
    `nameOf`. **Pass:** none empty: Settings' category manager *Category
    type* (*カテゴリの種類*, *類別類型*), its Theme and Font size as before;
    the dashboard's period selector *Period* (*期間*, *期間*); Reports →
    Categories *Type* (*種類*, *類型*) and Reports → Forecast *Forecast
    period* (*予測期間*, *預測期間*); in their dialogs, the recurring rule's
    *Type*, the goal form's *Goal type* (*目標の種類*, *目標類型*), the
    contribute dialog's *Add or take back* (*追加するか戻すか*, *存入或取回*) and
    the transaction form's *Type*. The first run met the category manager's
    Expenses / Income group with no name, before *fix: the category
    manager's type group has a name*, which named the seven others beside
    it.
13. **The receipt manager's thumbnails.** On `/data`, a real click on
    **Manage receipt images**, and the dialog flushed once open. Then
    `[...document.querySelectorAll('app-receipt-image-manager img.thumbnail')].map(img => img.alt)`,
    and the description its link carries, the tooltip's words, through the
    element its `aria-describedby` names:
    `document.getElementById(document.querySelector('app-receipt-image-manager .thumbnail-link').getAttribute('aria-describedby'))?.textContent.trim()`.
    **Pass:** *Receipt image 1 of 3 for e2e three images* and on, each alt
    naming its row and no two alike; the description *View image*, which
    does not repeat the row;
    in Traditional Chinese *「e2e three images」的第 1 張收據圖片（共 3 張）* first,
    and in Japanese the row's name before the same count. A thumbnail used
    to read *Receipt image 1 of 3*, its number and nothing of its row, and
    two rows' thumbnails could read alike. Shot: `121-thumbnails.png`.
    Close.

**What stays in the specs, and why.** Each surface's spec reads its names in
en, ja and tc through its real template: `goal-progress-card.component.spec.ts`,
`transaction-preview-table.component.spec.ts`,
`receipt-image-manager.component.spec.ts`, `import-history.component.spec.ts`,
`insight-card.component.spec.ts`, `recent-transactions.component.spec.ts`,
`upcoming-bills.component.spec.ts`, `ai-settings-page.component.spec.ts`,
`transaction-filters.component.spec.ts`, `period-selector.component.spec.ts`
and the group's own spec for each group named; label in name is read with
`holdsShownWords` (`core/services/testing/axe.ts`). `icon-labels:check`
holds the same shapes in every template: a repeated control's own text, a
name in every branch of its blocks, siblings that can show together, and a
single-choice group's name. `app.smoke.spec.ts` sweeps the goal card's
actions; `import-wizard.smoke.spec.ts` reads two rows' add buttons apart.

**What it does not drive.** A screen reader's own reading of any name,
whether it reads the search box's placeholder after its name among them;
the per-item names whose surfaces need data the seed does not raise, which
their specs hold; and a saved key, which no step makes.

**Cleanup.** The three rows, the two goals and the link, the two imported
rows and their record stay for journey 123 and then the
[teardown](#teardown). The keys were never saved, every dialog was
cancelled, the panel's width is put back, and the language ends in English.

Five shots: the goal cards, the review card's names, the AI page's names, the
save box's caption, and the thumbnails' manager.

### 122. The upload area: a CSV that holds still, a slot where a photo will land, and measured chips

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 121,
in English ([the run order](#emulator-journeys)), with no provider, on
`/import/file`. A photo dragged past a CSV between two photos slid the CSV's
row aside until the drop, since CDK slides every item a drag passes, a
disabled one too. The CSV's row is now no drag item at all, and the drop
counts the photos alone. While a photo is held the list shows where it will
land as an empty dashed outline in the primary's text colour; the lifted
row keeps up with the pointer and its own layout; the handle is a 40px
target under grab cursors; the reorder arrows' touch targets stop at their
own 28px; and only a row that can move lifts on hover. The
receipt-or-statement chips are scored in four palettes in both states, and
a second press on the picked chip keeps it picked
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md),
[receipt-import.md](receipt-import.md), [accessibility.md](accessibility.md)).
The list is read with journey 111's list read and the photos built with
journey 112's tile. Real clicks and the real drag are made at the pane's own
width; 375px is a read and a drag by page events, by emulation.

**The palettes**, in steps 2 and 5, are switched by the root's three classes,
as the specs' `inPalette` switches them: `light-theme`, `dark-theme` and
`high-contrast`, in the four sets plain (`['light-theme']`), high contrast
(`['light-theme', 'high-contrast']`), dark (`['dark-theme']`) and dark with
high contrast (`['dark-theme', 'high-contrast']`). None of the readers
[Switching the theme](#switching-the-theme) warns of stands on this screen.
Note `document.documentElement.className` first, switch in one evaluation,

```js
const set = ['dark-theme', 'high-contrast'];  // one of the four
for (const name of ['light-theme', 'dark-theme', 'high-contrast']) document.documentElement.classList.toggle(name, set.includes(name));
'switched';
```

and read in a later one, with
[Reading a painted colour](#reading-a-painted-colour)'s arithmetic pasted;
put the noted classes back after.

1. **A CSV between two photos.** Hand the input three files in this order,
   as journey 112's step 2 hands its own:

   ```js
   const tile = colour => new Promise(done => {
     const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
     const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 16, 16);
     c.toBlob(done, 'image/png');
   });
   const dt = new DataTransfer();
   dt.items.add(new File([await tile('#c62828')], 'a.png', { type: 'image/png' }));
   dt.items.add(new File(['date,description,amount\n2026-10-01,e2e-122 coffee,-4.50\n'], 'rows.csv', { type: 'text/csv' }));
   dt.items.add(new File([await tile('#1565c0')], 'b.png', { type: 'image/png' }));
   const input = document.querySelector('app-file-dropzone input[type=file]');
   input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
   'handed';
   ```

   Flush, then:

   ```js
   const list = document.querySelector('app-file-dropzone .file-list');
   const rows = [...list.querySelectorAll(':scope > .file-item')];
   const box = el => (r => [Math.round(r.width), Math.round(r.height)])(el.getBoundingClientRect());
   const meets = (a, b) => (p => (q => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom)(b.getBoundingClientRect()))(a.getBoundingClientRect());
   const arrows = [...list.querySelectorAll('.reorder-btn')];
   const handle = list.querySelector('.drag-handle');
   const lifts = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })
     .flatMap(function flat(r) { return [r, ...(r.cssRules ? [...r.cssRules].flatMap(flat) : [])]; })
     .filter(r => r.selectorText?.includes('.file-item') && r.selectorText.includes(':hover') && r.style.boxShadow)
     .map(r => r.selectorText.replace(/\[_ng(content|host)-[^\]]*\]/g, ''));
   ({
     drag: rows.map(r => [r.classList.contains('cdk-drag'), !!r.querySelector('.drag-handle')]),
     handle: [...box(handle), getComputedStyle(handle).cursor],
     zone: getComputedStyle(document.querySelector('app-file-dropzone .dropzone')).cursor,
     arrows: arrows.map(box),
     apart: arrows.every(a => arrows.every(b => a === b || !meets(a.querySelector('.mat-mdc-button-touch-target'), b))),
     lifts,
   });
   ```

   The flatten keeps each rule and its children: in current Chrome, 156 on
   the second run, every style rule carries a `cssRules` list for nesting,
   empty where nothing nests, so a flatten that kept only the rules without
   one dropped every plain rule and read `lifts` `[]`.

   **Pass:** `drag` `[[true, true], [false, false], [true, true]]`, the
   CSV's row no drag item and no handle; `handle` `[40, 40, 'grab']`; `zone`
   `'default'` once files are picked; `arrows` each `[28, 28]`, and `apart`
   `true`, no arrow's touch target over the other arrow; and `lifts` one
   rule, `.file-list:not(.cdk-drop-list-dragging) .file-item.reorderable:hover`.
   The handle stood 26 by 26 before, the two arrows' touch spans overlapped
   10px, and the zone kept `cursor: pointer` after a pick.
2. **Mid-drag, held by page events.** The press and the moves the specs'
   shared `dragByHandle` makes (`core/services/testing/drag-by-handle.ts`),
   for the dropzone's spec and the wizard's smoke: a press on b's handle
   with the button held and a click count, a move 6px toward a's row, past
   CDK's 5px start, and a move to the middle of a's row, held there. One
   evaluation:

   ```js
   const mouse = (target, type, x, y) => target.dispatchEvent(new MouseEvent(type, { bubbles: true,
     cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, detail: 1 }));
   const rows = [...document.querySelectorAll('app-file-dropzone .file-list > .file-item')];
   const grip = rows[2].querySelector('.drag-handle').getBoundingClientRect();
   const onto = rows[0].getBoundingClientRect();
   const x = grip.left + grip.width / 2, y = grip.top + grip.height / 2, held = onto.top + onto.height / 2;
   window.e2eDrag = { x, held, csvTop: rows[1].getBoundingClientRect().top };
   mouse(rows[2].querySelector('.drag-handle'), 'mousedown', x, y);
   mouse(document, 'mousemove', x, y - 6);
   mouse(document, 'mousemove', x, held);
   'held';
   ```

   In a later evaluation, flushed, with the page's animations finished:

   ```js
   const list = document.querySelector('app-file-dropzone .file-list');
   const row = name => [...list.querySelectorAll(':scope > .file-item:not(.cdk-drag-placeholder):not(.cdk-drag-preview)')]
     .find(r => r.querySelector('.file-name')?.textContent.trim() === name);
   const preview = document.querySelector('.cdk-drag-preview'), slot = document.querySelector('.cdk-drag-placeholder');
   const p = getComputedStyle(preview), s = getComputedStyle(slot);
   ({
     still: [Math.round(row('rows.csv').getBoundingClientRect().top - window.e2eDrag.csvTop),
       row('rows.csv').style.transform, row('a.png').style.transform],
     preview: [preview.parentElement === list, p.transitionProperty, p.boxShadow, p.opacity],
     cursor: [getComputedStyle(preview.querySelector('.drag-handle')).cursor, getComputedStyle(list).cursor],
     slot: [s.borderTopStyle, s.borderTopWidth, s.borderTopColor, getComputedStyle(slot.querySelector('.file-name')).visibility],
   });
   ```

   **Pass:** `still` `[0, '', 'translate3d(0px, 172px, 0px)']`: the CSV's
   row has not moved and carries no transform, while photo a slid 172px down
   to make room; `preview` drawn in the list itself, its transition
   `'border-color, box-shadow'` and no longer every property, so it keeps up
   with the pointer, its shadow the first run's `rgba(0,0,0,.15)` at
   `0 4px 12px`, and opacity `'1'`; `cursor` `['grabbing', 'grabbing']` over
   the handle and the whole list; and `slot`
   `['dashed', '1px', 'rgb(63, 81, 181)', 'hidden']`, an empty outline where
   the photo will land, with nothing of the row shown in it. Shot:
   `122-mid-drag.png`. Still held, the outline against the zone in each
   palette:

   ```js
   const slot = document.querySelector('.cdk-drag-placeholder');
   const colour = getComputedStyle(slot).borderTopColor;
   [ratio(slot, colour), getComputedStyle(document.querySelector('.cdk-drag-preview')).borderTopColor === colour];
   ```

   **Pass:** each over the 3:1 a graphic needs, and the preview's border the
   slot's colour in each. The first run read 6.58 plain, 6.58 with high
   contrast, 6.72 dark and 6.72 dark with high contrast, the figures
   [ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)
   gives for the hovered zone; the second read 6.30, 6.30, 11.6 and 11.6
   against the list's first opaque fill, `#f5f5f5` and `#121212`, the
   figures it gives at rest. Put the classes back, then release, in
   one evaluation with `mouse` pasted again:
   `mouse(document, 'mouseup', window.e2eDrag.x, window.e2eDrag.held)`. Once
   no `.cdk-drag-preview` is left, journey 111's list read. **Pass:** `rows`
   `['b.png', 'rows.csv', 'a.png']`, the photos swapped round the CSV.
3. **The pane's own drag.** From `[b, csv, a]`, drag a by its handle up onto
   b's row with a real pointer, the two points taken from the rects as
   journey 112's step 1 takes them: press, move at least twice, release.
   **Pass:** `rows` `['a.png', 'rows.csv', 'b.png']`; and the wizard's
   preview list followed,
   `[...document.querySelectorAll('.image-previews .preview-name')].map(n => n.textContent.trim())`
   reading `['a.png', 'b.png']`. The first run pressed at (884, 470) and
   released at (884, 284). Shot: `122-real-drag.png`.
4. **At a phone's width, dark.** Set the pane to 375 by 812, load
   `/import/file` at that width, switch to the dark theme as
   [Switching the theme](#switching-the-theme) says, and hand the same three
   files over. **Pass:** the zone's top,
   `document.querySelector('app-file-dropzone .dropzone').getBoundingClientRect().top`,
   at 395, on the first screen (both runs read 403, before the word list
   came to stand 16px over the steps at phone widths); a photo's row, its
   `display` and
   `gridTemplateColumns` read, a grid of `40px 129px 40px`, 111px tall, its
   handle 40 by 40. Press and move as step 2 does, and read
   the preview's top before and after one more move,
   `mouse(document, 'mousemove', window.e2eDrag.x, window.e2eDrag.held + 60)`.
   **Pass:** the preview 60px lower for the pointer's 60px; its parent the
   list, `display: grid` with the row's own columns, 259 by 111, so the
   lifted row keeps its two-line layout; the CSV's row 0px from where it
   stood with no transform; and photo a 194px down. Release. **Pass:**
   `['b.png', 'rows.csv', 'a.png']`. Shot: `122-phone-drag.png`. Clear the
   width and put the theme back.
5. **The chips.** At 1024px with the photos picked, the **Receipts** and
   **Statement** chips under the list:

   ```js
   [...document.querySelectorAll('.image-kind mat-chip-option')].map(chip => {
     const label = chip.querySelector('.mdc-evolution-chip__text-label');
     const picked = chip.querySelector('[aria-selected]').getAttribute('aria-selected');
     return [label.textContent.trim(), picked, ratio(label),
       picked === 'true' ? ratio(chip.querySelector('.mdc-evolution-chip__checkmark')) : null];
   });
   ```

   **Pass:** in each palette the picked chip's label 7.22 and its checkmark
   7.22; the other chip's label 8.56 in the two light palettes and 14.52 in
   the two dark ones. A real click on **Statement** swaps the states, and the
   figures with them. A second real click on the picked chip, on **Statement**
   and then, picked again, on **Receipts**. **Pass:** its `aria-selected`
   stays `'true'`, and
   `ng.getComponent(document.querySelector('app-import-wizard')).imageKind()`
   keeps its value. A second press used to deselect both chips while the
   wizard still read the photos as before. Shot: `122-chips.png`.

**What stays in the specs, and why.** `file-dropzone.component.spec.ts`,
*keeps a CSV's row below the photos while a photo is dragged onto the one
above it* and *moves nothing for a photo dropped on the CSV's row*, through
the real drag the journey's step 2 copies, and the slot, the preview, the
cursors and the reorder targets; `import-wizard.smoke.spec.ts`'s real drag over the real
wizard; and `import-wizard.component.spec.ts` for the chips in four palettes
and in both states, and for a second press. The journey adds a real
pointer, a real layout at two widths and the colours a browser paints.

**What it does not drive.** A touch drag, which
[D1](#d1-a-touch-drag-in-the-upload-list) drives on the iPhone simulator; a
tap on a remove, which [D2](#d2-a-tap-on-a-remove) drives there; the hover
lift under a real pointer, which a pane cannot hold over a row, so the rule is read from the
stylesheet; a cursor as the eye sees it, read here as computed; and the
lifted row's motion frame by frame, which a pane painting a few frames a
second cannot show.

**Cleanup.** Nothing was imported; each load dropped the picks. The theme
and the palette classes are back as they were.

Four shots: the held drag, the pane's drag, the drag at 375px, and the chips.

### 123. A focus indicator inside every button, focus and Undo after a delete, and a quiet dashboard

**Emulators**, as Alex, at the pane's own width of 1024px, after journey 122,
in English and light ([the run order](#emulator-journeys)), with no provider.
A keyboard-focused icon button was marked only by Material's 12% state
layer, and other buttons by the app's own outline round them. Every
Material button now shows Material's own indicator, drawn inside it in the
button's text colour, 2px wide and 3px with high contrast. After a confirmed
delete focus fell to the page with the menu's trigger. It now lands on the
same control of the row now in the deleted row's place, else the row before,
else the empty state's button. A deleted row now leaves the list at once
and can be brought back for ten seconds: the delete waits, and is made real
when the window ends, on leaving the page, when the page is hidden, and
before a sign-out. The sweep of a deleted row's receipts asks storage only
for the slots that still hold an image. And the dashboard's five live reads,
which had no error path, keep what they showed when Firestore shuts down
under them
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
[accessibility.md](accessibility.md), [dashboard.md](dashboard.md)). It
deletes journey 121's three rows with receipts, whose ids are in the tab,
`JSON.parse(sessionStorage.getItem('e2e.receiptRows'))`, in the order one,
two and three images, and two seeded rows, *Parking garage* (`tx-hh-6`) and
*Farmers market* (`tx-hh-3`). Every `:focus-visible` read follows a real
key; the swipe door is the pane's own drag.

**The rows, read after each delete or Undo**, flushed:

```js
const rows = [...document.querySelectorAll('app-transaction-list [data-tx-id]')];
const now = document.activeElement;
const bar = document.querySelector('mat-snack-bar-container');
const at = bar?.getBoundingClientRect();
({
  rows: rows.length,
  focus: [rows.findIndex(r => r.contains(now)), now.getAttribute('aria-label'), now.matches(':focus-visible')],
  notice: bar && [bar.querySelector('.mat-mdc-simple-snack-bar .mat-mdc-snack-bar-label')?.textContent.trim(),
    bar.querySelector('button')?.textContent.trim(), [Math.round(at.width), Math.round(at.height), Math.round(at.top)],
    bar.querySelector('[aria-live]')?.getAttribute('aria-live')],
  said: window.e2eSaid,
});
```

`said` is what the app's announcer was asked to say, logged as
[In a hidden pane](#in-a-hidden-pane)'s *Reading a notice* logs a notice,
since an announcement is gone from the page by the next read. Arm it once
per load, on `/transactions`:

```js
const announcer = ng.getComponent(document.querySelector('app-transactions')).announcer;
window.e2eSaid = [];
const say = announcer.announce.bind(announcer);
announcer.announce = (message, ...rest) => { window.e2eSaid.push(message); return say(message, ...rest); };
'armed';
```

A row's document is read past the rules
([Reading past the rules](#reading-past-the-rules)), from a terminal,
`curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer owner' "$FS/users/<alex-uid>/transactions/<row-id>"`:
200 while it is stored, 404 once it is gone.

1. **The focus indicator on every button kind.** Focus each control below
   with a real **Tab** or **Shift+Tab** from its neighbour, then, with
   [Reading a painted colour](#reading-a-painted-colour)'s arithmetic
   pasted:

   ```js
   const b = document.activeElement;
   const i = getComputedStyle(b.querySelector(':scope > .mat-focus-indicator'), '::before');
   [b.matches(':focus-visible'), i.display, i.borderTopStyle, i.borderTopWidth, i.marginTop, i.borderTopLeftRadius,
     i.borderTopColor === getComputedStyle(b).color, getComputedStyle(b).outlineStyle, ratio(b, i.borderTopColor)];
   ```

   **Pass:** `true`, `'block'`, `'solid'`, `'2px'`, `'0px'`: Material's own
   indicator, shown, solid, 2px wide and inside the button; in the
   button's own text colour, `true`; the app's outline `'none'`; and the
   last value at least 3. The FAB's corner reads `'16px'`, its own. Read
   each again in the three other palettes, switched by the root's classes
   as journey 122 switches them; on `/transactions` the category chips'
   glyphs then keep the colours chosen for the service's theme
   ([Switching the theme](#switching-the-theme)),
   which no read here takes. **Pass:** the width `'3px'` in both
   high-contrast palettes, and the first run's ratios, plain / high
   contrast / dark / dark with high contrast:

   | Control | Where | Ratios |
   |---|---|---|
   | a row's menu, `.action-btn` | `/transactions` | 8.87 / 8.87 / 14.36 / 14.36 |
   | the FAB, **Add Transaction** | `/transactions` | 5.97 / 5.97 / 5.52 / 5.52 |
   | a text button, **Select** | `/transactions` | 5.02 / 5.02 / 8.71 / 8.71 |
   | **Save search**, in its pill | the filters | 8.48 / 8.48 / 10.67 / 10.67 |
   | the period chip's clear | `/dashboard` | 8.34 / 8.34 / 6.96 / 6.96 |
   | the month picker, a month chosen | `/dashboard` | 6.29 / 6.29 / 5.95 / 5.95 |
   | the receipt viewer's header close | the viewer | 8.87 / 8.87 / 14.36 / 14.36 |
   | the viewer's footer **Close**, a text button | the viewer | 5.19 / 5.19 / 8.57 / 8.57 |
   | a flat button, **Add Goal** | `/budgets?tab=goals` | 4.95 / 4.95 / 6.29 / 6.29 |
   | a stroked button, **Contribute** | `/budgets?tab=goals` | 4.94 / 4.94 / 7.77 / 7.77 |
   | a pinned answer's pin, pressed | `/search-history` | 6.30 / 6.30 / 5.43 / 5.43 |

   The period chip and the month picker's fill need a month chosen, as
   journey 121's step 11 chooses one; the picker's fill read
   `rgb(79, 70, 229)`, where the app's old outline in its one colour stood
   at 1.09:1. The viewer opens from **View receipt for e2e two images** on
   `/transactions`. The pin needs a stored answer: in a run of the whole
   order journeys 92 and 95 leave one, and a run of these journeys alone
   writes one as journey 92's step 4 does. Pin it with a real click on its
   pin before the read and unpin it the same way after. Put the classes
   back and clear the month. Shot: `123-indicator-fab.png`.
2. **Delete from the desktop menu, by keyboard.** On `/transactions`, arm
   the announcer, focus *e2e two images*'s menu button from the console,
   `document.querySelector('[aria-label="More actions for e2e two images"]').focus()`,
   and press **Enter**, **End** and **Enter**, real keys: the menu, its last
   item Delete, the confirm. In a hidden pane a **Tab** sent with them can
   land before the confirm takes focus, so focus the confirm's **Cancel**
   from the console,
   `document.querySelector('app-confirm-dialog mat-dialog-actions button').focus()`,
   and press **Tab** and **Enter**, real keys: its Delete. Before the last
   Enter, the confirm reads *Are you sure you want to delete "e2e two
   images"?*. Then the rows read, once; where step 3's Undo follows, focus
   the notice's **Undo** at the end of that same evaluation,
   `document.querySelector('mat-snack-bar-container button').focus()`,
   since the window is ten seconds and a hidden pane's evaluations can
   outlast it ([In a hidden pane](#in-a-hidden-pane)). **Pass:** `rows` one
   fewer, 15 to 14 on the first run; `focus`
   `[1, 'More actions for e2e one image', true]`, the menu button of the
   row now in the deleted row's place; `notice`
   *Deleted e2e two images* with its **Undo** action, 344 by 48 at 712 of a
   768px window, its own live region `'off'`; and `said` holding
   *Deleted e2e two images. Undo is available for a few seconds.* once:
   the app's announcer says the notice and names its action, since the
   snackbar's own region is off. The document still answers 200: the
   delete waits. Shot: `123-deleted-notice.png`.
3. **Undo.** Focus the notice's **Undo** from the console and press
   **Enter**, a real key. **Pass:** the row back at index 1, `rows` 15
   again, focus on its menu button, `said` ending *Restored e2e two images*,
   and the document 200.
4. **A window waited out, with an emptied slot.** On `/data`, **Manage
   receipt images**, a real click on **Remove image 2 of e2e three
   images** and on its confirm's **Remove**; close. Past the rules, the
   row's `receiptUrls` holds its first and third addresses with `''`
   between them, and its `receiptCount` is 2.
   Log the storage requests on `/transactions`, after its load:

   ```js
   window.e2eStorage = [];
   const open = XMLHttpRequest.prototype.open;
   XMLHttpRequest.prototype.open = function (method, url, ...rest) {
     if (String(url).includes('/v0/b/')) window.e2eStorage.push([method, decodeURIComponent(String(url).split('/o/')[1] ?? '').split('?')[0]]);
     return open.call(this, method, url, ...rest);
   };
   'logging';
   ```

   Delete *e2e three images* as step 2 does, stay on the page with the
   pointer off the notice, and read the document from a terminal every
   second or so: a notice that is hovered or focused holds the window.
   **Pass:** 200 until the window ends and 404 after it: the first run read
   200 at 7.7 s, 8.9 s and 10.1 s and 404 at 11.3 s. Then
   `window.e2eStorage`. **Pass:** two `DELETE`s,
   `users/<alex-uid>/receipts/<row-id>` and
   `users/<alex-uid>/receipts/<row-id>_2`, and nothing for slot 1, whose
   image was gone; the sweep used to ask for it, and storage answered 404.
   Then the Storage emulator's listing, past its rules with the same owner
   token:

   ```bash
   curl -s -H 'Authorization: Bearer owner' \
     'http://127.0.0.1:9199/v0/b/demo-home-account.appspot.com/o?prefix=users%2F<alex-uid>%2Freceipts%2F' |
     grep -o '<row-id>[^"]*'
   ```

   **Pass:** it prints nothing: no object of the row is left.
5. **A window cut short by leaving.** Delete *e2e one image* the same way.
   **Pass:** the document 200 while the page stands. Open `/dashboard`
   through the header's router inside the window,
   `ng.getComponent(document.querySelector('app-header')).router.navigateByUrl('/dashboard')`.
   **Pass:** 404 straight after, 0.6 s after the delete on the first run;
   one more `DELETE` in `window.e2eStorage`, the row's one image; the
   notice gone; and no error notice.
6. **The phone's menu, dark.** Set the pane to 375 by 812, load
   `/transactions` at that width and switch to the dark theme. Arm the
   announcer, focus *Parking garage*'s `.row-menu-btn` from the console and
   delete as step 2 does, by keyboard. **Pass:** `rows` one fewer, 13 to 12
   on the first run; the totals line, `.period-totals-line`, one figure
   lower by the row's amount, $2,550.98 to $2,538.98 on the first run;
   `focus` on the `.row-menu-btn` of the row now at index 1; and the notice
   359 by 48, from 692 to 740, above the bottom navigation, whose top is at
   748, its text 10.15:1 and its **Undo** 5.01:1 and 64 by 40. Undo as
   step 3 does. **Pass:** the row back at index 1, the totals back, focus on
   its menu button, and *Restored Parking garage*. Shot:
   `123-phone-notice.png`.
7. **The swipe door.** Still at 375px, drag the first row from right to left
   with the pane's own pointer, from x 234 to x 84 on the first run,
   pressing on its description line, `.row-description`: the category strip
   under it, `.row-category`, scrolls sideways on its own and by design
   starts no swipe, so a drag begun there is a tap that opens the edit form,
   to be closed by **Cancel**. **Pass:** the drawer open, its **Edit** and
   **Delete** 72 by 83 and named for the row, *Edit …* and *Delete …*. A
   real click on **Delete**, and the confirm's **Delete**. **Pass:** the row
   gone, and focus on the `.row-menu-btn` of the row now at index 0, since
   the drawer's own button is hidden once it closes. Undo as step 3 does.
   **Pass:** the row back at index 0 with focus on its menu button, the
   drawer closed. Shot: `123-swipe-drawer.png`. Clear the width and switch
   back to light.
8. **After a reload.** **Pass:** the two rows deleted for real, *e2e one
   image* and *e2e three images*, are not listed, and the rows Undo brought
   back, *e2e two images* and *Parking garage*, are.
9. **A sign-out inside the window.** Delete *Farmers market* as step 2
   does. **Pass:** the document 200 while the notice is up. Then the
   header's account menu, **Sign Out**, real clicks. In a slow pane the two
   clicks may not fit the window, and the row is then deleted by its timer
   before the sign-out; so they may be made from the console instead, in one
   evaluation straight after the confirm, `click()` on
   `app-header .user-menu-button` and then on the menu's **Sign Out**, since
   what the step proves is the flush before the sign-out. **Pass:** `/login`
   0.4 s later on the first run and 0.16 s on the second, the document 404
   by then, and no console error: a sign-out makes the waiting delete real
   first. Sign Alex back in
   ([Signing in a seeded account](#signing-in-a-seeded-account)).
10. **Last: a Firestore shutdown under the dashboard.** On `/dashboard`,
    note the cards' words, log the page's own failures,

    ```js
    window.e2eErrors = [];
    addEventListener('error', e => window.e2eErrors.push(String(e.message)));
    addEventListener('unhandledrejection', e => window.e2eErrors.push(String(e.reason)));
    'listening';
    ```

    and delete the origin's databases with pre-flight check 8's two
    IndexedDB lines. **Pass:** the console holds Firestore's own warnings,
    *Terminating Firestore due to IndexedDb database deletion* among them,
    and the app's *[OfflineQueue] Closing so a newer version can open* and
    *[RowSharing] The account's households were not read; no share controls
    are offered*, and no `[GlobalErrorHandler]` line and no error-level line;
    `window.e2eErrors` `[]`; no *Error* notice; and the cards show what they
    showed. The session stays: it lives in local storage. The same deletion
    used to log five `[GlobalErrorHandler] FirebaseError: Firestore shutting
    down` errors and raise the *Error* notice. Reload before journey 124:
    the page's Firestore is gone until a load opens it again.

**What stays in the specs, and why.** `focus-indicator.spec.ts` holds the
indicator on every kind of Material button, its width, its colour and its
place inside, and the component specs of the filters, the dropzone and the
saved answers hold it on their own surfaces. `transaction-list.component.spec.ts`
and `transactions.component.spec.ts` hold focus after a row leaves from each
of its three doors; `pending-delete.service.spec.ts` the one pending delete,
its single flush and the sign-out doors; and
`features/transactions/delete-undo.smoke.spec.ts` the same delete, focus and
Undo against the emulators, through to the household copy.
`transaction.service.spec.ts` and `transaction-receipts.smoke.spec.ts` hold
the sweep's slots. `dashboard.component.spec.ts`, under *a live read that
fails*, errors each of the five reads; no emulator case does, since a
shutdown would break the app every later smoke case shares.

**What it does not drive.** A delete that fails and brings the row back,
which the specs hold; the notice's timer held while it is hovered or
focused, which `pending-delete.service.spec.ts` holds; the totals line on a
delete and an Undo from the desktop menu and the swipe door, which the
first run read at the phone's menu alone (step 6); a tab closed inside the
window; a held key; and a screen reader's own reading of the notice.

**Cleanup.** *e2e one image*, *e2e three images* and *Farmers market* are
deleted for real, their receipts with them; *e2e two images* and *Parking
garage* are back. The answer's pin and the period are as they were, the
width, the theme and the palette classes too, and Alex is signed in after a
reload. A stored answer written for step 1 goes with the emulators at the
[teardown](#teardown).

Four shots: the FAB's indicator, the desktop notice, the phone's notice above
the bottom bar, and the open drawer.

### 124. Headings one level apart, focus handed on, and a stylesheet without spec-only rules

**Emulators**, as Alex and as an account with no data, at the pane's own
width of 1024px, after journey 123, in English and light
([the run order](#emulator-journeys)), with no provider. The dashboard's
card titles, the budget card's name, the Data page's sections and the first
empty state under a page's title sat two levels under the page's `h1`, a
goal's name was no heading, and the sign-in page had none. Each page's
headings now step one level at a time, and the walkthrough fails a page that
skips one. The private copies of one focus hand-off are one helper, and the
stylesheet ships no utility that only a spec names
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
[ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md),
[accessibility.md](accessibility.md), [performance.md](performance.md)).
Real clicks and keys at the pane's own width.

**The empty account.** Before the journey, make a fourth account on the
Auth emulator with no data, the way `docs/ui-audit/tools/seed-household.mjs`
makes each seeded one (`accounts:signInWithIdp`, with a Google id token the
emulator takes unsigned), under a `sub`, a name and an address no seeded
account uses, and write its session record, in the seed's shape, to a file
outside the repository that only its owner can read: it carries live
emulator tokens, as the sessions file does. Nothing is written for it in
Firestore. It is signed in and out the way
[Signing in a seeded account](#signing-in-a-seeded-account) swaps a seeded
one in.

**The outline**, read on each page and in each tab, flushed, the open tab
body's components with it ([In a hidden pane](#in-a-hidden-pane)):

```js
const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')]
  .filter(h => h.checkVisibility() && !h.closest('[aria-hidden="true"]'))
  .map(h => [Number(h.getAttribute('aria-level') ?? (/^H\d$/.test(h.tagName) ? h.tagName[1] : 2)), h.textContent.trim().slice(0, 30)]);
[heads.map(([level, text]) => `H${level} ${text}`), heads.every(([level], i) => i === 0 || level <= heads[i - 1][0] + 1)];
```

The second value is `true` where no heading sits more than one level under
the one before it; a `role="heading"` with no `aria-level` counts as level
2, as ARIA reads it. An open dialog leaves the page `aria-hidden`, so the
read gives the dialog's own outline then.

1. **Alex's pages.** The outline of `/dashboard`, `/budgets` in each of its
   three tabs, `/data`, `/settings`, `/reports` in each of its five tabs,
   `/household`, `/about`, `/import/file`, `/import/history`,
   `/search-history` and `/ai`. **Pass:** each opens with its `H1` and reads
   `true`. The dashboard reads `H1`, its four cards' titles `H2` and
   Upcoming Bills' day headers `H3` under theirs, where the titles were
   `H3`; the Data page `H1` over five `H2` sections; a goal's name `H2`.
   Wherever a page shows an empty state, the first under the page's `h1`
   reads `H2` and one under a card's title `H3`: the first run read *No
   goals yet*, *No saved answers yet* and *No sign-ins recorded yet* at
   `H2`, and *No countries recorded yet* at `H3`. Shot:
   `124-outline-dashboard.png`.
2. **The shared hand-off.** On `/settings?panel=dashboard`, arm the
   announcer as journey 123 does, on `app-dashboard-layout-settings` in
   place of `app-transactions`. Focus **Move Recent Transactions down** from
   the console and press **Enter**, a real key; flush, and in a later
   evaluation read `document.activeElement.getAttribute('aria-label')` and
   `window.e2eSaid`. **Pass:** focus still on *Move Recent Transactions
   down*, on the moved row, and *Recent Transactions moved to position 2 of
   5* said. Focus **Move Recent Transactions up** and press **Enter**.
   **Pass:** the row back at the top, its Move up disabled, and focus on
   its *Move Recent Transactions down*. Press **Reset**, as journey 25
   does, so no layout stays stored. Then the receipt viewer: on
   `/transactions`, a real click on **View receipt for e2e two images**,
   flushed once open, and **Next image** focused and pressed with **Enter**
   until the last image. **Pass:** Next disabled there and focus on
   **Previous image**. Close.
3. **The stylesheet.** On a signed-in page, two probes, one wearing the
   alias utility and one painted with its token:

   ```js
   const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })
     .flatMap(function flat(r) { return [r, ...(r.cssRules ? [...r.cssRules].flatMap(flat) : [])]; })
     .filter(r => r.selectorText);
   const probe = style => Object.assign(document.body.appendChild(document.createElement('span')), style);
   const [alias, token] = [probe({ className: 'text-fg-secondary' }), probe({})];
   token.style.color = 'var(--text-secondary)';
   const read = [rules.length, rules.filter(r => /\.ring(?![\w-])/.test(r.selectorText)).length,
     rules.some(r => r.selectorText === '.text-fg-secondary'), getComputedStyle(alias).color, getComputedStyle(token).color];
   alias.remove(); token.remove();
   read;
   ```

   **Pass:** `0` rules name the bare `.ring`; `.text-fg-secondary` is in
   the sheet, though no template on the page may wear it; and the two
   probes paint one colour, `rgb(55, 65, 81)` in light on the first run,
   the colour `--text-secondary` resolves to. The flatten is journey 122's
   step 1's, which keeps each rule and its children. The first run counted
   792 rules, on a development serve, and the second 889: the count is the
   page's and the venue's, and the absence is the reading, so long as the
   count is not 0, which is a flatten that dropped the rules, as the old
   flatten did on the second run.
4. **An account with no data.** Swap the empty account in, its record
   written into local storage and the page reloaded. The welcome shows only
   to an account that has never closed it, its
   `preferences.onboardingCompleted` unset: on a new empty account,
   **Pass:** its welcome dialog reads `['H2 …', 'H3 …']` in order, `true`;
   **Skip** it. An empty account reused from an earlier run that closed its
   welcome shows none, as on the second run, and there is nothing to read.
   Then the outline of `/dashboard`, `/transactions`, `/budgets` in its
   three tabs, `/reports` in its five, `/data`, `/import/history`,
   `/search-history` and `/household`. **Pass:** `true` everywhere: on the
   dashboard the cards' titles `H2` and their empty states `H3`, and on
   every other page the first empty state `H2` under the page's `H1`.
   Nothing on them is unnamed, with journey 121's helpers pasted:

   ```js
   [...document.querySelectorAll('.content-wrapper :is(button, a[href], input, [role=combobox], [role=switch])')]
     .filter(el => el.checkVisibility())
     .filter(el => !(nameOf(el) || shown(el) || [...(el.labels ?? [])].map(l => l.textContent.trim()).join(' ')))
     .map(el => el.outerHTML.slice(0, 80));
   ```

   reads `[]`; and
   [Reading a painted colour](#reading-a-painted-colour)'s
   `lowest(document.querySelector('.content-wrapper'))` lists nothing under
   its bar. Shot: `124-empty-dashboard.png`.
5. **The sign-in page.** Sign the empty account out through the header's
   account menu. On `/login`, the outline, and:

   ```js
   const title = document.querySelector('app-login h1');
   const s = getComputedStyle(title);
   [title.classList.contains('mat-mdc-card-title'), s.fontSize, s.fontWeight, s.lineHeight, s.margin,
     document.documentElement.scrollWidth === innerWidth];
   ```

   **Pass:** the outline `['H1 Home Account']`, `true`; and
   `[true, '22px', '400', '28px', '0px', true]`: one heading, the card's
   own title, in the look the title had, since the card's own sheet loads
   after the utilities in the app. Karma loads the sheets the other way
   round, and there the utilities win, 24px / 700 / 32px with a 16px top
   margin; `login.component.spec.ts` reads the title in both orders. The
   page had no heading before *fix: the sign-in
   page's title is its heading*. The lead line,
   `app-login p.text-fg-secondary`, paints the colour of step 3's token
   probe in each of the four palettes, switched by the root's classes as
   journey 122 switches them; and step 3's rule read finds no `.ring` among
   the page's 493 rules on the first run and 447 on the second. Shot:
   `124-login.png`. Sign Alex back in.
6. **At a phone's width, dark.** Set the pane to 375 by 812, load
   `/dashboard` at that width and switch to the dark theme as
   [Switching the theme](#switching-the-theme) says, moving on through the
   header's router. On `/dashboard`, `/data`, `/ai`, `/reports`,
   `/settings`, `/search-history`, `/import/history`, `/household` and
   `/about`, the outline and
   `document.documentElement.scrollWidth === innerWidth`. **Pass:** `true`
   and `true` on each, as the first run read them. Clear the width and
   switch back to light.

**What stays in the specs, and why.** The walkthrough in `app.smoke.spec.ts`
runs a one-rule `heading-order` pass on every page it opens, with the
wizard's guard against a page that holds no heading, and holds the login
page's lead line and the absent `.ring` rule; `axe.spec.ts`, under *the
heading run*, shows the pass fail on a skipped level; and the tabs the
walkthrough does not open are held by their components' outline cases and
by this journey. `focus-when-rendered.spec.ts` holds the shared hand-off,
its guard and its held-key drop, and each caller's spec its own hand-off.
`theme-aliases.spec.ts` holds each alias utility painting its token in every
palette, and
`login.component.spec.ts` the one `h1` and its look in either sheet order.

**What it does not drive.** The hand-offs of a split purchase's parts and of
the note lens, since the seed has no split purchase and no note is
translated without a provider; a key held down across a hand-off, which a
pane cannot make, so a burst of presses is recorded unjudged as journey
112's step 4 says, and the helper's spec holds it; the headings a model
writes into the AI summary and the insight narrative; and the strips' own
scroll in a tab, which a hidden pane's observer does not run.

**Cleanup.** The layout is reset (step 2), the empty account is signed out,
Alex is signed in again, and the width and the theme are as they were. The
empty account itself goes with the emulators, and the file holding its
session record is deleted with the sessions file at the
[teardown](#teardown).

Three shots: the dashboard's outline, the empty account's dashboard, and the
sign-in page.

## Device journeys

Four journeys driven on the iPhone simulator, an iPhone 17 on iOS 26.2, for
what only WebKit on a phone shows: a finger's drag and tap in the upload
list, a notice above a phone's tab bar, and, in the native build, a local
notification, its tap and the on-device reader. They are lettered rather
than numbered.

**D1 to D3, Mobile Safari against the emulators.** The emulators and
`npm run start:emulators` as for any emulator journey
([Pre-flight](#pre-flight)), with the one more seed D3 names for its row,
and Safari on the simulator opening
`http://localhost:4300`: the same WebKit as the app's web view, with nothing
real read or written. Alex signs in through the Auth emulator's own account
chooser. Each time the address is opened on the simulator from outside
Safari, Safari opens a tab of its own, so other tabs of the same origin and
account may stand open beside the page; D3 says what they did. They end
with the [teardown](#teardown). No Web Inspector runs check 8's script on
the simulator, so its origin is cleared there by Safari's *Clear History
and Website Data* in the simulator's Settings.

**D4, the native build, on production.** `npm run build:ios` and a signed
simulator build (`xcodebuild build -scheme App`), then
`ios/App/App/Info.plist` and `Package.resolved` reverted. The native build
signs in to production, so D4 runs only on the owner's go-ahead, on an
account the owner signs in, and each of its writes is listed in
[What a run may touch](#what-a-run-may-touch) and put back. It spans two
days, or more where a missed reading is set up again for the next morning:
a reminder for 09:00 is booked the day before.

**How a step is driven.** By finger: taps, long presses and touch paths, in
the simulator's device points. A shot is the evidence: a step's reading is
what its shot shows, beside, in D4, what the app's console logs from a
relaunch, and, in D3, the emulators read over REST from a shell, as
[Reading past the rules](#reading-past-the-rules) gives the calls.

**What cannot be read there.** No Web Inspector is attached: no
`document.activeElement`, and no pending request's body. Where focus lands
is read only as the indicator a shot shows, so a row that takes focus and
draws none is not read at all. Nor iOS 15: this Mac runs only the iOS 26.2
runtime (15.5 is listed unavailable), so the iOS 15 gaps wait on the floor
#559 asks the owner to settle.

### D1. A touch drag in the upload list

**Mobile Safari against the emulators**, as Alex, at the phone's own width,
on `/import/file`. Every drag of a photo in the upload list had been made by
page mouse events or the pane's pointer (journeys 112 and 122); this one is
a finger's.

1. **Sign in.** Alex through the Auth emulator's account chooser. **Pass:**
   signed in; on the way, the sign-in card draws its logo above its title in
   WebKit.
2. **Three photos.** Three screenshots, `photo-1` to `photo-3`, in the
   simulator's photo library, picked through the zone's **Photo Library**
   sheet. **Pass:** three rows, `photo-3`, `photo-2`, `photo-1`.
3. **A finger's drag.** A touch path from row 3's handle, held 350 ms before
   it moves, to above row 1, and released. **Pass:** the rows read
   `photo-1`, `photo-3`, `photo-2`, their badges 1, 2 and 3; the preview
   strip follows the new order; and neither the page nor the list scrolled:
   **Add more files** stands at the same height. Shot: `d1-after-drag.png`.

**What it does not drive.** **Process with AI**, which needs a provider; a
CSV among the photos; a tap on an arrow, whose hand-off is still open
([the ledger's F43](ui-audit/ledger-2026-11.md#f43-a-tap-on-a-photos-arrow-still-hands-focus-on-to-the-moved-photos-arrow));
and where focus stands after the drag, which no Web Inspector reads here.

**Cleanup.** Nothing was imported. The three photos stay in the simulator's
photo library.

One shot: the list after the drag.

### D2. A tap on a remove

**Mobile Safari against the emulators**, as Alex, at the phone's own width,
on `/import/file`, with photos listed. A tap on WebKit presses a button it
does not focus, and the remove handed focus on to the next remove whatever
had held it, so a tap could draw the focus indicator there unasked. Since
*fix: a tap on a remove that held no focus moves none*, the remove hands
focus on only when focus was in the zone as it was pressed (journey 112
reads the hand-off by keys).

1. **A tap on the first row's remove**, with nothing focused before.
   **Pass:** the row leaves, and the remove now in its place draws no focus
   indicator. Shot: `d2-reread-after-fix.png`. The first reading drew the
   indicator, until a tap on plain text cleared it
   ([The runs on record](#the-runs-on-record)).
   What stays is WebKit's hover under the finger: the remove now in its
   place is red and its row keeps the hover border until the next tap
   elsewhere, and once the list is empty the empty zone keeps its hover
   fill after a tap the same way. No rule here holds a hover look to a
   pointer that can hover
   ([the ledger's F38](ui-audit/ledger-2026-11.md#f38-a-tap-in-the-upload-area-leaves-its-hover-look-standing-on-webkit)).

**What stays in the specs, and why.** `file-dropzone.component.spec.ts`,
under *focus after a row is removed*: *moves no focus when an unfocused
remove is pressed, as a WebKit tap leaves it* and *moves no focus from an
arrow the zone still shows when an unfocused remove is pressed*, each a
click on a remove that holds no focus, as a tap leaves it; the hand-offs by
key and by a focused click are journey 112's list.

**What it does not drive.** A tap on a photo's arrow, which still hands
focus on (F43, unread on a device); and VoiceOver's double-tap on a remove,
which needs a real iPhone: the simulator has no VoiceOver, so where
VoiceOver's place lands once the row goes is unread.

**Cleanup.** Nothing was imported; the picks went with the page.

Two shots: the first reading's indicator, and the second reading's none.

### D3. A delete its page did not finish, and the notice above the tab bar

**Mobile Safari against the emulators**, as Alex, at the phone's own width,
on `/transactions`. A deleted row waits out its Undo window before its
delete is made; a closed tab inside the window can keep the row, and the
account's next signed-in start finishes the delete its page did not. The
row is read over REST from a shell,
`$FS/users/<uid>/transactions/ovf-001` with the owner token, answering 200
while it is stored and 404 once it is gone.

That row is not Pre-flight's. `ovf-001` is the first of the four hostile
rows of `docs/ui-audit/tools/hostile-rows.mjs`, which `seed-household.mjs`
does not write: `seed-audit.mjs` moves them to the newest moments of this
month, so `ovf-001` heads the list. It runs after
[Pre-flight](#pre-flight)'s step 7 and before its step 8, with the same
sessions file, and [the harness README](ui-audit/tools/README.md) lists
what else it seeds:

```bash
node docs/ui-audit/tools/seed-audit.mjs <scratch>/sessions.json
```

1. **A window of 2 minutes.** On `/settings`, the undo window set to *2
   minutes*. **Pass:** saved, `preferences.undoWindowSeconds` 120.
2. **A delete, and the notice.** Row `ovf-001` deleted. **Pass:** the
   header's count one lower; the notice's bottom stands at
   about 704pt, above the tab bar's top at about 712pt. Shot:
   `d3-notice.png`. Over REST at once: 200, the delete waiting.
3. **The tab closed inside the window**, from Safari's tab overview, and the
   row read over REST every three seconds. **Pass**, as step 4's
   precondition: 200 at each read, no delete landing as the page went. It
   is no pass for the flush made on hiding the page, which may have run
   without landing, and which no Web Inspector shows running here. A 404
   there would be that flush landing, and the resume would go unread.
4. **The page opened again.** **Pass:** 200 at the first read, then 404
   within about five seconds, inside the 2-minute window; the header's count
   the one step 2 read, and the month's expenses less the row's amount in
   the base currency. No budget names the row's
   category on its own: `b-food`, its parent's, read 0 spent before and
   after, so the budget's part of the delete reads nothing here.

**What it does not drive.** The flush made on hiding the page: on
2026-11-26 none landed as the tab closed, and whether one ran is not read
here. And where focus lands after the
delete, which no Web Inspector reads here.

**Cleanup.** The delete and the 2-minute window are writes to the emulators,
and go with them at the [teardown](#teardown).

One shot: the notice above the tab bar.

### D4. A reminder and its tap, the notice in the app's own web view, and the device's sentence

**The native build on the iPhone simulator, signed in to production**, only
on the owner's go-ahead, on the account the owner signs in, over two days.
Every write is
[What a run may touch](#what-a-run-may-touch)'s, and the state each puts
back is read first. The evening half books a reminder for the next 09:00;
the morning half reads it, and builds nothing.

1. **The state before.** In Settings: the language, the text size,
   *Send reminders*, the undo window, and on Recurring the account's own
   rules. **Pass:** each noted for the put-back; the undo window is read
   and never written.
2. **A reminder for the morning.** *Send reminders* switched on, the
   simulator's permission to notify allowed. A monthly rule,
   *D4 device run test*: an expense of NT$1 in Food & Drinks, starting the
   day after next, with a reminder one day before. Relaunch, and read the
   app's console for `LocalNotifications` `getPending`. **Pass:** one
   notification, at 09:00 local the next morning, its body *D4 device run
   test is due in 1 day*, its `extra.route` `/dashboard?bill=<the rule's
   id>`. With the keyboard up in the rule dialog, the dialog's title draws
   under the status bar and the Dynamic Island
   ([the ledger's F37](ui-audit/ledger-2026-11.md#f37-in-the-native-app-the-rule-dialogs-title-draws-under-the-status-bar-and-the-dynamic-island-while-the-keyboard-is-up)).
   Shot: `d4-dialog-title-under-island.png`.
3. **The notice in the app's web view.** At the phone's width and the
   account's text size, a row added for the read, *D4 device run test row*,
   NT$1, so no real row is at risk, then deleted from the list. **Pass:**
   the list's count one lower; the notice's bottom at about 768pt, the tab
   bar's top at about 777pt, no overlap. **Undo** inside the window.
   **Pass:** the row back, the count as it was. Then deleted for good.
   **Pass:** the list's count and the month's expenses as they were before
   the row was added.
4. **The language, before 09:00.** Switched in Settings, and the pending
   list read again. **Pass:** the same notification, its body in the new
   language. Not yet read on a device
   ([The runs on record](#the-runs-on-record)).
5. **The banner and its tap.** **Pass:** delivered at 09:00, *Home
   Account* over *D4 device run test is due in 1 day*, in the language then
   set. Shot: `d4-banner-english-0954.png`. A tap on it, then **Open**.
   **Pass:** the app opens on the dashboard, scrolled to Upcoming Bills with
   the rule's row in view. Shot: `d4-tap-lands-on-bill.png`. Its focus is
   not read: no indicator was drawn on the row, which the global
   `:focus-visible` outline of `src/styles.scss` reaches, drawn inside it by
   `.bill-row:focus-visible` in `upcoming-bills.component.scss`. Whether
   `row.focus()` landed without `:focus-visible` matching, or did not land,
   is open.
6. **Two scans through the library picker.** Import History's count read on
   Your Data first. `refund.png` through the camera dialog's **Choose from
   library** and **Photo Library**. **Pass:** read on the device, a review
   card *HARBOUR SUPPLIES*, +$14.03 USD, Income, its date flagged, on the
   category the device placed. A long press (1.5 s) on the category's dot
   reads its sentence. **Pass:** *Suggested by the scan on this device —
   check that it fits* (`import.categoryFromDevice`). A card left on the
   catch-all, *Other Income* here, whose dot reads *No category could be
   suggested — please pick one* (`import.categoryUnresolved`), is the
   device placing none: the step is then recorded as not reached, not
   passed. Shot: `d4-scan-refund-en.png`. Left by **Back**, nothing
   imported. Then the `jp` receipt, from the dashboard's **+** → **Scan
   Receipt**. **Pass:** read on the device, セブン-イレブン, -¥538 JPY, the
   合計 it prints, an expense, its date flagged, on the category the device
   placed, and its dot reading `import.categoryFromDevice` as before, the
   catch-all here being *Other*. Shot: `d4-scan-jp-en.png`. Not passed on
   2026-11-27 for the total: the tendered 現金 ¥1,000 was read
   ([the ledger's F41](ui-audit/ledger-2026-11.md#f41-the-on-device-read-of-the-japanese-fixture-takes-the-tendered-cash-for-its-total)).
   And the device's sentence was not reached on either card: both stood on
   the catch-all with the unplaced sentence
   ([The runs on record](#the-runs-on-record)).
   Then the language switched to ja, and to tc, with a scan in each.
   **Pass:** the device's sentence, `import.categoryFromDevice`, in that
   language. Not yet read on a device
   ([The runs on record](#the-runs-on-record)).
7. **Import History after.** **Pass:** the count as it was before the first
   scan; nothing imported; both review cards left without **Continue**.
8. **Put back.** The rule deleted through its own menu: **Pass:** the
   confirm dialog names it, the notice reads *Recurring transaction
   deleted*, and Recurring holds only the account's own rules. *Send
   reminders* switched off: **Pass:** read off. Shot:
   `d4-put-back-reminders-off.png`. The language back on its first value.
   The app terminated.

**What stays in the specs, and why.** `reminder.service.spec.ts` and
`reminder.service.smoke.spec.ts`, from *fix: a reminder pending for this
morning is booked again in the new language*, hold the re-booking in the
new language; `category-suggestion.component.spec.ts` holds the dot's
sentences in en, ja and tc. The journey adds the operating system's own
delivery, its tap, a real reader on the device and the notice in the app's
own web view.

**What it does not drive.** Whether a scan made a cloud request, which only
a network log shows; the row's focus after the tap, which no Web Inspector
reads; and, on 2026-11-27, step 4's words and step 6's device sentence, in
ja and tc too ([The runs on record](#the-runs-on-record)).

**Cleanup.** Step 8, and what the run leaves:
[What a run may touch](#what-a-run-may-touch)'s row for D4.

Six shots: the rule dialog's title, the banner, the tap's landing, the two
review cards, and *Send reminders* off.

### The runs on record

**2026-11-26, D1 to D3.** iPhone 17 simulator, iOS 26.2, Mobile Safari
against the emulators, the branch at `e7a980c4` until D2's second reading.

| Part | What was done | Result |
|---|---|---|
| D1 | Three photos picked, then a touch path from row 3's handle, held 350 ms, to above row 1 | Pass. `photo-1`, `photo-3`, `photo-2`, badges 1-2-3, the preview strip in the new order, the page and the list not scrolled; the sign-in card's logo above its title |
| D2, first reading | A tap on row 1's remove, nothing focused before | Not passed. The remove now in its place drew the focus indicator, its row the hover lift's border under the finger (the row has no focus style), until a tap on plain text cleared both (`d2-after-remove-tap.png`). Fixed by `d8edc799`, *fix: a tap on a remove that held no focus moves none*, and its case in `04cbebaf`, *test: an unfocused remove pressed moves no focus, and a focused one hands it on* |
| D3 | The window set to 2 minutes; `ovf-001` deleted at 22:23; the tab closed from the tab overview at about 22:23:40; the page opened again at about 22:24:02 | Pass, for the resume; no flush on hiding the page landed after a close from the tab overview, and whether one ran is not read without Web Inspector. The header 16 to 15, the notice's bottom at about 704pt above the tab bar's top at about 712pt (`d3-notice.png`). REST: 200 at 22:23:29; after the close, 200 at :42, :45, :48 and :51; after the reopening, 200 at 22:24:03 and 404 at 22:24:07. The list 15 rows, expenses $4,147.11; `b-food` 0 spent before and after. Three other tabs of the same origin and account stood open, and none finished the delete while the page's tab was open |
| D2, read again at 23:19, after `d8edc799` | The same steps | Pass for focus: no indicator on the remove now in its place (`d2-reread-after-fix.png`). Not passed, and not fixed: WebKit's hover stays under the finger, the remove red and its row with the hover border until the next tap elsewhere, and the empty zone's hover fill after a tap; the repository has no `@media (hover: hover)` rule, so it is filed (F38). The arrows' hand-off after a tap was not read |

Torn down after the second reading: Safari terminated on the simulator, the
4300 server and the emulators stopped, the sessions file and the logs
deleted, and the ports check printing nothing. Safari's site data for
localhost on the simulator was not cleared; it holds emulator tokens only.

**2026-11-26 and 2026-11-27, D4.** The same simulator and runtime, a signed
build of `e7a980c4`, `Info.plist` and `Package.resolved` reverted after it.
On launch the app was already signed in, from an earlier run's session, and
the owner chose to use that account. Its state before: English, text size
Extra large, theme System, *Send reminders* off, the weekly recap off, an
undo window of 10 seconds, and its own rules, none of them the run's.

| Part | What was done | Result |
|---|---|---|
| Reminder booked, evening | *Send reminders* on, the permission allowed; the rule *D4 device run test*, NT$1, Food & Drinks, monthly from 2026-11-28, a reminder one day before; a relaunch, its console read | Pass. One pending notification at `2026-11-27T01:00:00Z`, 09:00 local, *D4 device run test is due in 1 day*, `extra.route` `/dashboard?bill=<the rule's id>` |
| Rule dialog, evening | The keyboard up in the rule dialog | Not passed. The title drawn under the status bar and the Dynamic Island (`d4-dialog-title-under-island.png`); filed (F37) |
| Notice, evening | The added row deleted at phone width, text size Extra large; **Undo** inside the 10 s window; then deleted for good | Pass. The count one lower, the notice's bottom at about 768pt and the tab bar's top at about 777pt, no overlap; the row back on **Undo**; after the last delete the count and the month's expenses as before |
| Language, morning | Planned before 09:00: the language switched and the pending body read in it | **Not read on a device.** The morning half began at 09:53, after the 09:00 moment, so the language was never switched before it; `reminder.service.spec.ts` and its smoke hold the re-booking. A second morning, 2026-11-28, was set up for it and withdrawn the same day, below; #560 holds what the read needs |
| Banner and tap, morning | The notification read at 09:54; a tap, then **Open** | Pass. Delivered at 09:00 in English, *Home Account* over *D4 device run test is due in 1 day*, *54m ago* at 09:54 (`d4-banner-english-0954.png`); the app opened on the dashboard scrolled to Upcoming Bills with the rule's row in view (`d4-tap-lands-on-bill.png`), no indicator drawn on it, its focus not readable |
| Scans, morning | Import History read; `refund.png`; a start of the `jp` receipt from **+** → **Scan Receipt** while the wizard held `refund.png`'s result, its dialog closing with no card of its own (F40); the `jp` receipt started again, from the dashboard; the dot long-pressed on each card; Import History read again | **Not passed** for the `jp` total, -¥1,000 read where 合計 reads ¥538 (F41), and **the device's sentence not reached**: both cards stood on the catch-all, *Other Income* and *Other*. `refund.png`: *HARBOUR SUPPLIES* +$14.03 USD, Income, *Other Income*, date flagged (`d4-scan-refund-en.png`); the `jp` receipt: セブン-イレブン -¥1,000 JPY, Expense, *Other*, date flagged, the amount the tendered 現金 ¥1,000 where 合計 reads ¥538 (`d4-scan-jp-en.png`; F41). On both the dot read *No category could be suggested — please pick one* in English: on this simulator the device lane placed no category for either fixture, so `import.categoryFromDevice` was never shown, and ja and tc were not scanned, where two more scans would read the same unplaced sentence. Import History the same after as before; nothing imported |

Met on the way, in the morning, each filed: a page opened from a scrolled
page keeps the old scroll offset, `/import/file` blank until scrolled up
and the review step opening at its bottom (F39); with the wizard holding
the first scan's result, a second scan from **+** → **Scan Receipt** closed
its dialog and the wizard still showed the first scan's row, read once and
to be reproduced on the emulators (F40); and the drawer marked Dashboard
while the page was `/import/file` (F42).

Put back at 10:00 and read back: the rule deleted through its own menu, the
confirm dialog naming it and the notice reading *Recurring transaction
deleted*, the account's own rules alone left; *Send reminders* off
(`d4-put-back-reminders-off.png`); the language never left English. The
extra row went in the evening. The app was terminated at 10:01. What cannot
be put back: the analytics events of the two scans that reached a card, of
the start between them where it sent one, and of the extra row's add, usage
statistics being always on in the account's plan, and, on any
active budget on the extra row's category, the stamps its add and its final
delete left. No cloud request was observed, the scans carrying the *Native
Vision OCR* badge, which only a network log could confirm. Left on the
simulator: `refund.png` added to the photo library once more, and the
delivered notification, consumed by its tap.

**2026-11-27, D4's second morning, set up.** At 10:05 to 10:07, on the
owner's word, the language's read was set up again for the next morning:
*Send reminders* on, and the rule *D4 device run test* once more, NT$1,
Food & Drinks, monthly from 2026-11-29, a reminder one day before, the
notice reading *Recurring transaction created*. The console of a relaunch
read one pending notification at `2026-11-28T01:00:00Z`, 09:00 local,
*D4 device run test is due in 1 day*, in English, its `extra.route`
`/dashboard?bill=<the rule's id>`.

**2026-11-27, the second morning withdrawn.** At 11:23 to 11:24, on the
owner's word, the read was given up and step 8's put-back made the same
morning: the rule deleted through its own menu, the confirm dialog naming
it and the notice reading *Recurring transaction deleted*, Recurring read
back with only the account's own rules, and *Send reminders* switched off
and read off, which cancels the pending notification. The language never
left English, and the app was terminated. The re-booked reminder in another
language stays **not read on a device**: the re-booking runs only on the
reminder's own day, before 09:00, and the simulator keeps the Mac's clock,
so the read cannot be made at another hour. #560 asks for a device run
that sets its own clock, against the emulators.

## Evidence

Screenshots go to a scratch folder **outside the repo**, named as above, and
are attached to the pull request. **None are committed.** That is the same
rule the screenshot harness follows: only curated evidence lands under
`docs/ui-audit/`. A protocol run's shots are evidence for one review, not a
reference for the next branch, and committing them would add a folder of
screenshots to the repository for every branch that ever runs it.

## What belongs in a spec instead

If a step is checking logic — a figure, a rules verdict, a storage key, a
plural form, a week boundary — it is a unit or smoke spec. Those are cheaper,
repeatable, and they run in CI, where a journey never will.

The protocol keeps only what needs a real browser, a real session and real
data:

- the router crossing from list to dialog to form, with the real overlay stack
  on top of it;
- layout at phone width, where a Material dialog either fits or does not;
- the wire — a real prompt, a real key, a real answer parsed by the real
  client;
- a real preference write landing on the real user document, read back through
  the deployed rules.

On the emulators it keeps what needs several accounts at once: rows one
member shares and another reads as copies, the household's own budgets and
goals counted from them, and memberships removed, left, dissolved and erased,
with the real invite callable and the backstop triggers between them. It
keeps two tabs of one origin sharing one session as well, which no suite can
open, and what one tab's page says on its way out when another changes the
account (journey 80); a review card at a real phone's width, a viewport
query Karma's fixed 756px window cannot apply (journey 79); and colours as a
browser paints them in both themes, links that cross a real router and a
lock screen, and a real header at three widths, on an account nothing real
stands behind (journeys 81 to 86); the motion of the real providers,
which no spec boots, the one worker a real origin registers, and the ids the
app writes, read back past the rules (journeys 87 to 89); a salt only
the owner reads, stalled rules left alone across real loads, the reads a
real IndexedDB serves, a record's lines in three languages, and one tie rule
on every list a real page paints (journeys 90 to 92); a refusal read in
two languages through the notices a real page raises, a stored rule's day
in a real dialog, Back across a real history after a refused and a
finished import, a Refresh over an emptied catalog, and a provider's list
in a real select (journeys 93 to 96); and the page's own sign-out under a
bring-up held in a real page, a category no catalog holds named in the
reader's language on each screen and in each file a real page saves, a real
press of Sync Now during a held key save, and labels placed in a real
layout (journeys 97 to 100); and a Japanese account read in an English
browser, with the pickers' words, order and parse following a switch with no
reload and a dialog already open, a real keyboard's typed dates read in each
order, a dashboard tab fitting a real 375px bar in three languages, Material's
hidden words and a currency formatted in the account's language on the pages
that paint them, and an account with no name read as a word on every page
that names it, with the member document the household page rewrites
(journeys 101 to 103); and a provider's real prompt answered from the page
and carried by the real transport, reader and converter onto a real form
and review card, the categoriser's real request offering one side, a card
flipped twice and merged with the live region heard after each, a record's
tiles in three languages at a real phone's width, and a real drain over an
emptied catalogue, written past the rules (journeys 104 to 108); and a share
written where the worker writes it and drained by a real load onto a real
upload area, a row's buttons named for their file under a real pointer, an
alert rewritten by a live switch of language, a photo row's column at a real
phone's width in the font a browser draws, and the shipped parser's reading
carried onto a real review card (journeys 109 and 110); and an upload area
with one control under a real Tab, key and click, its ring inside a real
clip, photos dragged and moved by a real pointer past a CSV between them,
resting text painted in four palettes on a real card and beside a real
chart, names read in a real layout and one at a real phone's width, and a
Japanese reader's sentences joined on a real card and form (journeys 111 to
116); and the shipped parser's reading of a printed total and of a date
carried onto a real review card (journeys 117 and 118); and a real card's
sentence naming where its grade came from, and a sort, a filter date and an
open calendar following a late switch of language, with a tab link on a
budgets page already open (journeys 119 and 120); and names read against
the words a real page shows in three languages, a CSV that holds still
under a real drag with chips painted in four palettes, a focus indicator
after a real Tab, a real Undo window and a delete made real on leaving and
before a sign-out, a real Firestore shutdown under the dashboard, and each
page's headings as Alex and as an account with no data (journeys 121 to
124).

A journey that could be a spec should be deleted from here and written as one.

## When it runs

Twice per branch.

**Once as soon as the surfaces exist**, before the rest of the branch is built
on top of them. Defects found then are fixed in the commit that owns the
surface, which is much cheaper than a fix layered on afterwards.

**Once on the final tree**, for the evidence attached to the pull request. The
second run is also the one that must end with every restore confirmed and the
recap's `localStorage` keys cleared — that is the state the user's browser is
left in.

The emulator journeys, 68 to 77, follow the same rule on a branch that touches
a household surface, each run from freshly seeded emulators and ending with
the [teardown](#teardown). So does journey 79 on a branch that touches the
review card's type or category, the camera's converter, or the form's scanned
type, and journey 80 on one that touches the session: the auth listener and
its reload (`auth.service.ts`, `page-reload.ts`), where the web keeps the
session (`appAuthFactory` in `app.config.ts`), the route guards
(`auth.guard.ts`), or this protocol's session writes. Journeys 81 to 124 follow
it on a branch that touches what each one drives: 81 a theme token, a
stylesheet's colours or the chart palette; 82 a category colour's reader —
the category chip, the `categoryGlyph` and `readableOn` pipes, a category
select or the category dialog; 83 the period pickers' bounds, the period
totals, the wizard's share flags, the recap's or Upcoming Bills' net, or the
shell's landmarks; 84 the card menu or the layout writes; 85 the reminder
routes, the dashboard's `?bill` and `?recap`, or `lockGuard`; 86 the
palette and its shortcuts, the header's palette button and hint, or the
install card; 87 the app's motion (`app.config.ts`'s providers, or an
overlay's animation), a worker the build emits or the app registers, the
offline queue's capture or its drain on `online`, or the review step's
notices; 88 the category fold or a list it ranks, `formatTime` or
`formatNumber` or a page that shows them, the intake's ceiling or the
dropzone's refusal, or Import History's lines; 89 how a row's id is
chosen — `opaqueRowId`, the recurring claim, the queue's `rowSeed` and
`queueRowTxId` — or a copy's id and the rules that take it; 90 a posting's
salt — `recurringPostingId`, the salt a rule is created, claimed or restored
with, or the rules that check it — the claim's lookup for a stalled rule, or
the drain's reads of a queued entry; 91 Import History's error lines or
failure labels, what a failed import's record keeps, or how the receipt
classifier files a failure; 92 the order of a category list — the
Categories tab, the category changes and their chip, or a search's top
categories — or the category catalog a page or the search dialog loads; 93
a schedule's ranges — `validateFrequency`, the rules' `frequencyValid`, the
day or weekday the recurring dialog opens a stored rule on, the resume
refusal's copy, or the restore's recurring section; 94 the wizard's
confirm and what it does with a refusal — `IMPORT_NOT_STARTED`, the notice
it raises, the rows it drops, the navigations that leave it — or the
import's history record calls; 95 the category catalog a search or a
Refresh reads (`categoryCatalog`, `replayAggregate`), the history page's
Refresh, or the name a category id the catalog lacks reads under
(`core/utils/category-display.utils.ts`, and its readers: the answer card,
the search dialog's chips and the insight chips); 96 the model catalog
(`ai-models.ts`), the AI page's model selects or its auto-sync switch, or
the AI preferences a device stores (`homeaccount_ai_preferences`); 97 a
provider's bring-up or its reset — `initializeProviders` or
`resetProviders`, a provider's `reinitialize` or `loadSdk`, the strategy's
sign-out branch or `bringUpFor` — or `ProviderKeyService`'s writes; 98 the
name a category the catalog lacks reads under on a screen or in an export
(`categoryDisplayName`, `categoryNameOrUnknown`,
`ExportService.getCategoryName`), or the category catalog a page loads, the
data page's among them; 99 the AI page's key save (`saveKey`,
`applyProviderKey`), the drain's readiness wait (`cloudProvidersReady`) or
Sync Now; 100 the transaction filters' selects or their stylesheet, or
the notch rule in `styles.scss`; 101 the date adapter, its intl or its
parse (`app-date-adapter.ts`, `app-datepicker-intl.ts`,
`datepicker.config.ts`, `DateFormatService.parseDate`), a date field's
unreadable-text error in any form, or the bottom bar's labels (`nav-items.ts`
and its `shortLabelKey`); 102 the stepper's words (`app-material-intl.ts`),
a sortable header's description, or how a report writes an amount
(`LocaleCurrencyPipe`, `CurrencyService.formatCurrency`); 103 how an
account or a member with no name reads (`person-name.utils.ts`, the
sign-in's stored name, the header's `accountName`, the member chip) or the
dashboard's greeting; 104 the form's scan — `scanReceipt`, its type toggle
or flag, or the category a type change clears and brings back — or how a
single photo is read in the cloud (`receiptParse`, `convertParsedReceipt`);
105 Gemini's itemizer (`receiptItems`, `extractWithPositionMetadata`), the
receipt pipeline it feeds (`processMultipleWithCloud`,
`consolidateReceiptItems`, `categorizeMultiImageTransactions`, the
categoriser's catalogue in `buildCategoryPromptCatalog`), the camera's
converter, or the importer's photo refusals and counts; 106 the review
card's flip or merge (`toggleType`, `categoryOnSide`, `mergeInto`,
`mergeImportRows`), its catalogue's arrival (`holdRowsToTheirSides`), the
reader's marks (`countTypeAnswers`), or the duplicate check; 107 what a
completed import's record counts, Import History's tiles, the rules'
import record validation, or `receipt_confirm`; 108 how the drain files a
reading or the catalogue it resolves against (`categoriesOrDefaults`); 109
a shared file's way onto the upload area — the stash
(`share-stash.store.ts`, `public/share-target-sw.js`), the share gate or its
navigation (`shareRefusal`, `consumeAll`, `navigateIfPending`), the wizard's
drain (`consumeSharedFiles`), or the dropzone's `adopt`, its rows'
previews and button names, its alert or its phone-width row; 110 how
the device reads a receipt's text (`receipt-text-parser.ts`,
`NativeReceiptService`'s grades) or what a device row's flag says
(`verificationTooltip`); 111 the upload area's controls, the host's click
(`onZoneClick`) or the ring it draws (`frame-ring` in
`src/theme/_a11y.scss`); 112 a photo's number, move or drop in a pick that
mixes kinds (`places`, `photoNumber`, `swapWithPhoto`, or `onFileDrop` and
the photo indices it takes) or the rows' button names; 113 the goal card's
or the Goals tab's resting colours, or the card's Edit and Delete; 114 the forecast's notes and caption or their
colours; 115 a control named by its label or by its item on a surface it
reads, or `visually-hidden` in `src/theme/_a11y.scss`; 116 how two
sentences join (`joinSentences`, `common.sentenceSeparator`) or a caller's
translator; 117 how the device's parser picks its total
(`tenderedDemotion`, `discountDemotion`, `countsThatMayBeTotal`,
`settleSharedSigns` in `receipt-text-parser.ts`), how the device lane grades
it (`agreedAmountGrade`, `disputedAmountGrade`), or the amount flag's place
on the review card; 118 how the parser reads a date (`readDate`,
`yearLastRuns`, `takesInMoney`), a total with no currency mark
(`unmarkedTotal`), an aside (`isAside`, `signPatterns`) or a direction
beside one, how the device lane disputes a model on a receipt that prints a
code and no sign (`printsACodeAndNoSign`), or the review list's fold; 119 a
review sentence's grade source (`CategorySuggestionComponent.confidenceTooltip`,
a row's `categorySource`, `applyCategorizations`); 120 the description sort's
collation (`LocaleFormatService.compare`), a filter date's refusal
(`.date-error`, `matDatepickerParse`), an open calendar's close label
(`relabel-open-calendar.directive.ts`, `AppDatepickerIntl`) or a budgets tab
link (`BudgetsComponent.followTabLink`); 121 a
name that holds its item or what it acts on — a goal's, an import record's,
an insight card's or a dashboard link's, the review card's row actions
(`splitLabel`, `mergeLabel`, `removeLabel`), a receipt thumbnail's alt
(`receiptImages.imageNumberOf`), the form's dismissals, the AI page's key
fields, links, test buttons and memory clears, the filter boxes' names and
the save box's caption, a date field's calendar button
(`datepicker.openCalendarFor`), the period chip's clear or a single-choice
group's name — or a rule of `icon-labels:check`; 122 the upload area's rows
and drag — its two row templates, `onFileDrop`, the slot and the lifted row
(`cdk-drag-placeholder`, `cdk-drag-preview`), its cursors and its targets —
or the receipt-or-statement chips (`chooseImageKind`); 123 a button's focus
indicator (`.mat-mdc-button-base` in `styles.scss`), where focus lands after
a row leaves the list, the deferred delete and its notice
(`PendingDeleteService`, `NotificationService.withAction`) or what flushes
it, the receipt sweep (`receiptImageSlots`), or the error paths of the
dashboard's live reads; and 124 a page's heading levels or an empty state's
`headingLevel`, `focusWhenRendered` or a caller of it, Tailwind's `content`
or `safelist`, or the sign-in page's title.

The [device journeys](#device-journeys) follow it too, on a branch that
touches what each drives: D1 the upload list's drag; D2 the upload list's
remove and where it hands focus; D3 the kept delete (`PendingDeleteService`,
`pending-delete-resume.ts`) or the notice's lift above the tab bar; and D4
reminders and a notification's tap (`reminder.service.ts`, the reminder's
words `reminders.billDueIn` in any catalog, the dashboard's `?bill`), the
notice in the app's own web view, or the device lane's review sentences
(`import.categoryFromDevice`, `import.categoryUnresolved`). D1 to D3 run
from the emulators the emulator journeys use. D4 runs only on the owner's
go-ahead, since the native build signs in to production, and spans two days,
or more where a missed reading is set up again for the next morning: its
rule is made the day before the 09:00 reminder it reads.

**Journey 78 runs once**, on production, after the merge — when the deploys
it checks have finished — because what it proves is the deployed rules,
indexes and callable, which exist only then.
