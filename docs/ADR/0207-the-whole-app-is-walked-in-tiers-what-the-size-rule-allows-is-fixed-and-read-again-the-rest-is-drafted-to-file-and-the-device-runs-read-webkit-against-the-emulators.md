# 207. The whole app is walked in tiers, what the size rule allows is fixed and read again, the rest is drafted to file, and the device runs read WebKit against the emulators

**Status:** Accepted, implemented · **Date:** 2026-11-27

Reference documentation lives in
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md),
[../ui-audit/tools/README.md](../ui-audit/tools/README.md) and
[../e2e.md](../e2e.md).

No issue asks for this. The branch that took #557 and #554 was also to make
its browser run an audit of the whole app, for defects no issue holds, and to
fix in the branch only what is small, drafting the rest as issues. This record
decides how the app was walked, what a finding had to be to be fixed here,
how the browser and device runs were set up, and what a reading made through
a stand-in is worth. It records what they found: 109 rows in the audit's
ledger, of which 66 are fixed, 42 drafted to file and one not confirmed, in
43 issue drafts to be filed after the merge; four journeys on the iPhone
simulator, which moved code once and met six defects now drafted; a second
browser run of the final tree, which fixed three defects and the audit's
focus probes, and drafted fourteen more, 57 drafts in all; and a question
about which iOS runs the app at all, which is the owner's (#559).

