# Keyboard shortcuts and the command palette

Four global shortcuts, all scoped to the signed-in shell, and a palette that
lists them. The reasoning and the rejected alternatives are in
[ADR 0073](ADR/0073-shortcuts-live-in-the-shell-and-the-palette-reads-the-sidebars-list.md);
why `?`, the palette's Shortcuts section, the header's palette button and its
one-time hint exist is in
[ADR 0168](ADR/0168-the-palette-lists-the-shortcuts-and-the-header-opens-it-and-about-offers-to-install-the-app.md);
why `Ctrl/Cmd+Z` takes back a waiting delete is in
[ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md);
and why `n` and `?` can be turned off is in
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md).

| Key | What it does |
|---|---|
| `n` | Opens the add-transaction dialog |
| `Ctrl+K` / `Cmd+K` | Toggles the command palette |
| `?` | Opens the command palette on its Shortcuts section |
| `Ctrl+Z` / `Cmd+Z` | Takes back the delete still waiting for its Undo; in a text field, under a dialog or an overlay that covers the page, during a composition, or with no delete waiting, it is left to the browser |

The header's palette button opens the same palette at every width, and is
the only way in on a touch screen.

**`n` and `?` can be turned off**, for anyone who sets them off by accident,
as speech input can: Settings → Preferences → Accessibility → *Single-key shortcuts*
(`preferences.characterShortcuts`, absent = on; WCAG 2.1.4). While they are
off, `handleAddHotkey` and `handleHelpHotkey` return before
`preventDefault()`, so the key reaches the page as typed; the palette's
Shortcuts section lists only the chords and says the two keys are off and
where to turn them back on (`shortcuts.characterKeysOff`), and the header's
one-time hint stands down without being retired. `Ctrl/Cmd+K`, `Ctrl/Cmd+Z`
and the palette button never read the switch. It is saved per account and,
like *High contrast*, holds on this device from the moment it moves
(`KeyboardShortcutService.setCharacterShortcuts`), before the account has
saved it, offline included; the keys, the palette and the header all read
that one signal. A save that fails puts the switch back to what the account
holds, and a change of the account's answer or of account replaces a choice
still on its way. It is reported as `settings_change` with
`setting: 'character_shortcuts'`. Rebinding a key is still not offered (see
Known gaps).

## Where they are bound

`MainLayoutComponent`'s host map — nowhere else:

```ts
host: {
  '(document:keydown.n)': 'onAddHotkey($event)',
  '(document:keydown.control.k)': 'onPaletteHotkey($event)',
  '(document:keydown.meta.k)': 'onPaletteHotkey($event)',
  '(document:keydown.?)': 'onHelpHotkey($event)',
  '(document:keydown.shift.?)': 'onHelpHotkey($event)',
  '(document:keydown.control.z)': 'onUndoHotkey($event)',
  '(document:keydown.meta.z)': 'onUndoHotkey($event)',
}
```

The same map binds `(document:keydown.escape)` to `onEscape()`, which closes
the drawer a phone or a tablet opens over the page, and is no shortcut.

`/login` and `/lock` are top-level routes **outside** this layout, so a
signed-out or locked session can never receive a shortcut. That is a property
of the routing, not a check anybody has to remember to add.

Two lines for each chord because Angular matches the modifier by name, not by
platform: `control.k` and `control.z` are the Windows/Linux chords, `meta.k`
and `meta.z` the macOS ones.

Two lines for `?` too, because Angular folds Shift into the key it matches: a
US layout's Shift+/ arrives as `shift.?`, while a layout with an unshifted `?`
sends it bare.

The handlers take `Event` and narrow to `KeyboardEvent`. A host binding's
`$event` is typed `Event` however specific the key qualifier is; declaring
`KeyboardEvent` in the signature compiles under the test tsconfig and fails
`ng build`.

`KeyboardShortcutService` holds all the logic. The layout only forwards.

## The guard chains

They are different on purpose. Adding a guard to one is not a reason to add it
to another.

### `n` — the account's switch, then three guards, in order