Three rows were fixed by the work #557 was already doing on the same rules:
the focus look of Material's controls and the pickers that hand focus back
([ADR 0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)),
and the sign-in card
([ADR 0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).
The defects the browser journeys met inside the areas of ADRs
[0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)
to
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)
are recorded there. This record
carries the rest of the audit, the venue the journeys ran in, the device runs
as a set, the iOS floor (#559) and the device reading #560 asks for.

## Context

**What was asked.** Two things were added to the wave beside #557 and #554:
code carrying no comments but JSDoc (ADR 0198), and a browser run that audits
the whole app rather than the screens the issues touch. A finding above a size
limit was to be filed, not fixed in the wave.

**What the survey found first.** Before any code, a read-only survey of the
tree listed 27 candidates the code suggested, A01 to A27 in the ledger:
Settings cards that Enter cannot follow, five pages that say "add your
first…" when a read fails, hints that only hover shows, a lock screen that
re-announces its countdown every second, *1 Transactions* in Export, charts
with no text alternative, pages that pad inside the shell's padding, dialogs
that run edge to edge on a phone, a pressed state shown by colour alone and 26
`px` font sizes. It sized six themes as too large for the wave: one shared
state for a failed read, a text alternative for the Forecast and Analysis
charts, the pages that pad twice, the seven dialogs that run edge to edge, a
cue for pressed and selected that is not colour, and a rule against `px` font
sizes. A candidate was a reading to make, not a finding.

**What the venue could show.** The emulators serve the app at :4300 from the
branch's checkout, with the bundle naming the `demo-home-account` project
alone; :4200 serves production data and is not used. The browser pane the
journeys run in is Chromium. It emulates widths, but pointer input stalls
under an emulated width, a hidden pane paints nothing and runs no observer,
its own Escape reaches no overlay, and `:focus-visible` reads true only after
a real key.
Text size, high contrast and reduced motion can be set through
`AccessibilityService`'s setters, which write nothing. The screenshot
harness's seed holds fixed months of mid-2026, and no seed wrote per-user
goals, saved answers, imports, feedback, security events or a near-limit
quota.

**What a device could show.** This Mac runs one iOS simulator runtime that
can boot, 26.2. Mobile Safari on it reaches the emulators at
`http://localhost:4300`, with the same WebKit as the app's web view. The
native build, `npm run build:ios`, builds against production and signs in
there: no build of the app points at the emulators.

**Which iOS runs the app.** The Xcode project sets
`IPHONEOS_DEPLOYMENT_TARGET = 15.6` on eight build configurations and 15.0 on
two. The bundle in the iOS shell's `public/` folder holds four class static
blocks, which WebKit parses from iOS 16.4. The project has no
`.browserslistrc` and no `browserslist` field, so the build's default targets
start at iOS Safari 17.0. Four recorded gaps waited on a read in an iOS 15
WebView: the one-line photo row of ADRs 0186 and 0193, which #538 lists; the
phone's totals line of ADR 0196; the Undo notice's lift above the tabs of ADR
0197; and the media-query copies `docs/ui-overflow.md` keeps beside container
queries.

**Earlier audits.** ADR 0196 recorded a UX audit of the screens it touched in
its own *What the browser runs found*. ADR 0098 made the browser journeys a
driven protocol rather than a suite. An audit of every route in every state
is a table of readings too long for a record's section, and its rows need a
column for where each went.

## Decision

**The app is walked in five tiers, not in every combination, and every
finding is a reading by a probe or a real key press. A confirmed finding is
fixed in the branch only when its fix is small, goes red in a spec first and
is read again in the pane; everything else is drafted as an issue, to be
filed after the merge on the owner's word. The device runs read WebKit
against the emulators, and only the reminder's run is native, on production,
over two days. Nothing runs on iOS 15 until its floor is decided. A reading
made through a stand-in is marked diagnostic-grade wherever it is
recorded.**

### The walk is tiered, and every finding is a reading

The ledger's *The matrix* holds the tiers; in short:

| Tier | What | Widths | Palette | Language | Text size | Motion |
|---|---|---|---|---|---|---|
| T1 | Every route, two outside the shell and twelve inside, in every state; every tab, dialog (22), menu (14), select, datepicker and tooltip | 320, 375, 1024 | light at 320 and 1024, dark at 375 | en | 1 | as set |
| T2 | Every route | 320 | light | ja, tc | 1.3 | as set |
| T3 | Every route | 375 | both high-contrast palettes | en | 1 | as set |
| T4 | The shell, the grids and the dialogs | 600, 768, 1440 | light | en | 1 | as set |
| T5 | Charts, tabs and dialogs; forms | T1's | light | en | 1; 1.15 on forms | reduced on charts, tabs and dialogs |

The states are populated, loading, empty (an account left as a new one is),
error (held in the page), offline (a dispatched event) and hostile data (the
overflow harness's four rows). On every screen the walk asks what is
pressable and what it will do, whether each action answers by feedback, focus
or an announcement, where focus lands after a close and after a delete, and
whether like controls look alike, beside what the probes read.

- **The probes.** `docs/ui-audit/tools/probes/p1-overflow.js` to
  `p9-contrast.js`, one evaluation each, return rows: sideways overflow,
  clipped text, targets under 40px, touch spans that overlap, names (empty, or
  shared by siblings), the heading outline, focus by real Tab presses and its
  indicator against what it is painted on, and contrast by axe's rule per
  surface and by the painted helper of `docs/e2e.md`. The focus walk is a
  loop of one real Tab, then one read.
- **The seed.** `docs/ui-audit/tools/seed-audit.mjs` runs after
  `seed-household.mjs`, with dates relative to the day it runs, and writes
  what no seed did: goals, a custom category, last year's rows, saved answers
  and searches with one pinned, imports with one failed, feedback, security
  events, a near-limit quota, a paused rule, an exceeded budget, the four
  hostile rows, two household invites in the callable's shape, and a fourth
  account with nothing in it.
- **The dashboard first.** Its first open posts every overdue occurrence of
  the rules and writes up to twelve closed-month snapshots, so it is opened
  once, and that recorded, before any reading.
- **What the page makes.** The lock screen's PIN is set through Settings' own
  form, receipts reach the hidden file inputs by `DataTransfer`, and AI
  states come from the in-page provider arm only on the two routes it allows.
- **The ledger.** `docs/ui-audit/ledger-2026-11.md` holds one row per
  reading: its route and state, width, palette, language, text size, motion,
  probe, reading, verdict, class, size, outcome and second reading. A state
  held in the page says so in its route.

### A fix is small, red first and read again; the rest is drafted

A confirmed row is fixed in the branch when all of these hold: the fix is
one component's files and its spec; it adds at most three keys to each
catalog; it changes about sixty non-spec lines or fewer; it needs no decision
of the owner's, no shared constant, no new pattern and no gate rule; a spec
fails first, through the stylesheet's rules where only a viewport query shows
the defect, since Karma's 756px window never applies one; and the fix is read
again in the pane at the reading's own width, palette, language, text size
and motion. A row whose fix fails any of them is drafted with its readings,
one issue a theme, in the tracker's house style with suggested labels. No
gate is added from the audit in this wave. Rows #557 already holds are not
counted again.

### What the audit fixed

Each row's fix went red in a spec first. The table names one case of each;
its `test:` commit holds the rest. A73's case is in its fix, and A40 and A58
each took a second fix.

| Row | What changed | `fix:` / `test:` | A case that holds it |
|---|---|---|---|
| A01 | Settings' AI and Your Data cards are links that Enter follows | `c0c9bc33` / `d439b9ae` | `settings.component.spec.ts`: *leaves no card a focus stop with no role, as a div with routerLink was* |
| A02 | Monthly's table, where a phone scrolls it sideways, is a region the keys reach by name | `30b249f8` / `573b9e9d` | `monthly-comparison.component.spec.ts`: *lets the keys reach the table a phone scrolls sideways, as a region named by its card's title* |
| A03 | A budget's start date says when its period begins under the field, not in a tooltip | `5946b202` / `d108ee9f` | `budget-form.component.spec.ts`: *says when the period begins under the field and describes its input by those words, with nothing left to hover for* |
| A03 | The Tags filter says what it keeps under its field | `83d3de2c` / `ca65801e` | `transaction-filters.component.spec.ts`: *shows them under the field and describes its input by them, with nothing left to hover for* |
| A04 | A category moves up or down from its row's menu | `03b81d77` / `f2578ef5` | `category-manager.component.spec.ts`: *saves the order a drop of the second row one place up would save, by Move up* |
| A06 | A deleted budget hands focus to the next budget's menu, not to the page | `c00024d6` / `d5edb324` | `budgets.component.spec.ts`: *hands focus to the menu button of the card now in its place* |
| A06 | A deleted recurring rule hands focus to the next rule's menu | `ebfbb2e0` / `870a668a` | `recurring-transactions.component.spec.ts`: *hands focus to the menu button of the card now in its place* |
| A06 | A deleted category hands focus to the next category's menu | `ead7ad14` / `5462d277` | `category-manager.component.spec.ts`: *hands focus to the menu button of the row now in its place* |
| A06 | A deleted feedback entry hands focus to the next entry's delete | `577e6318` / `2099c7c4` | `about.component.spec.ts`: *hands focus to the delete of the entry now in its place* |
| A06 | A deleted saved answer hands focus to the next answer's delete | `f3b99d5e` / `50b59c49` | `search-answer-history.component.spec.ts`: *hands focus to the delete of the row now in its place* |
| A06 | A deleted import record hands focus to the next record's Delete | `f262e39d` / `f4d8cea6` | `import-history.component.spec.ts`: *hands focus to the Delete of the card now in its place* |
| A07 | A saved answer's row says whether its answer is open | `2b680803` / `42bc4a61` | `search-answer-history.component.spec.ts`: *says whether an answer's row is open and names what it opens, shut, open and shut again; a filter record's row, which leaves the page, says neither* |
| A08 | A failed sign-in is said at once, as the lock screen's error is | `f76f9430` / `8990f59c` | `login.component.spec.ts`: *says a network failure in an alert, its glyph left out of the words* |
| A09 | The lock screen says the wait after a wrong PIN once, not each second | `f5e6192e` / `b55ee9fa` | `app-lock.component.spec.ts`: *says the wait once, as a wrong PIN starts it, and not each second its line counts down* |
| A10 | Forecast's notes grow with the text size, as the summary beside them does | `6f55a547` / `c48c6edf` | `forecast.component.spec.ts`: *sets its note, its bucket note and its rate caption in the type scale, so each grows with the text size as the summary does* |
| A11 | Export counts its rows in words that agree with the number | `80ae2900` / `291f4c67` | `export-dialog.component.spec.ts`: *ExportDialogComponent, its count line in the words of each catalog* |
| A16 | The sidebar toggle says whether the sidebar is open | `c1f9a3fe` / `62f53719` | `header.component.spec.ts`: *says whether the sidebar it toggles is open, not only by its glyph* |
| A18 | The PIN form says how many digits a PIN takes and when the two differ | `59adfcae` / `93a5bc57` | `security-settings.component.spec.ts`: *says the two PINs differ under Confirm PIN once it holds as many digits as the new one* |
| A19 | A sign-in in Security activity shows its date beside the day it names | `2a0130d1` / `b69bf405` | `security-activity.component.spec.ts`: *shows each sign-in's date in its words, which a title on a span kept from touch and keys* |
| A20 | Saved answers show a spinner while they load, not the empty state | `88714118` / `e396c93b` | `search-answer-history.component.spec.ts`: *shows a spinner, not the empty state, then the rows the read brings* |
| A21 | Each recurring card is headed by its rule's name, as a budget's and a goal's card are | `a25b03dc` / `8ae3e23b` | `recurring-transactions.component.spec.ts`: *heads each card by its rule's name, one level under the page's own heading, as a budget's and a goal's card are* |
| A22 | A recurring card's More actions button is as large as a budget card's | `87642914` / `b03c1e00` | `recurring-transactions.component.spec.ts`: *each card's menu button, as large as a budget card's w-10 one on the tab beside it, growing with the text* |
| A23 | Each camera photo's up, down and remove are 40px, their touch spans clear of each other | `42cc4c81` / `6b1b528f` | `camera-capture.component.spec.ts`: *each photo's up, down and remove, which Material wraps in a 48px touch span each, at the widths the dialog gives a photo (real template)* |
| A24 | A queued receipt's remove is a whole 40px button, and its add tile's words grow with the text | `e782f088` / `791d96bb` | `transaction-form.component.spec.ts`: *sets the add tile's words in the text size, 1.3 times as large at 1.3 as at 1, as the form's other words grow* |
| A25 | Insights' compare pickers stack, the arrow pointing down, when their row is narrow | `fb92bec9` / `ff3b06a8` | `snapshot-compare.component.spec.ts`: *its two pickers at a row width* |
| A28 | Every Material control shows the same focus indicator, inside it (#557's focus look) | `269977a1` / `05081ac2` | `focus-indicator.spec.ts`: *an expansion panel header, open or closed: shown, in its own text colour, 3:1 on its surface* |
| A29 | A date range counts as one filter on the filters toggle | `92d88b9b` / `136dbd39` | `transaction-filters.component.spec.ts`: *counts the range a quick filter sets as one filter, its start and its end together* |
| A30 | A desktop row's tag chips wrap to the next line whole | `b9fa5531` / `6894f2c8` | `transaction-list.component.spec.ts`: *wraps a tag chip with no room left onto the next line whole, each chip's word on one line, in a 704 px table* |
| A31 | The camera dialog's hints read in the muted text colour, not an edge colour | `27f1229d` / `76129a7d` | `camera-capture.component.spec.ts`: *paints each in --text-muted at 4.5:1 or better on the dialog's surface, in every palette* |
| A32 | The period selector's month and year pickers open under its calendar button | `c78dd79b` / `f7b9d6c3` | `period-selector.component.spec.ts`: *where each picker opens, against the calendar button its menu hangs from (real template)* |
| A34 | Monthly's four averages and months keep their figures whole beside the sidebar | `228233af` / `89a21a99` | `monthly-comparison.overflow.spec.ts`: *sets the four cards side by side by the tab's own width, which a 1024px window leaves too narrow for them* |
| A35 | Focus follows the PIN form as it opens and shuts | `2e54128b` / `6879fbd6` | `security-settings.component.spec.ts`: *lands in New PIN when Change PIN opens the form* |
| A36 | The empty category list names the type it is empty of | `eb4471cc` / `00c90536` | `category-manager.component.spec.ts`: *the empty state's title, whose {{type}} was left unfilled* |
| A37 | The welcome hands focus to Done or Next as its step button gives way | `e556d9c9` / `3f2e0eb8` | `onboarding-dialog.component.spec.ts`: *keeps focus on Next to the middle step, then hands it to Done as Next gives way to it on the last* |
| A40 | Each receipt image control names its row's day, and, with A41's fix, its amount | `748889eb`, `1636df67` / `202ff0dd` | `receipt-image-manager.component.spec.ts`: *numbers each thumbnail and names its transaction, day and amount for a screen reader* |
| A41 | A receipt row's amount reads in its currency | `1636df67` / `419be61d` | `receipt-image-manager.component.spec.ts`: *writes each row's amount in its currency through the app's formatter, as the other screens print it, not a code and a bare number* |
| A43 | Focus stays on a saved answer's Refresh while it refreshes | `b078e6e1` / `f7ee05a0` | `search-answer-history.component.spec.ts`: *keeps focus on Refresh pressed by Enter while the answer refreshes and once it is updated, the button held and saying so* |
| A46 | An import record's empty side reads as a bare zero | `65478e20` / `89bb8fd4` | `import-history.component.spec.ts`: *writes a side with nothing on it as a bare zero, on a failed attempt where nothing landed* |
| A47 | A row's category strip that scrolls sideways is a Tab stop the arrow keys scroll | `cd47238b` / `bd64f5fe` | `transaction-row.component.spec.ts`: *takes the strip into the Tab order once its row narrows past its chips, and out again once it widens* |
| A48 | A press anywhere on the search pill focuses the search box | `533bf517` / `a41d670c` | `transaction-filters.component.spec.ts`: *focuses the search box from the pill's padding and from its glyph, the press's own move to the page held back* |
| A49 | Focus follows a camera photo that moves, and goes on to the next photo's remove | `b726d65f` / `8f5228db` | `camera-capture.component.spec.ts`: *hands focus to the moved photo's Move down when Enter moves the second of two up to the first place* |
| A51 | The Text size options are as tall a target as the Theme options | `49c9cc88` / `8d320245` | `accessibility-settings.overflow.spec.ts`: *each option's press target, under the narrow container's rule* |
| A53 | The budget alert's message keeps the room beside its icon on a phone, its actions below | `98d2b355` / `6d0b7a25` | `budget-alert-banner.component.spec.ts`: *the message and the actions at a row's width, in the words a reader sees (real template)* |
| A57 | A category's name in Reports wraps beside its share instead of running under it | `803ffef3` / `3c899540` | `category-breakdown.component.spec.ts`: *a row's header at a phone's width (real template)* |
| A58 | A category's name in the donut's list keeps its words, its amount below when the row is narrow | `a2d36382`, `5d1cc9cb` / `bd86e016` | `spending-chart.component.spec.ts`: *keeps every name in whole words beside a six-figure amount in ${where}, a ${width}px row, the amount inside it* |
| A60 | A category's name keeps its row's room when the Default badge cannot fit beside it | `884cdad4` / `8671b6e2` | `category-manager.component.spec.ts`: *gives the name the whole width beside the handle, the tile and the menu, with the badge under it* |
| A61 | A picker opened from a menu hands focus back to the menu's button (#557's pickers) | `d142045b` / `417e9111` | `transaction-filters.component.spec.ts`: *hands focus back to Custom once a picker its menu opened closes (real template)* |
| A62 | Closing the budget alert hands focus to what follows it | `ad8db244` / `9a0c5bf7` | `budget-alert-banner.component.spec.ts`: *lands on the first control after the banner, the one a Tab from the close would have reached* |
| A64 | A signed amount writes its sign against its figure, as the rows do | `f940a37b` / `a0143c30` | `amount-display.component.spec.ts`: *a signed amount, written as the rows, the totals and Monthly write theirs* |
| A65 | An import record's time keeps its AM or PM beside it in a narrow header | `1e61711d` / `e8b40c2f` | `import-history.component.spec.ts`: *keeps the time of day and its AM or PM on one line at every card width from a 320px phone to a 430px one, in en* |
| A72 | An empty Categories tab says which side is empty, in the reader's words | `37c84847` / `499a92cf` | `category-breakdown.component.spec.ts`: *the empty state's sentence, in each catalog's words (real template)* |
| A73 | The sign-in card's logo stands above its title (#557's sign-in card; its case in the same commit) | `6b3cc2d6` | `login.component.spec.ts`: *draws the logo above its title* |
| A74 | A sign-in the pop-up blocker stops says so, and to allow pop-ups | `3ee6e819` / `01922304` | `login.component.spec.ts`: *says the pop-up blocker stopped the sign-in, and to allow pop-ups, in ${locale}* |
| A75 | Focus returns to the PIN field when the lock screen's wait ends | `692cf6a9` / `35d37db4` | `app-lock.component.spec.ts`: *hands focus back to the PIN field as the wait ends, the wait having taken it from the disabled field* |
| A77 | The lock screen opens with focus in its PIN field | `ef77f0d3` / `fd25b6fe` | `app-lock.component.spec.ts`: *has focus, so the digits typed on arrival go into it* |
| A79 | A failed first load is said at once, and focus lands on the list after its Retry | `87df5e64` / `41b6672c` | `transaction-list.component.spec.ts`: *hands focus to the empty state's button when the load its Retry started lands with no row* |
| A82 | An open category's two amounts each take a whole row when its panel is narrow | `b53d1bb7` / `480ccce1` | `category-breakdown.component.spec.ts`: *an open row's four figures at a phone's width (real template)* |
| A83 | The three-month range's phone label reads as three months in tc | `abcf8f19` / `5f484912` | `period-selector.component.spec.ts`: *the quick ranges' phone labels, which name ranges and no month (real template)* |
| A84 | ja names the About page アプリについて, not について alone | `36dc23d0` / `9c3b24e2` | `about.component.spec.ts`: *the page's name, which the sidebar, the command palette and the data hub repeat (real template)* |
| A86 | An import record's count tile is labelled in words that read above a number | `3592d153` / `03ac0691` | `import-history.component.spec.ts`: *ImportHistoryComponent, the count tile's label over its figure in each catalog's words (real template)* |
| A87 | The remembered categories and tags cards count and forget in the same words | `b0dc5bbc` / `f12074b5` | `ai-settings-page.component.spec.ts`: *the remembered categories and remembered tags cards, side by side (real template)* |
| A94 | The chosen quick filter says it is pressed, not only by its fill | `cfdffd3f` / `1c6e03d8` | `transaction-filters.component.spec.ts`: *says which quick filter is chosen by its pressed state, not by its fill alone: Month on a plain visit, the one pressed after it, none for a day picked* |
| A100 | Upcoming Bills in the dashboard's card list shows a calendar glyph, not cut-off letters | `427fbaec` / `8fbe2622` | `dashboard-layout.utils.spec.ts`: *draws Upcoming Bills with the icon name event* |
| A101 | The row a save lands on stays marked while motion is reduced | `9e44b78a` / `22010003` | `transaction-list.component.spec.ts`: *TransactionListComponent the row a save lands on, marked still where motion is reduced* |
| A102 | A language chosen in Settings shows once, without flipping back first | `d4cf2ade` / `a925cbc5` | `auth.service.spec.ts`: *leaves the chosen language on screen until the profile is written* |
| A103 | The Default badge wraps its word inside the name's column at the largest text size | `038f3da5` / `20fb0b4c` | `category-manager.component.spec.ts`: *the Default badge in the words of each catalog, as the text size grows* |
| A104 | A Theme option takes a press anywhere in its segment when a neighbour's words wrap | `c6a8e584` / `fce0e121` | `profile-settings.overflow.spec.ts`: *each option's press target beside a label that wraps, as the Text size group's below it* |
| A105 | A recurring payment's label takes the row beside its chip on a phone, its amount and controls below | `d271b125` / `d168d093` | `recurring-list.component.spec.ts`: *a row's label, amount and controls at a row's width, in the words and figures a reader sees* |
| A106 | The Pattern history header sets its count under its title on a narrow panel | `994c1af7` / `23f4c3d4` | `insights-tab.component.spec.ts`: *the history panel's header at a panel's width, in each catalog's words* |
| A107 | An open category's share and count each take a row of their own on a phone's panel | `48f6fe5f` / `cc5db17f` | `category-breakdown.component.spec.ts`: *sets the share and the count one under the other, each the grid's width, in a 287px tab (a 375px window) in en at text size 1, where two would fit* |
| A108 | A filter beside the Tags field's words keeps its own 40px outline | `d679f3ad` / `8c8178a5` | `transaction-filters.component.spec.ts`: *the fields that share a row with the Tags field's words, each outline its own height (real template)* |
| A109 | A closed category's row grows to hold a name that wraps, above its share bar | `ac87fd77` / `569b78af` | `category-breakdown.component.spec.ts`: *a row's header and its name, closed in a 232 or 326px tab in each catalog's words and under the rules from 768px, open at Material's 64px (real template, with the real chip)* |

*A102 is followed by
[0227](0227-the-last-language-asked-for-is-the-one-shown.md): with the
sync's read untracked, a first load could end in the browser's language, and
the last language asked for is now the one shown.*

*A02 is amended by
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md): the
container is a tab stop and a named region only while the table runs past
it, by a directive that measures it, so a table that fits is no stop. And
Home and End on the region scroll it to its ends, where Run 2 of the
journeys read End scrolling the page behind it.*

D129-1, which journey 129 met, was fixed beside these rows by `bf4ae10c` and
`7015ba0c`: on a portrait phone the bottom nav takes a tap while a notice
stands above it.
[ADR 0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)
records it.

### What is drafted to file

The ledger's *To file* holds one draft a theme, F1 to F57, each with its
summary, current state, proposed fix, acceptance criteria, the rows it rests
on and suggested labels: one `priority: high`, 20 `priority: medium` and 36
`priority: low`. Nothing is filed before the merge, and then only on the
owner's word.

- **What a page says when a read fails, is empty or is offline.** F1, *A read
  that fails reads as an empty account, or as zero*; F14, *The empty, loading
  and first-visit states speak in several voices*; F15, *A new account's empty
  transaction list tells it to adjust its filters*; F25, *Offline, most pages
  say nothing, and a save waits without a word*; F26, *Export and the data hub
  offer actions over nothing*; F31, *After Firestore shuts down, a new load on
  Spending Patterns spins for good*; F35, *A refreshed saved answer stores its
  sum with the addition's remainder*.
- **What is shown by colour alone, or not shown at all.** F2, *The Forecast
  and Analysis charts say nothing to a screen reader, and two charts tell
  their series apart by colour alone*; F6, *Pressed, selected and saved show
  by colour alone*; F8, *Destructive buttons paint the primary colour*; F9,
  *High contrast leaves Material's own lines and surfaces as they were, and
  the dashboard's cards come in two looks*.