The switch comes first: while `characterShortcuts()` is off the handler
returns before any guard and before `preventDefault()`, so the key reaches
the page as typed.

1. **IME composition.** A kana or zhuyin confirmation committing the key
   reaches keydown handlers with `isComposing` set (`keyCode` 229 on older
   engines). Reuses `core/utils/keyboard.utils`' `isImeComposition`.
2. **A dialog is already open** (`dialog.openDialogs.length > 0`). The user is
   mid-form, or focused on a confirm button inside one.
3. **A target that already owns the letter** — `ownsTypedKey(event.target)`
   in `core/utils/keyboard.utils`, matched with `closest()` so a node *inside*
   one counts. Two families share its selector:
   - native text entry — `input`, `textarea`, `select`, `[contenteditable]` —
     where the user is typing `n`, not invoking it;
   - a Material widget whose key manager reads printable letters as
     first-letter typeahead — `mat-select` (its focused trigger or open panel),
     `mat-menu`, a selection list. None of those is a `MatDialog`, so guard 2
     never sees them, and none is a native control, so the tag selectors never
     see them either. They are reached by their ARIA roles (`combobox`,
     `listbox`, `menu`, `menubar`) and by the `.cdk-overlay-pane` the open ones
     render into.

Only once the switch is on and all three pass does the key `preventDefault()`
and open the dialog.
`n` is a single unmodified letter, which is cheap to press by accident; these
guards are what make that acceptable, and they are the first thing to check if
it ever fires when it should not.

### `?` — `n`'s switch and three guards, in `n`'s order

`?` is a printable character too, so `handleHelpHotkey` runs the same chain:
the account's switch, an IME composition, an open dialog, a target that owns
the key. Only then does it `preventDefault()` and open the palette with
`data: { section: 'shortcuts' }`.

- **A key it stands down for is not claimed**, as with `n`: a `?` typed into a
  field reaches the field untouched.
- **Never a second palette.** An open dialog, the palette included, stands the
  key down.
- **The palette it opens is the tracked one**, so `Ctrl/Cmd+K` toggles it
  closed.

### `Ctrl/Cmd+K` — the IME guard, then deliberately not the others

- **No text-entry guard.** A palette has to be summonable from wherever the
  user's hands already are, the transaction search box included. `n` stands
  down in a text field because `n` is a letter somebody is typing; `Ctrl+K` is
  not a letter anybody types.
- **`preventDefault()` on every path**, including the ones that then do
  nothing. Shadowing the browser's own `Ctrl/Cmd+K` — focus the address bar or
  the search field — is the point of claiming the chord at all. A branch that
  let it through would teach the user that the palette is unreliable rather
  than that this particular dialog does not offer one.
- **The palette's own dialog toggles.** A second press closes it, whichever
  door opened it.
- **Anybody else's dialog wins.** Mid-form is not the moment to swap the dialog
  out from under a user, and the palette's actions would only stack another
  dialog on top. The key is still swallowed.