- **Widths, gutters and text size.** F3, *Pages pad inside the shell's
  padding and cap their own width, so their content is narrower and lands
  differently on each route*; F4, *Seven dialogs run edge to edge on a phone,
  beside dialogs with 8 and 16px gutters*; F7, *Glyph sizes set in px stay put
  when the text grows*; F12, *A notice on a phone can hold Undo off the screen,
  and in a narrow window that is not portrait it still covers the bottom bar*;
  F17, *Japanese headings and labels break between any two characters at text
  size 1.3*; F20, *On a 320px phone the bottom bar and the toggle groups
  outgrow their rows*; F27, *Field prompts are cut on a phone, and Smart
  Search's box is named only by its placeholder*; F34, *At text size 1.3,
  Material's fixed expansion headers cut an open category's name, and a
  detected recurring row takes a third line*.
- **Focus, names and announcements.** F10, *Every page is titled HomeAccount,
  and a route change says nothing*; F11, *A save or a delete on several pages
  says nothing*; F13, *Focus falls to the page after a first add, Clear
  history, a preview delete or the recap's dismiss, and a Budgets tab link
  leaves it on the old tab*; F23, *The import's photo arrows are 28px
  targets*; F28, *Two pairs of insight headings read alike*; F29, *Two
  receipts of one shop, one day and one amount still share their controls'
  names*; F32, *The filters' Custom pickers hang from a hidden input*; F33, *A
  repeated sign-in failure in the same words may not be heard again*; F36,
  *The period selector's calendar button names no chosen period*; F43, *A tap
  on a photo's arrow still hands focus on, to the moved photo's arrow*.
- **One thing said or done two ways.** F5, *One kind of action looks
  different from dialog to dialog*; F16, *Lists and dates are formatted
  outside the locale's own rules*; F18, *The catalogs say one thing two ways*;
  F19, *The sign-in page asks agreement to documents it never shows*; F21,
  *One category's share reads three ways*; F22, *The data hub's rows land at
  the top of the page they name*; F24, *With no provider set, the import says
  the key may be bad*; F30, *A first load can show the browser's language
  over the account's*.
- **What the device runs met.** F37, *In the native app, the rule dialog's
  title draws under the status bar and the Dynamic Island while the keyboard
  is up*; F38, *A tap in the upload area leaves its hover look standing on
  WebKit*; F39, *In the native app, a page opened from a scrolled page opens
  at the old page's scroll offset*; F40, *A second scan while the wizard holds
  an earlier one's result shows the earlier row*; F41, *The on-device read of
  the Japanese fixture takes the tendered cash for its total*; F42, *In the
  native app, the drawer marks Dashboard on `/import/file`*.
- **What the second browser run met.** F44, *A signed-out navigation to a
  page inside the shell is let through*; F45, *The tag chip grids fail axe's
  required-children rule*; F46, *Neighbouring controls on five surfaces share
  a strip of their 48px touch spans*; F47, *P3 and P4 ignore a negative margin on an
  `::after` target*; F48, *In Japanese and Chinese the household switcher is
  as wide as its header text, not its column*; F49, *The review card's remove
  for a place says suggested of a place typed by hand*; F50, *In dark the AI
  page's provider marks fall under 3:1*; F51, *The import's summary step
  signs its figures by hand, so a figure breaks after its sign and a zero is
  signed*; F52, *A filter date already touched says it is refused at the
  first keystroke of a new entry*; F53, *A goal's checklist fields and a
  split part's fields are named alike on every row*; F54, *The account
  deletion's two dialogs at 320 hold a region the keyboard cannot reach*;
  F55, *End in Monthly Details scrolls the page, not the table*; F56, *The
  tooltip focus opens on the returning phone header covers the button it
  names*; F57, *The phone header's hidden class shares a Tailwind utility's
  name*. F3, F20 and F25 are amended with its readings of them.

*F46 and F47 were filed as #609 and #610 and are fixed in the work of
[0260](0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md):
the probes place an `::after` by its margins too, and the five surfaces'
touch spans no longer overlap.*

*F23, F38 and F43 were filed as #586, #601 and #606 and are fixed in the
work of
[0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md):
a photo's moves sit in a 40px row menu, the upload area's hover looks
apply only under a pointer that hovers, and a move hands focus on only
where the render dropped it.*

*F40 was filed as #603 and is fixed in the work of
[0262](0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md):
it reproduced on the emulators through the real router, and a result
handed to a wizard already open joins its review.*

*F37, F39 and F42 were filed as #600, #602 and #605 and are answered in
the work of
[0263](0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md):
a dialog follows the visual viewport while a keyboard is up, an arrived
page is put at its top again once it has rendered, and the drawer's first
focus is the current page's link. That record says what each device
reading found, and that F39's cause was not read.*

*F41 was filed as #604 and is answered, not fixed, in the work of
[0287](0287-what-the-device-reads-from-the-japanese-receipt.md):
the text the device recognised and the lane that structured it were read on
the simulator. The price column comes back apart from its labels with a middle
dot for each of its yen signs, the regex lane structured every scan, and the
parser reads the tendered cash from that text. No rule landed, and #604 stays
open.*

### Consent for the walk and the journeys was asked once

Before the walk the owner was asked once for what a run would otherwise ask
each time, and granted both on 21 November 2026: signing the seeded accounts
in by writing each one's session record into the page at exactly
`http://localhost:4300`, a refused write not retried (Alex, Sam and Kai, and
Robin Park, an account left as a new one is); and, for the Data page's
unavailable count, a page-only `XMLHttpRequest` wrapper that fails the count
requests. The functions emulator was to start only for the receipt triggers'
half of journey 130, run last because a restart drops every seeded document,
with no secrets file.

### The device runs read WebKit against the emulators, and the reminder's run spans two days

D1 to D3 run in Mobile Safari on the iPhone simulator, an iPhone 17 on iOS
26.2, against the emulators: D1 a finger's drag in the upload list, D2 a tap
on a remove, D3 a delete its page did not finish and the notice above the tab
bar. It is the same WebKit as the app's web view, with nothing real read or
written, and Alex signs in through the Auth emulator's own account chooser.
Only D4 needs the native build, for a local notification, its tap, the
notice in the app's own web view and the on-device reader. It runs on
production, on an account the owner signs in, each of its writes listed in
[What a run may touch](../e2e.md#what-a-run-may-touch) and put back. It spans
two days: a reminder for 09:00 is booked the evening before, and the language
is switched the next morning before it fires. The journeys are written in
[Device journeys](../e2e.md#device-journeys).

### Nothing runs on iOS 15 until the floor is decided

No iOS 15 run is made, and no runtime is downloaded for one. The question may
be moot: the bundle needs iOS 16.4 and the build targets 17, while the native
targets say 15.6. This branch changes none of the three numbers. #559, filed
on 21 November 2026, asks the owner to settle the floor: 16.4 or 17 with the
Xcode targets raised to match, or 15.6 kept with a `.browserslistrc` that
lowers the bundle and an iOS 15 device or runtime to read on. The four gaps
that named iOS 15 are restated under Known gaps as waiting on it.

### A stand-in's reading is marked diagnostic-grade

Three readings could be made only through a stand-in, and each is marked
diagnostic-grade where it is recorded. The note lens's focus hand-offs
(journey 127) and the categorizer's two answers (journey 131) are driven
through [A provider that answers from the page](../e2e.md#a-provider-that-answers-from-the-page),
extended with a queue of text answers, `window.e2eProvider.textAnswers`: no
key is typed, and the arm is ended before any route it forbids. The Data
page's unavailable count (journey 128) is read through the request wrapper of
the consent above. Not driven at all: what VoiceOver speaks, which wants a
listener's ear; a native reader's read of the new ja and tc words; and a real
held key turned into a click, since no pane or simulator holds a key, where
journey 127's synthetic repeat proves the guard.

## What was rejected

- **Every width by every palette, language, text size and motion.** Fourteen
  routes, 22 dialogs and 14 menus over all of them is days of pane time,
  beside #557, #554 and the device runs. The tiers read each route at three
  widths, each language at the width and size that strain it most, and each
  palette once.
- **Fixing every confirmed finding in the branch.** A fix across components,
  a look the owner chooses, a shared constant or a new pattern would each
  have grown a wave that was already large; such a row is drafted with its
  readings instead.
- **A gate from each finding.** `aria-expanded` on a disclosure button,
  `routerLink` on an element that is no link, a `px` font size outside a
  glyph and a pressed state shown by colour alone could each be a rule. None
  is added in this wave, which already adds the comment gate; F7 proposes the
  `px` rule.
- **Moving `seed.mjs` onto today's dates.** The screenshot harness reads its
  fixed months. `seed-audit.mjs` writes what the audit needs, with dates
  relative to the day it runs.
- **The ledger inside this record, or as journeys.** The harness README has
  curated evidence committed into `docs/ui-audit/`; the ledger lives there
  with its seed and probes, and this record cites it. What can be walked
  again becomes journeys in `docs/e2e.md`.
- **A state held in the page counted as the real one.** An error or offline
  state held in the page skips the real failure path, with Firestore still
  connected. Its rows say so, and a held reading is never a pass of the real
  path.
- **D1 to D3 on the native build.** It signs in to production. Mobile Safari
  on the simulator reaches the emulators with the same WebKit.
- **D4 against the emulators.** No build of the app points the native shell
  at them.
- **An iOS 15 runtime fetched, or the bundle lowered, in this wave.** The
  floor is a decision. A run before it may read a WebView that cannot boot
  the app, and a lowered bundle is the one every platform loads, at a cost
  nobody has measured.
- **A provider key typed on :4300.** It would be sent to the provider's real
  host. The in-page arm answers instead, and its log holds what was asked.

## Consequences

- **63 rows fixed by the audit's own commits,** and three more by #557's
  work on the same rules. Between `2e696db5` and `569b78af` the branch holds
  141 commits, 71 `fix:` and 70 `test:`, all from the audit; the unit run
  grew from 11,790 to 12,086 executed cases. After the emulators of the
  browser runs were down, `npm run smoke` passed 950 and `npm run smoke:dates`
  61 in each zone at `569b78af`. The build read the initial bundle 11.48 kB
  over its warning before the first fix and 13.48 kB over after the last.
- **Each catalog gains thirteen keys and loses two.** Added:
  `settings.categoryMoved`, `settings.noExpenseCategoriesFound`,
  `settings.noIncomeCategoriesFound`, `appLock.pinHint`,
  `appLock.pinMismatch`, `appLock.tryAgainInAnnounced`,
  `appLock.tryAgainInOneSecondAnnounced`, `reports.exportTransactionCount`
  (a plural), `reports.noExpenseTransactionsForPeriod`,
  `reports.noIncomeTransactionsForPeriod`, `transactions.rowDetailsFor`,
  `auth.popupBlocked` and `import.statTransactions` (a plural). Retired:
  `settings.noCategoriesFound` and `reports.noTransactionsForPeriod`, whose
  `{{type}}` slot each became two sentences. Reworded:
  `budget.startDateTooltip`; the four `receiptImages` names, which now carry
  `{{date}}` and `{{amount}}`; ja's `nav.about` and `about.title`, its memory
  cards' words and the data hub's feedback line that quotes the page; tc's
  memory count and `dashboard.last3MonthsShort`, *3個月*.
- **What a reader meets differently.** Forecast's three notes are set in the
  type scale, 12px at text size 1 where they were 13px. The search pill is
  40px tall on a phone where it was 37. A plain visit's month reads as one
  filter on the toggle's badge, not two. The lock screen's countdown line is
  no longer a live region; the wait is said once, and the PIN field holds
  focus as the screen opens and again when the wait ends. The camera's photo
  controls are 40px with an 8px gap, and the queued strip's remove is a whole
  40px button. After a delete in any of the six lists focus moves to the row
  now in the deleted one's place, and the saved answers' empty state takes it
  when the last row goes; in the camera dialog it follows a moved photo and
  goes on after a remove. A receipt image's control names its row's day and
  amount.
- **The audit's tooling stays.** `seed-audit.mjs` and the nine probes under
  `docs/ui-audit/tools/`, the ledger beside them, and `capture.mjs`'s route
  list with `/data`, `/household` and `/search-history`. Journey 132 in
  `docs/e2e.md` walks the matrix again on the final tree.
- **57 drafts and two open issues wait.** The drafts are filed after the
  merge on the owner's word; #559 waits on the floor, and #560 on a device
  run that sets its own clock.

## What the browser runs found

### The walk, on 21 November 2026

On the emulators (auth, Firestore and Storage), the app served at :4300 from
the branch's checkout, as `lsof` read the server's directory, the bundle naming
`demo-home-account` alone, both seeds run, Alex signed in by his session
record and the dashboard opened first. The walk ran in seven passes one after
another: T1 at 1024 in light, at 375 in dark and at 320 in light, the states,
T2, T3 to T5, and a pass that closed what the others had left. It wrote 102
rows: the survey's 27 candidates, of which 26 were confirmed, and 75 rows
the walk met, A28 to A102. The 101 confirmed rows' classes, a row with two
counted under each, most first: consistency 17, focus 12, layout 10, state,
targets and reflow 8 each, copy 7, i18n 6, keyboard, names, roles and
states, announcements and colour alone 4 each, text size and overlap 3
each, hover alone, error identification and contrast 2 each, and a text
alternative, headings, a name and a clip 1 each.

- **A13 was not confirmed.** The lock screen pads a flat 24px with no
  `--safe-*` term, but with faked insets at 844 × 390 its centred card stood
  191px clear of either side inset and its bottom 3px clear of the bottom
  one; at 375 × 812 it stood clear of both. It is neither fixed nor filed.
- **What was not reached after a second try**, with the reason in the
  ledger's *Not counted*: twelve snapshots at 320 (Alex holds seven); the
  Insights list's *convert* door, the seventh of A17's dialogs (no seeded
  account has a detected group); the import stepper's step change (*Process
  with AI* stays off with no provider, and the walk typed no key); a real
  drag (pointer input stalls under the emulated 1024); and the edit form of
  an existing split at 1.15 (no seed writes one).
- **Routed.** After the walk 61 rows were sized fix, 40 file and one none;
  A66 and A81 later moved to file (Departures).

### Run 1 of the journeys, on 25 November 2026

Journeys 125 to 131 and the regressions under *When it runs* ran on the same
venue, the pane hidden. They met twelve defects. Six are carried by the
ledger's *Defects the journeys met*: D125-1, a saved answer's row that said
nothing of what it opens, already A07; D121-1, receipt controls named alike
across one merchant's rows, fixed with A40 and A41, two receipts of one shop,
day and amount drafted as F29; D128-1, two pairs of insight headings that
read alike, drafted as F28; D129-1, above; D131-1, a tab link that moved the
strip's keyboard focus but not focus itself, fixed on Reports by `ee60011d`
and `08b6f370` and drafted for Budgets in F13; and D130-1, Spending Patterns
trading what it showed for an error when Firestore shuts down, fixed by
`753db5ef` and `33ec5205`, a new load after the shutdown drafted as F31. The
other six, D126-1, D126-2, D128-2 and D130-2 to D130-4, were fixed and driven
again the same morning; the records of their areas hold them.

The regressions held but journey 121's first step, where the seed leaves Alex
at 198 of 200 receipt photos, which is the seed's and not the app's, and its
thirteenth, which is D121-1.

### The second readings, on 25 and 26 November 2026

Each fix was read again in the pane at its row's width, palette, language,
text size and motion. The first three batches' 64 readings passed on the
evening of 25 November; five whose first reading was partial (A72's tc cell,
D129-1's tap that navigates, A06 on Budgets, A23's press past an arrow's
edge, A20 on a full reload) were read again later that night with the next
batch, and that pass's twelve readings passed. The last batch's six readings
passed after midnight, on 26 November. Each row's *re-read* cell gives the
reading that stood.

The readings met what the walk had not, mostly at 320 and 375 and at text
size 1.3. Seven were within the rule and fixed: A103 to A109 (above).
The rest are drafted: the period group widened by tc's *3個月* and the 年
segment (F20), a feedback entry's delete whose name stayed the same after a
delete (F11), the category manager's names broken mid-word by the doubled
padding (F3), an open category header cut at 1.3, the Pattern history header
between 640 and 660px and a detected recurring row's third line (F34), and a
refreshed saved answer's stored remainder (F35).

### The device runs, on 26 and 27 November 2026

[The runs on record](../e2e.md#the-runs-on-record) holds every reading.

- **D1 passed.** A finger's drag from the third photo's handle reordered the
  photos, their badges and the preview strip, with neither the page nor the
  list scrolled.
- **D2 moved code.** A tap on a remove with nothing focused drew the focus
  indicator on the remove now in its place; `d8edc799` and `04cbebaf` fixed
  it, and ADR 0200 records them. Read again that night, no indicator was
  drawn, but WebKit's hover look stayed under the finger (F38). The arrows'
  hand-off after a tap was not read (F43).
- **D3 passed** for the next start's finish of a delete whose tab was closed
  inside the window; ADR 0203 records it.
- **D4, over an evening and a morning.** The reminder was booked on the
  evening of 26 November and its banner arrived at 09:00 the next day in
  English; its tap
  opened the dashboard at the bill's row, and the Undo notice stood clear of
  the tab bar in the app's own web view. The morning half began at 09:53, so
  the language was never switched before the reminder fired, and the
  device's own sentence for a category was not reached: the device lane placed
  no category for either fixture, and ja and tc were not scanned. The run met
  F37, F39, F40, F41 and F42. Every write was put back the same morning; a
  second morning, set up for the language's read, was withdrawn the same day,
  and #560 asks for a device run that sets its own clock.

### Run 2 of the journeys, on 28 November 2026

Journeys 125 to 132 and the regressions under *When it runs* ran again on
the final tree, in two passes on one venue, each set up from pre-flight
check 1 and ended by [Teardown](../e2e.md#teardown): the emulators started
`--only auth,firestore,storage`, the 4300 server and the probes' static
server on 127.0.0.1:4399 served from the branch's checkout, as `lsof` read
it, every loaded script naming `demo-home-account` alone, both seeds, the
origin cleared, Alex signed in by his session record and the dashboard
opened first, which posted 16 rows from the four active rules, 124 to 140,
and wrote 7 insight snapshots. The first pass drove `e34a7112` from 19:01
UTC on 27 November to 00:25 UTC; the re-drive drove `85f9a75d`, the fixes
the first pass asked for in, from 02:04 to 05:23 UTC. The pane reported
itself hidden throughout both while its page read `visible`, and its frames
ran, throttled: at one start two `requestAnimationFrame`s answered in 0.5
and 18.3 ms and a probe `ResizeObserver` was told twice, and right after a
reload at 375 none answered for 1.5 s, until a screenshot.

**Journey 132, the first pass.**

- **Step 1.** 124 transactions to 140, the 16 new rows posted by the four
  active rules, August to November, each rule's next date moved on to
  December, 7 snapshots, the paused rule untouched. **Pass.**
- **Tier 1** (19:10 to 19:37 UTC). Every route read with P1 to P6 and P9 as
  Alex at 1024 light, 375 dark and 320 light, `/login` and `/lock` among
  them; P5, P6 and axe clean on every page; Robin's empty account; loading
  on `/search-history` (A20 holds), an error held in the page on
  `/transactions` (A79 holds), offline dispatched (A78, F25); about 30
  dialogs and menus; focus walked through the whole dashboard at 1024, 39
  stops, every one passing. Five defects the ledger did not hold. **Fail.**
- **Tiers 2 to 5** (to 20:17 UTC). P5 found no unnamed control, P6 one `h1`
  and no jump, and P9 no violation once the fit was flushed, at 320 in ja and
  tc at 1.3, at 375 in both high-contrast palettes, and at 600, 768 and 1440;
  23 dialogs at 1440 and 19 each at 768 and 600; reduced motion on charts,
  tabs and dialogs; ten forms at 1.15. The phone header off screen under
  keyboard focus, the tag grid's axe failure and the overlaps of tier 1 met
  again. All four tiers **Fail**.
- **Step 7, the fixed rows** (20:23 to 21:16 UTC). All 69 rows whose outcome
  names commits, 66 of the walk and D129-1, D131-1 and D130-1: every driven
  reading matched its *re-read* cell but A02's, where End does not scroll
  Monthly Details sideways. Not driven: A06, whose deletes are writes later
  journeys need; the parts of A18, A35, A75 and A77 that need a typed PIN;
  and A62's recap half. **Fail.**
- **Step 8, the matrix.** 660 screen reads, 22 screens at five widths, light
  and dark, in en, ja and tc, each P5 `0/0`, one `h1` and axe 0; of 94
  failing signatures every one was a category judged before or a ledger row
  but two met at every width, palette and language, the goal checklist's
  spans and the banner's and history pins' spans. **Fail.**

**The re-drive.** It took again what the first pass had left partial,
unquoted or read at another state, each at the state its row or step names:

- **The goal checklist** (1024 light, real clicks put back): a click 2.5px
  inside *Countertop*'s top edge toggled *Countertop*, the inputs at `z-index`
  1 over their spans inside every box; the 48px spans overlap by 8px, and a
  click at 317.44, 527.36, in the span's 4px side strip level with
  *Cabinets*' box, toggled *Countertop*. The first pass's *toggles the row
  above* from inside a box falls; the narrower overlap stands.
- **The AI page's provider marks at 375 dark:** the white glyph against each
  gradient's two painted stops, Gemini 2.72 and 2.43, OpenAI 2.12 and 2.99,
  Claude 2.15 and 3.19, where the painted helper alone reads 18.54 against
  the card, which is why P9 passes them.
- **The dashboard at 375 dark, walked to the end:** 34 stops, every one P7
  and P8 passing, the lowest 4.83, the 35th Tab wrapping to *Toggle
  sidebar*.
- **Offline on every route left** (diagnostic-grade): silent but `/ai`,
  whose lines sit in no live region, and `/household/:hid`, `role="status"`.
- **P3 and P4 printed in full** on `/dashboard`, `/search-history` and
  `/budgets?tab=goals` at the ten states of tiers 2 to 5, 250 P3 rows and
  257 P4 rows: the banner's and each answer's pin and delete `4x48` at every
  state, the checklist's `48x8` in view at every state at text size 1 and
  `48x2` at 1.3; the first pass's `48x5` at 600 was the shell's edge.
- **57 dialog doors**, 56 of them read at tier 4 and 5 states the first pass
  had skipped, each closed by its own Cancel or Close or a dispatched Escape,
  the doors left unopened named with the reason; reduced motion read
  `1e-05s` on every one. From 03:30 UTC these reads waited on timers in the
  page, and are diagnostic-grade.
- **The tag removes:** each 34 by 18 with an `::after` of 48 by 48, and
  `elementFromPoint` 20px above, right of and below its centre answers the
  remove, a walk of 40.5 by 47.5px, so the remove is no target under 40px;
  P3 reads 34 by 24 because its `afterBox` ignores the negative margin.
- **Step 7's disputed rows**, each at its cell's state: A77 after a full load
  of `/lock`, a test PIN set and removed through Settings' own form, the PIN
  input focused at 252 ms at 1024 and 433 ms at 375 and a real digit going in;
  A35's *Save PIN* landing on *Change PIN* and *Remove PIN* on *Set a PIN*
  at 1024 and 320; A74's third failure replacing the second's node with the
  same sentence (held in the page, as its row is); A32's year picker at
  557.4, 130.8 to 853.4, 484.8 under the calendar button; A10's bucket note
  15.6px in ja and tc at 1.3 on This Year. Each first pass's Pass stands. A02,
  logged key by key at 320 light, 375 dark and 320 ja 1.3: a real Tab on
  the region, 40px a press by ArrowRight, *Balance* reached at 300 of 300;
  End reaching the region and leaving its `scrollLeft` at 40, scrolling the
  shell instead where it had room, 600 to 739. The Fail stands.
- **Journey 100's first step:** Type, Category, Currency, Country and Goal,
  each *All*, floated and whole.

**Settings' Sign Out.** In tier 1, at 320 light: after the confirm the path
stayed `/settings` at 2.5 s and 4 s, signed out, the page still the shell
with the name field reading *Alex Chen*, and a navigation to `/dashboard`
then opened it signed out: the shell's guard stands on its parent route
alone. Fixed by `1bec97d4` and `e3547506`, its JSDoc by `85f9a75d`. Driven
again at 1024 and 375: `/login` within 2.5 s, the `h1` *Home Account*, the
shell gone and no session key. The guard is left as it is.

**The focus probes.** P7 and P8 looked for `.mat-focus-indicator` on the
focused element or inside it; Material draws a checkbox's and a radio's
beside the native input, in the box they share. On *Cabinets*, focused by a
real Tab at 768 light ja, its `::before` read `content: ""`, a solid 2px
`rgb(26, 27, 34)` border round 40 by 40 at 64, 684.5, 15.49:1 on the card,
and only the focused checkbox drew it; the probes read P7 `info` and no P8
indicator row. With the probes looking beside those two inputs as well
(`324e24a9`), the same focus read P7 `pass` and P8 `pass` at 15.49, and an
icon button, a form field, a chip, its remove and a plain button read as
before. No radio was focused on a page.

With the fixes in, `npm run test:ci` executed 12,103 cases, all passing, and
the build read no budget warning.

**Found:** the three defects of the app fixed above and recorded in 0201,
0202 and here; the probes' blind spot; and fourteen drafted for filing, F44
to F57 (*What is drafted to file*). Two readings are left to the owner, not
drafted (*Known gaps*).

## Departures from the plan

- **A28 was sized *file* by the walk and fixed with #557's focus look.** The
  sidebar links, the expansion panel headers, the calendar days and the
  select options drew no focus indicator, and the sort headers only
  Material's underline, which the walk sized as the global stylesheet's;
  #557's work was writing those very rules, so A28 went with it (ADR 0201)
  rather than to a draft. A form field's 2px outline where
  high contrast promises 3px is left in F9.
- **A03 and A06 are several fixes each.** The walk sized each as several
  components; each fix is one component's files, two for A03 and six for
  A06, so each passes the rule on its own.
- **A13 was among the fixes and was not confirmed.** Nothing reached into an
  inset at the sizes read.
  *Closed by
  [0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  the lock screen pads each edge by the larger of 24px and its inset.*
- **A66 and A81 were sized fix and are filed.** Once their code was read, A66's
  empty state could not tell an empty account from an emptied month without a
  second component or a read of its own (F15), and every way to give A81's
  *Add* its width at 320 and text size 1.3 is a look the owner chooses (F20).
- **Seven rows the walk never met were fixed,** A103 to A109, met by the
  second readings and within the rule. Two were the audit's own fixes'
  doing: A03's Tags words stretched the Goal field beside them to 92px
  (A108), and A57's wrap left a closed category's header too short for a
  wrapped name at 1.3 (A109).
- **The journeys' borderline defects were fixed under the rule.** Run 1's
  record called D128-2, D131-1 and D130-1 to D130-3 candidates, each a
  judgement on the size rule; each was fixed by its own `fix:` and `test:`
  commits. D129-1, on `main` before this branch, was fixed with the shell's
  rows.
- **The functions emulator loaded every function.** With no secrets file, all
  eight functions loaded, not the two receipt triggers alone; the feedback
  trigger asked Secret Manager for its five secrets (refused, the project
  being a demo one), then ran on the seed's two feedback entries with empty
  values. No mail could leave: nothing listened on a mail port, and the
  recipient was empty. `docs/e2e.md`'s pre-flight check 2 says such a
  function does not load.
- **Journey 130's functions half did not run last.** Journey 129's timed
  steps ran after it, on emulators restarted without the functions and
  seeded again.
- **Journey 129's timed steps were driven behind a page-only shim.** The pane
  reported itself displayed while its page read hidden, and a screenshot or a
  wait flipped the page between visible and hidden, which ends an undo
  window. On the owner's word the eight timed steps were driven in the pane
  behind a shim that held the page visible, each marked diagnostic-grade, and
  two were driven again with a narrower one; ADR 0203 records them.
- **D4 waited for the other device runs, and ran on the account already
  signed in.** It was to be asked as soon as the reminder's fix landed; on
  the owner's word it was asked again with D1 to D3 and ran on a build of
  `e7a980c4`. On launch the app was already signed in from an earlier run,
  and the owner chose that account rather than a test one.
- **D4's morning began after 09:00.** Its language read was not made, and the
  second morning set up for it was withdrawn (#560).

## Things that only became apparent while building

- **A venue trap was a defect.** A language set from the console was undone
  a moment later by the preferences sync. The same sync flipped a language
  chosen in Settings back once before it held, which became A102: the sync's
  read is now untracked.
- **The pane's own limits, met on the walk.** A key sent before the pane has
  painted a frame never reaches the page; the pane's `shift+/` sends no `?`; a
  dialog flushed before its first frame throws `NG01052`; every full load
  paints the system scheme until the stored theme arrives; and screenshots
  freeze under the 320 and 375 emulations. None is the app's.
- **A gate caught a batch's own regression.** A58's fix put
  `direction:check` one hit over its baseline; `5d1cc9cb` set the donut list's
  amount on a logical margin. From then on every batch ran every check, not
  only those its files suggested.
- **Hand mutations bit in every batch.** Taking `untracked` out of the auth
  service's sync and replacing the banner's landing selector turned five
  cases red between them; removing the handset pane's `pointer-events` rule
  and the Week filter's `aria-pressed`, two; binding the answer row's
  `aria-expanded` to null and putting the camera hint back on its old token,
  two; removing the filter grid's `align-items`, three of 208; and undoing
  each of the closed header's four rules, its own cases each time.
- **The seed leaves Alex near his receipt quota.** At 198 of 200 photos, a
  journey that adds photos frees quota first.
- **A Refresh of a seeded sum stores the addition's remainder,** 60.49 as
  60.489999999999995 (F35). The seed's JSDoc says so.
- **The device runs met what Chromium cannot.** The native app's rule dialog
  under the Dynamic Island with the keyboard up (F37), a page that opens at
  the last page's scroll offset (F39), a second scan over a held one (F40),
  the Japanese fixture's tendered cash read as its total (F41), the drawer's
  mark on `/import/file` (F42), and WebKit's hover under a finger (F38).
- **The simulator keeps the Mac's clock.** A reminder's language is re-booked
  only on its own day before 09:00, so a missed morning cannot be read at
  another hour (#560).
- **Mobile Safari opens a tab of its own** each time the address is opened
  from outside it, so other tabs of the same origin and account can stand
  open beside the page; D3 records that none finished its delete.
- **The earlier wave's second run was dated a day late.** Six records and
  `docs/e2e.md` dated it 21 November; it drove `41db1da7`, committed at 07:46
  on 20 November. `cf73075f` corrected the date before the walk, with the
  harness README's missing `capture-receipt-flows.mjs` row, what
  `capture-overflow.mjs` really checks, and a stale ligature count in
  `docs/i18n.md` and `check-i18n.mjs`'s overview.

## Known gaps

### The walk's reach

- **What the walk did not reach** after a second try: twelve snapshots at
  320, the Insights list's *convert* door, the import stepper's step change,
  a real drag and the edit form of an existing split at 1.15. Journey 132
  reads the matrix again; a seed with a detected recurring group, a split and
  more months would reach three of them.
  *Narrowed by
  [0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md):
  the seed takes `--split` and `--more-months`; the walk was not made
  again.*
- **The tiers leave combinations unread.** ja and tc were read at 320 and
  1.3 only, the high-contrast palettes at 375 only, reduced motion on charts,
  tabs and dialogs only.
- **The lock screen's insets were faked.** A13 rests on `--safe-*` values set
  on the root; no device with a notch has opened `/lock`.
- **The audit is a walk, not a gate.** Nothing stops a new `routerLink` on a
  `div`, a hint that only hover shows, a `px` font size or a pressed state
  shown by colour alone. F7 proposes a rule for one of them.
  *Narrowed by
  [0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
  `font-size:check` fails a font size set in px anywhere under `src`, bar
  seven it records by name. Nothing stops the other three.*
  *Narrowed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  `icon-labels:check` fails a `routerLink` on anything but a link or a button.
  A hint only hover shows and a state shown by colour alone are still held by
  nothing.*

### What the fixes left

- **A65's time was measured in Verdana only,** and the width of ja's sidebar
  label at text size 1.3 (A84) was estimated, not read.
- **A23's outer touch spans** are clipped by up to about 3px by the photo's
  own clip.
- **A47 was not driven in WebKit;** its resize path is held by its spec.
- **The six lists of A06 land by position.** Another device's change between
  the confirm and its answer can shift the landing by one row.
- **No one listened to the saved answers' empty state,** which may be read
  twice when it takes focus.
- **A77's focus on open was not read under Face ID.** Whether iOS raises the
  keyboard under a Face ID prompt was not seen.
- **The camera dialog's remove hands focus on after any press, a tap
  included,** as its code reads: `removeImage` does not ask where focus was,
  as the upload area's remove has since `d8edc799`, and its JSDoc still says
  the two hand focus on alike. No device has tapped it, and it is not
  drafted.

### Not drafted, for the owner

- **A refused *From* drops the list's lower bound.** Text that names no day
  in the filters' *From* takes the filter off: the list went from 20 rows to
  144 and *Month* unpressed, in both browser runs. No doc pins it either
  way; whether a refused date keeps the last good bound is the owner's call.
- **Firestore's lines on a database deletion grow with the page's
  transactions.** The copy of `@firebase/firestore` the app runs, 4.8.0
  under `@angular/fire`, adds a `versionchange` listener on every
  `runTransaction`, so one deletion logged 70 pairs where an earlier one
  logged 59, and its `close()` lets a queued transaction open the database
  again. It is a note: whether it belongs in
  [emulator-blind-spots.md](../emulator-blind-spots.md) is the owner's call.
  *2026-12-29: it is there, under* A Firestore that shuts down under a
  page *(#621).*
- **A case that reads the icon font.** A100's case asserts the glyph's name;
  one that reads the font's ligature table needs `src/assets/fonts` served in
  Karma.
- **The camera dialog's remove after a tap** (above).

### Runs and readers

- **Diagnostic-grade readings stand for the real ones:** error and offline
  states held in the page; the note lens and the categorizer through the
  in-page arm's text queue; the unavailable count through the request
  wrapper; journey 129's timed steps behind the visibility shim; and the held
  key by a synthetic repeat.
- **Not driven:** what VoiceOver speaks; a native reader's read of the new
  ja and tc words; a real held key.
- **The simulator ran with no Web Inspector.** Focus was read only as an
  indicator a shot shows, so a control that takes focus and draws none is not
  read; a pending request's body and `'locks' in navigator` were not read.
- **The re-booked reminder in another language was not read on a device**
  (#560), and **the device's own sentence for a category,
  `import.categoryFromDevice`, was not reached**; ja and tc were not scanned.
- **A functions emulator with no secrets file runs the feedback function**
  with empty values, which corrects
  [0155](0155-journeys-that-need-two-accounts-run-against-the-emulators.md)'s
  premise that a secret with no value keeps the functions out. Nothing could
  leave this time; a run that seeds feedback
  wants the check 2 secrets file pointed at a closed port, or no feedback in
  its seed. Check 2 now says how the placeholder is written; on such a file,
  placed before run 2's re-drive, every function loaded and each of the
  seed's two sends was refused at `127.0.0.1:1`. A file that leaves one key
  empty was not started.
- **Run 2 left these readings open.** Journey 132's seventh step did not
  read A06, whose deletes are writes later journeys need, A18's two PINs
  that differ and A75's timing and digits, which want a typed PIN, or A62's
  recap half, which writes the account, and none was read in the re-drive;
  A65's ja and tc times were quoted as one, *2026/11/26 上午3:02*, and ja's
  was not read on its own. Its eighth step did not take the 320 and 375
  light ja and tc reads at text size 1, which tier 2, at 320 and 1.3 only,
  cannot stand for; the re-drive's dialog reads from 03:30 UTC waited on
  timers in a hidden pane, and are diagnostic-grade; journey 100's steps 2
  to 5 were not driven; and the probes' radio half was not read on a page.

### iOS 15

- **Nothing has run on iOS 15,** and four gaps wait on #559's floor: the Undo
  notice's lift above the tabs (ADR 0197, its premise corrected in ADR 0203),
  the phone's totals line and its clip (ADR 0196), the phone review card's
  media-query copies (`docs/ui-overflow.md`), and the one-line photo row
  (ADRs 0186 and 0193, the latter's premise corrected in ADR 0200; #538).
- **The notice's pin still gives the premise as its reason.**
  `notification.service.spec.ts`'s *keys its lift over the bottom nav on a
  class, not on :has(), which iOS 15's first WebViews drop* holds the rule;
  its title stands until the floor is settled.