Its dialog opens at `...dialogSize('roomy')` and no other width, with no
data; only `?` passes a section. `roomy` is 520px from 600px up, with at least a
16px gutter, and the window's whole width on a phone
([layout.md](layout.md#dialogs),
[ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)).

### `Ctrl/Cmd+Z` — six guards of its own, then the waiting delete

`handleUndoHotkey` takes back the delete still waiting for its *Undo*, from
wherever focus is: the list, the row that took the deleted row's place, the
notice itself. It reads no account switch, since it is a chord, and it stands
down, leaving the key to whatever has it, for:

1. **An IME composition** committing the key (`isImeComposition`).
2. **Shift or a repeat.** Shift makes the chord redo, and a held key repeats.
3. **An open dialog** (`dialog.openDialogs.length > 0`), whose key it is.
4. **An overlay that covers the page**: any `.cdk-overlay-backdrop` or
   `[aria-modal="true"]` in the document (`COVERING_OVERLAY_SELECTOR`), so a
   menu, a select's panel, a date picker or the phone's drawer.
5. **A target that keeps typing**: a text input, a textarea, a select or an
   editable region (`keepsTypingToUndo`), where the browser's own undo takes
   back the typing. It is narrower than `n`'s `ownsTypedKey`: a checkbox, a
   button, a closed select's trigger and the notice's own *Undo* keep the key
   working.
6. **No delete waiting.** `PendingDeleteService.undoWaiting()` takes back
   the newest delete, and answers false when none waits or its flush has
   begun. Only the newest can wait, since deferring a second makes the first
   real.

Only when a delete came back does it `preventDefault()`, as `n` claims its
key only on the path that acts: with nothing waiting, the browser's own
`Ctrl/Cmd+Z` is untouched. The delete service is looked up through the
injector as the key is pressed, so building the shortcuts builds no delete
service.

## The palette

`Ctrl/Cmd+K`, type a few letters, Enter.

**Go to** lists every destination in the shared nav list — the sidebar's nine
plus three that no navigation *slot* carries (`/search-history`,
`/import/file`, `/import/history`). Those three are still reachable today from
inside a feature — the Smart Search dialog and the Data hub for
`/search-history`, the bottom nav's **Add** menu and the Data page for
`/import/file`, the Data page for `/import/history` — but only the palette
reaches them by name, from anywhere. **Actions** offers Add a transaction and
Scan a receipt, under the same two keys the bottom nav's Add menu uses.

Behaviour worth knowing:

- **Enter in the search box runs the first result.** No arrow key first: the
  handler takes the head of the filtered list, which is the row at the top of
  the panel, because every destination sorts ahead of every action. An empty
  result list leaves Enter inert rather than guessing, and an IME composition
  committing the key is text, not a command.
- **The first activation wins.** `select()` latches, so a double-click on a row
  — or a click landing on the Enter that already chose — cannot queue the
  command twice and stack two add-transaction dialogs.
- **Rows are buttons, not links.** `app.smoke.spec`'s `aria-current` invariant
  asserts exactly one `a.nav-item` marks itself current on every route (see
  [accessibility.md](accessibility.md)); a second set of route links inside a
  dialog would join that count. Enter on a *focused row* activates a button
  natively, so the only Enter handler of ours is the one on the search box,
  where there is nothing native to preserve.
- **Filtering matches the translated label**, case-insensitively, as a
  substring. The memo folds `translationsVersion()`, so an open palette
  re-filters against the new catalog after a language switch instead of
  matching the previous locale's words.
- **Arrow keys move real DOM focus** between rows — `ArrowDown` from the search
  box lands on the first row, and roving stops at both ends. Focus is what a
  screen reader follows; an active-index highlight is not.
- **The result count is announced** on every keystroke, with no debounce.
  Announcements otherwise wait their turn, and a count is current state, so
  the palette announces in `'replace'` mode: each count drops any count still
  waiting, but never a queued event such as a notice or an alert. While typing
  continues, a count goes out at most once a turn — the CDK announcer's delay
  and then the announcer's gap — each the latest count at that moment; when
  typing stops, the last count is the last count placed.
- **The chosen command runs after the close, not beside it.** Both action
  branches open a dialog of their own, and starting one while the palette is
  still animating out stacks two dialogs whose focus restoration then fights.

### The Shortcuts section

A reference list, not commands. The palette reads `MAT_DIALOG_DATA` as
optional and shows the section whenever the search box is empty
(`showShortcuts`): **first** when `?` opened the palette (`shortcutsFirst`),
and after Actions otherwise. Typing hides it, and clearing the query brings it
back.

| Keys | Label |
|---|---|
| `n` | `shortcuts.addTransaction` |
| `Ctrl` + `K` / `⌘` `K` | `shortcuts.openPalette` |
| `?` | `shortcuts.showShortcuts` |
| `Ctrl` + `Z` / `⌘` `Z` | `shortcuts.undoDelete`, *Take back a delete while its Undo is shown* |

While the account has the single-key shortcuts off, the `n` and `?` rows are
not drawn, and a note under the list, `shortcuts.characterKeysOff`, says the
two keys are off and where to turn them back on.

- **It is never a command.** It is not in `filtered()`, and nothing in it is a
  `.palette-item` or focusable, so Enter in the search box and the arrow keys
  never reach it.
- **Markup.** A `<section>` titled `palette.sectionShortcuts`, holding a `<dl>`
  of four rows, or of the two chords and the note after it while `n` and `?`
  are off: a `<dt>` of `<kbd>` keys beside a `<dd>` saying what they do.
- **Both modifiers are shown**, because nothing in the app detects the
  platform. Each chord is one `.shortcut-chord` group that does not wrap, so
  the keys column wraps only between chords; a wrap inside one left `⌘` at the
  end of a line and its `K` alone on the next.
- **It is part of the palette's own template**, an `ng-template` placed through
  `NgTemplateOutlet`, and uses the palette's own section and title classes. It
  is not a lazy component: a lazy section arrived after the palette and was
  missing from a first open made offline.
- **Key caps** paint `--text-primary` on `--surface-muted` with a
  `--border-strong` edge, a pair `contrast:check` scores
  ([accessibility.md](accessibility.md)). axe scores no text of punctuation
  alone, as `?`, `+` and `/` are, nor a `⌘`, a technical symbol its
  `nonBmp` reading sets aside, so the palette's spec paints every key, and
  the `+` and `/` between keys, itself, in the four palettes.
- **Its height.** The palette is held by the dialog pane's `90vh` cap: the
  global `.mat-mdc-dialog-content { max-height: none !important }` undoes
  `.palette-content`'s own `max-block-size: 60vh`. In a short window the
  section runs under the content area's bottom, and is reached by scrolling
  the content area or by moving focus into the commands; in Karma's 413 px
  window the fourth row's end stood 7.31 px under the fold.

## The header's palette button, and the one-time hint

**The button** (`.palette-button` in `shared/layout/header/`) sits before
Smart Search at every width. It shows the palette's own `bolt` icon, is named
and tooltipped `palette.title`, and carries `aria-haspopup="dialog"`. It calls
`KeyboardShortcutService.openPalette()`, which opens the plain palette — the
tracked one, so `Ctrl/Cmd+K` toggles it closed — and does nothing while any
dialog is open.

**The hint** (`.shortcuts-hint`) says *Press ? to see the keyboard shortcuts*
(`shortcuts.hint`), beside a decorative `keyboard` icon and a 40 px dismiss
button named `shortcuts.hintDismiss`: its state layer is 40 px, the app's floor
for a control, and Material's 48 px touch span is hidden, so nothing spills
past the hint
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

| | |
|---|---|
| Shown | At `APP_BREAKPOINTS.desktop` (1024 px and up), while the key below is absent and the account has the single-key shortcuts on |
| Stored | `homeaccount.shortcuts-hint-dismissed` = `'true'` in `localStorage`: per device and browser profile, not per account, like the sidebar's collapsed state |
| Retired by | Its dismiss, or the first time any palette opens — the button, `Ctrl/Cmd+K` or `?` (`KeyboardShortcutService.paletteOpened`). Both write the key |
| Placed | Absolutely positioned against the palette button's start side, inside the 64 px toolbar band, so the wordmark and the buttons do not move. It comes before the button in the DOM, so focus meets it in the order it is drawn |
| Focus | Dismissing it hands focus to the palette button, and so does closing a palette opened by `?` or `Ctrl/Cmd+K` pressed on the dismiss, since the hint and its dismiss are gone by then (`restoreFocus` on that palette) |

Any opening retires it because the palette lists every shortcut whenever its
search is empty: once it has opened, the hint has nothing left to say. A read
of the key that throws counts as dismissed, since storage that cannot be read
could never keep a dismissal either and the hint would return on every
launch. A write that throws still hides the hint, for as long as this header
lives.

## One nav list, one quick-add seam

Two shared modules make the palette cheap and keep the surfaces honest.

**`shared/layout/nav-items.ts`** is the single list of destinations, consumed by
the sidebar, the bottom nav and the palette:

| Export | What it holds |
|---|---|
| `NAV_ITEMS` | the sidebar's nine, in display order |
| `PALETTE_ONLY_ITEMS` | three destinations that no navigation slot carries |
| `navItemFor(route)` | a lookup across both, which **throws** on an unknown route |

A surface still decides which items it shows — the bottom nav takes five slots,
centre action included. What it no longer decides is what an item is *called*.
Before this the sidebar said `nav.budget` and the bottom nav said `nav.budgets`
for the same route; the `nav.budget` key is now gone from all three catalogs.

One item has a second, shorter name, and the list holds it too: the
dashboard's optional `shortLabelKey`, `nav.dashboardShort` (ホーム in ja),
which only the bottom nav reads, because its tab has no room for
ダッシュボード ([ui-overflow.md](ui-overflow.md#using-appfittext)). The
sidebar and the palette translate `labelKey` and never read it; the page
title reads its own `dashboard.title`. `navItemFor` still returns the whole
item, and no other item carries a short name. `check-i18n.mjs` cannot see a
key read as `t(item.labelKey)`, so `nav-items.spec.ts` checks every key in
the list against the catalogs.

**`core/services/quick-add.service.ts`** is the single add-transaction seam.
Every entry point goes through it — the bottom nav, the transactions page, the
transaction list's empty state, the first-run welcome, the `n` hotkey and the
palette — so the dialog config lives in one place.

## Adding a shortcut

1. **Add the host binding to `MainLayoutComponent`**, not a service listener
   and not a component further in. The layout is the scope; anything else has
   to re-derive "is this session signed in and unlocked". A key typed with
   Shift on some layouts and without it on others needs both bindings, as `?`
   has.
2. **Put the logic in `KeyboardShortcutService`**, as a `handleXHotkey(event:
   KeyboardEvent)`. The layout's handler takes `Event` and narrows.
3. **Start the guard chain with `isImeComposition`.** Always. Three of the
   app's locales use an IME. A single printable key reads
   `characterShortcuts()` before it and returns before `preventDefault()`
   while the switch is off, so the account's off switch covers it (WCAG
   2.1.4); a chord never reads it.
4. **Then decide the others deliberately.** Does an open dialog, or an
   overlay that covers the page, mean the key should stand down (usually
   yes)? Is the key something a person types (a printable character: yes, so
   use `ownsTypedKey`; a chord: no), or one a text field answers itself
   (`Ctrl/Cmd+Z` undoes typing, so `keepsTypingToUndo` leaves it there)?
5. **Decide when to `preventDefault()`.** A chord whose browser action the
   shortcut replaces, as `Ctrl/Cmd+K` replaces the address bar's, is claimed
   on every path or not at all; one whose browser action still serves when
   the app has nothing to do, as `Ctrl/Cmd+Z` does, is claimed only when it
   acts.
6. **Spec the guards individually.** `keyboard-shortcut.service.spec.ts` has one
   case per guard and one asserting the palette's chain has not been folded
   into `n`'s ("does not fold the palette into the add-hotkey guard chain");
   that last one is the regression this design is most likely to take.
7. **List it in the Shortcuts section**, a row in the palette's
   `ng-template #shortcuts`, with its label under `shortcuts.*` in all three
   catalogs.
8. **If it is a new destination or action**, add it to `NAV_ITEMS` or
   `PALETTE_ONLY_ITEMS` so the palette gets it for free, and give the label a
   key in all three catalogs.

## Verifying it

- `keyboard-shortcut.service.spec.ts`: each guard of each chain; `?` opens the
  palette on its section and claims the key; the palette button's plain
  config; `paletteOpened` after each door. "Ctrl/Cmd+Z takes back the waiting
  delete, but not in a text field, a composition or under a dialog" and
  "stands down while a real select's panel is open, and acts once it has
  closed"; with the Shift and repeat guard taken out, two cases fail. Under
  "the account's switch for the single-key shortcuts (WCAG 2.1.4)": "n and ?
  do nothing and stay unclaimed when character shortcuts are off; Ctrl+K
  still opens the palette", "reads the switch as each key is pressed: n acts
  again once the account turns the keys back on" and "holds the switch on
  this device before the account has it, until the account answers otherwise
  or another account comes in".
- `main-layout.component.spec.ts`: a real `?` keydown, with and without Shift,
  reaches the handler and nothing else, and so does each `Z` chord
  (`` `reaches the service on ${chord}, and only that handler` ``).
- `command-palette.component.spec.ts`, in a describe that renders the real
  template: the section's place, its `<kbd>` rows, that it is never a command,
  "is in the DOM on the very first open, after one render and nothing
  awaited, and stays", and "never splits a chord across lines" at 520 px and
  288 px; "lists what the keys do on this device, which the switch sets
  before the account has saved it", "lists only the chords, and says n and ?
  are off and where to turn them on, when the account turned them off", and
  "passes the axe sweep with n and ? off, in both schemes, and paints the
  note as the section paints its quiet words"; and "paints every key, and the
  + and / between keys, at AA, in the four palettes".
- `header.component.spec.ts` and `header.overflow.spec.ts`: the button at every
  width; the hint at desktop only, its dismiss, its retirement when the button
  or `?` opens the palette, the focus hand-off, focus back on the palette
  button when a palette opened from the dismiss closes (through the real
  dialog), both storage failures, and the hint inside the toolbar band in en,
  ja and tc at 1024 px; "stands the hint down while the single-key shortcuts
  are off, without retiring it, and keeps the button".
- Against the emulators, `shortcuts.smoke.spec.ts` "opens the palette on its
  Shortcuts section from '?', passes the axe sweep, and closes on Escape":
  it holds the section's top and title in view at open with the panel never
  scrolling as a whole, scrolls the content area to the section's end, scores
  every row's label there in each scheme, puts the scroll back, and moves
  focus from the search box to bring what lay under the fold into view. Its
  second case, "leaves n and ? to the page while the account has the
  single-key shortcuts off, stands the '?' hint down, and still opens the
  palette on Ctrl+K", runs with the switch off.
  `delete-undo.smoke.spec.ts` "brings the row back by Ctrl+Z pressed from the
  list, with no focus set by script", and `add-entrypoints.smoke.spec.ts`
  audits the header with the hint at 1440 px.

## Known gaps

- **None is rebindable.** `n` and `?` can be turned off, which is what WCAG
  2.1.4 asks of a single-key shortcut; no key can be moved to another.
- **The switch made on another device** reaches this one at its next profile
  read: `AuthService` reads the profile with one `getDoc` as a session starts
  (`getOrCreateUser`) and holds no live listener on it.
- **Safari's own `Cmd+Z` outside a field**, which reopens a closed tab, is
  left to Safari when no delete waits, since the chord is claimed only when a
  delete comes back.
- **The keys are keyboard-only.** On a touch screen the header's palette
  button is the way in, and the bottom nav's Add menu the touch path to the
  add form.
- **The palette finds destinations, not content** — no transactions, categories
  or stored searches. Smart Search is a separate surface with no hotkey.
- **The hint is per device.** Another browser, or this one after its storage
  is cleared, shows it again, though the account has seen it.
- **The hint returns after a lock where storage refuses writes.** The lock
  screen is outside the shell, so unlocking mounts a new header, which reads
  no dismissal. Only storage that answers reads and refuses writes, which a
  desktop browser does with its quota full, reaches this.
- **`PALETTE_ONLY_ITEMS` is still maintained by hand**, but no longer
  silently: `nav-items.spec.ts` compares `NAV_ITEMS` and `PALETTE_ONLY_ITEMS`
  against `app.routes.ts` in both directions, so a loadable route with no
  entry fails the suite, and so does an entry naming a route that no longer
  exists. `login` and `lock` are named exemptions — both are guarded and
  unreachable while the palette exists
  ([ADR 0145](ADR/0145-a-class-found-by-reading-becomes-a-gate.md)).
