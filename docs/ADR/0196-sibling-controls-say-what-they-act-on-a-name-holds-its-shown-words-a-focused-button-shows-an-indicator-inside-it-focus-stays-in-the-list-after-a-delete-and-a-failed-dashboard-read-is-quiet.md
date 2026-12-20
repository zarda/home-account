# 196. Sibling controls say what they act on, a name holds its shown words, a focused button shows an indicator inside it, focus stays in the list after a delete, and a failed dashboard read is quiet

**Status:** Accepted, implemented · **Date:** 2026-11-19 · **Issues:** #546

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../dashboard.md](../dashboard.md),
[../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md),
[../translation-lens.md](../translation-lens.md),
[../household.md](../household.md), [../goals.md](../goals.md),
[../splits.md](../splits.md), [../period-totals.md](../period-totals.md),
[../receipt-quota.md](../receipt-quota.md),
[../performance.md](../performance.md), [../shortcuts.md](../shortcuts.md),
[../locale-formatting.md](../locale-formatting.md),
[../ui-overflow.md](../ui-overflow.md) and [../e2e.md](../e2e.md).

#546 gathered what the third and fourth browser runs of
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)
met outside its issues and left under its Known gaps: controls of one
template that share one bare key as their whole name, two review-card buttons
whose names do not hold the words they show, two filter boxes named by their
placeholders alone, a keyboard-focused icon button marked by a 12% tint and
nothing else, focus dropped to the page after a confirmed delete, five
dashboard reads with no error path, and a receipt sweep that asks storage for
slots already emptied. This record gives each of those controls a name of its
own, draws Material's focus indicator inside every Material button, hands
focus to the row now in a deleted row's place, ends a failed dashboard read
without a word to the global handler, and sweeps only the slots that still
hold an image.

Three changes go past the issue's words: the AI page's key fields, links,
test buttons and model selects name their provider; the save-search box shows
a caption that says what it is for; and the focus indicator reaches every kind
of Material button, not icon buttons alone. The first browser run met four
more defects of the same kinds: two clears both named *Forget all*, a pair of
calendar buttons both named *Open calendar* (two more pairs were found beside
it), a period chip's clear named *Close*, and a toggle group with no name
(seven more were found beside it). They are fixed here, and `icon-labels:check`
gains a tenth rule for the last. The UX audit's findings on the filter panel,
the transaction list, the dashboard's links, the header and the AI page are
recorded here too.

Closes five gaps of [0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
the sibling controls that share one bare key as their whole name, Split in tc
and Merge into… in en not named by the words they show, the filter panel's
two text boxes named by their placeholders alone, the keyboard-focused icon
button marked only by Material's state layer, and the five dashboard reads
with no error path.

Narrows one more of 0187's, *Focus can still fall past a menu*: a confirmed
Delete no longer drops focus once its row leaves the list. The datepickers
opened from a menu's entry still give focus back to the detached entry.

Applies [0007](0007-transactional-receipt-edits.md) to the three receipt
sweeps: storage deletes stay first, and a clear removes what existed when it
was asked for. Works beside
[0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
whose deferred delete takes a confirmed row out of the list at once, which is
when this record's hand-off runs.

## Context

**Siblings.** The sixth rule of `icon-labels:check` reads controls stamped once
per item. A control rendered once can share its whole name with another of its
own template, and no rule read that. A scan can offer a currency and a
position at once, and the transaction form's two offers each had a dismiss
beside them, both *Close* (`common.close`), beside the form dialog's own
*Close*. Each of the AI page's three provider cards held a remove for its key,
all three *Remove* (`common.remove`), under fields all labelled
`settings.apiKey`. A screen reader moving between them heard one name again
and nothing that said which offer it closed or which key it removed. A scan of
one template for two controls under one key cannot tell controls shown
together from the arms of an `@if` that never show at once.

The AI page's cards were alike in more than their removes. Each card's key
field read *API Key*, its link *Get API Key* and its button *Test Key*, the
same words on every card, and the two cards that hold a model select both read
*Model*.

**Shown words.** A speech-input user says the words a control shows, and
reaches it only if its name holds them (WCAG 2.5.3). The review card's merge
trigger showed *Merge into…* in en while its name read *Merge
{{description}} into another row*; its split trigger showed *分割* in tc while
its name said *將「{{description}}」分成兩列*. Axe's
`label-content-name-mismatch` cannot gate this in Karma, as 0187 found: it is
experimental and off, and forced on it reads an icon's ligature as visible
text.

**The filter boxes.** The search box was named by its placeholder alone,
*Search transactions...*, whose words go once the box holds a query. The
save-search box was named by its placeholder too, *Name this search...*, and
it opens holding the query as the name it offers, selected, so its
placeholder, the only words that said what the box is for, showed only once
the box was emptied.

**A focused button.** Material's icon button sets `outline: none`, which wins
over the app's `:focus-visible` outline, and the focus indicator Material
draws, which every Material button already carries as a hidden `::before`, was
not turned on. A keyboard-focused icon button showed a 12% tint and no
outline, across the app. No one outline colour and offset reads 3:1 on every
surface an icon button sits on: the app's `--color-primary` outline scored
2.60:1 round the clear button on the dark period chip, and 1.09:1 inside the
filled picker button.

**A confirmed delete.** The confirm gave focus back to the row's menu button,
or to its swipe drawer's Delete, and the row's leaving took that control with
it, so focus fell to the page. The issue's fallback, the list's heading, does
not exist, and the select toggle shows only for an account in a household.

**The dashboard's reads.** `DashboardComponent` subscribed to `getBudgets()`,
`getGoals()` and `loadCategories()` with nothing to take an error, and to the
recent rows and the upcoming window with a `next` callback alone. RxJS rethrew
a failing listener from a timer in the Angular zone, where AngularFire runs
every listener callback, so it reached `GlobalErrorHandler`: a console error
per read and the *Error* snackbar, which the handler shows at most once every
ten seconds. Deleting the site's IndexedDB under a signed-in page makes
Firestore terminate and fails every live listener with *Firestore shutting
down*, so five errors were logged under one snackbar.

**The receipt sweep.** Deleting a transaction, wiping the account's
transactions and removing every receipt of a transaction each asked storage
for every slot of the receipt array, gaps included. An image removed earlier
had taken its object with it, so storage answered not-found for its slot and
the console logged an error. `deleteReceiptSlots` counts not-found as
deleted.

## Decision

### Two dismissals and three removes say what they act on

The form's two dismissals read keys of their own,
`transactions.dismissCurrencySuggestion` and
`transactions.dismissPositionSuggestion`: *Dismiss the currency suggestion*
and *Dismiss the location suggestion*, ja *通貨の提案を閉じる* and
*場所の提案を閉じる*, tc *關閉貨幣建議* and *關閉地點建議*. The position offer sits
under the form's location field, and en names it by that word. The dialog's
own *Close* keeps its word, so the form's three close buttons read apart when
all of them show. `.suggestion-dismiss` keeps its class.

Each of the AI page's removes reads one key with a slot,
`settings.removeApiKey`, *Remove the {{provider}} API key*, filled with the
provider's short name. The page keeps that short name beside the full one in
`allProviders` and reads it through `providerName`.

### The AI page names each provider

- **The key fields** read `settings.apiKeyFor`, *{{provider}} API key*, with
  the short name: *Gemini API key*, ja *Gemini APIキー*. The full names would
  be cut by Material's label ellipsis at 320px: a mutant with them read a
  field of 190px at rest against labels of 192 to 231px in en, ja and tc.
- **The *Get API Key* links and *Test Key* buttons** keep the words they show,
  which the overflow spec pins, and carry an `aria-label` that holds those
  words and adds the provider: `settings.getApiKeyFor`, *Get API Key for
  {{provider}}*, and `settings.testApiKeyFor`, *Test Key for {{provider}}*.
  The test button's name is bound while it is idle too, not only while its
  spinner shows, so the case that pinned no name on an idle button now pins
  the name. tc reads *測試金鑰：{{provider}}*, as *檢視交易：「…」* is built,
  since *測試 Gemini 金鑰* would not hold the shown *測試金鑰* whole.
- **The two model selects** read `settings.modelFor`, *{{provider}} model*,
  ja *{{provider}} モデル*, spaced as the key field on the same card is.
- `settings.apiKey` and `settings.modelLabel` leave the three catalogs with
  their last readers.

### A ninth rule: two controls that can show together do not share a bare key

`icon-labels:check` gains a rule. Two controls of one template, each named by
an `aria-label` that is one key with no parameters (a ternary's either branch
counting as its key), fail when both can render at once.

- **Blocks keep controls apart.** Each `@if`, `@else if` and `@else` is an arm
  of one chain, and each `@case` and `@default` an arm of its switch
  (`armOf`). An `@else` takes its chain from the arm the same run of text
  closed last, which Angular puts just before it. The template walk hands each
  element its arm ancestry, and two controls never render at once when, at the
  deepest chain both sit in, they sit in different arms (`exclusiveArms`). So
  the two arms of an `@if…@else` may share a name and two independent `@if`s
  may not.
- **The cases of a switch on the nearest `@for`'s own item are no arms**: each
  item renders its own case, so two cards show two of them at once. An
  `@defer` and the blocks after it, and an `@for` and its `@empty`, are read as
  rendering together.
- **Only what the sixth rule leaves.** A control stamped once per item, or
  reached by two cases of one held-apart switch, is the sixth rule's and is
  reported there, once (`readPerItem`). The sixth rule's tally counts each
  of a ternary's keys on its own, so a plain key in one case of a switch on
  the `@for`'s own item and a ternary holding it in another are its, both
  reported there; the ninth no longer reports that shape in one template.
- **Only a control named by its `aria-label`.** Two controls named by their
  own text read the words a sighted user sees too.
- **A datepicker's toggle is a control by its tag**, as a button is, for
  this rule and the sixth. `mat-datepicker-toggle` carries no role, and its
  `aria-label` input names the button it renders, so a bare key there is
  that button's whole name: a pair of calendar toggles back on one bare key
  fails. A control's literal `role` is read in single or double quotes.
- **One template.** Which templates share a page is decided at run time.

The rule has no freeze list; every hit was fixed. Run over the tree before the
fixes, it hit exactly the five controls #546 lists. Today it reads 35 controls
rendered once and named by a bare key, and none shares a key with a control
that can show beside it. Its self-test runs it as the run does, across
templates with the sixth rule's verdict handed on, and nine mutants of the
rule (an `@else` not handed its chain, the case arms dropped, the shallowest
shared chain taken, a ternary not split, the per-item controls not left out,
text-named controls read too, among them) each failed it. The text it prints
under a hit says that only the cases of a switch that is not on its `@for`'s
own item keep two controls apart, and why the others do not.

### A name holds the words its control shows

A name **contains** the words its control shows, whole, both read without
regard to case in the reader's locale (`holdsShownWords`, in
`core/services/testing/axe.ts`). It need not open with them. The words must
stand as words in the name, with no letter or digit beside them: *Edit*
inside *Credit card* or *Add* inside *Address* is not held, since a voice
user saying the shown word would not reach the control. Beside a Han or
kana character the edge is not read, since Japanese and Chinese put no
space between words. The review card's cases leave the icon's ligature out
of the shown words and fold a trailing ellipsis away.

- **Merge** shows *Merge…* in en, as ja *結合…* and tc *合併…* already did, and
  its name is unchanged: *Merge {{description}} into another row* holds
  *Merge*.
- **Split** in tc is named *將「{{description}}」分割成兩列*, which holds the
  shown *分割* and follows the 將… order of Merge's
  *將「{{description}}」合併到其他列*; it first read
  *分割「{{description}}」成兩列*, a word-for-word order beside Merge's.
  `QUOTES_A_REAL_DESCRIPTION` is unchanged.
- The describe *a row action's name holds the words it shows* in
  `transaction-preview-table.component.spec.ts` holds Split, Merge and Remove
  on a titled row, and Split and Remove on a blank one, which is offered no
  Merge, in en, ja and tc. Red before the fix it read
  `"Merge Coffee Shop into another row" holds "Merge into"` and
  `"將「Coffee Shop」分成兩列" holds "分割"` false, on both rows; ja passed.

### The search box is named, and the save box shows a caption

**The search box** carries an `aria-label` in its placeholder's own words
without the ellipsis, `transactions.searchBoxLabel`: *Search transactions*,
ja *取引を検索*, tc *搜尋交易*. The placeholder stays. A case removes the
placeholder and still reads the name, in all three languages.

**The save-search box** gets a caption inside its pill, stacked above the box:
a real `<label for>` reading `transactions.saveNameLabel`, *Name for this
search*, ja *この検索の名前*, tc *此搜尋的名稱*. The box's id comes from a
counter, so each panel's label names its own box. The caption is the panel's
muted hint text, `--text-muted` at `--text-xs`, and it wraps rather than being
cut. It shows whenever the box does, holding the query or emptied, and it is
the box's name. The placeholder goes, and `transactions.searchLabelPlaceholder`
leaves the three catalogs. The pill's padding is written as block and inline
padding, 12px at the start beside the caption and 4px at the end beside Save
and Cancel, so it follows the reading direction. The pill grows from 48 to
60px (8px of padding, an 18px caption, a 2px gap and a 24px box); at a
336px host in Karma the pill is 312 × 60, the caption whole and Save and
Cancel 40 × 40 inside it. The caption reads AA on the pill in all four
palettes. A mutation that faded and clipped the caption failed four cases:
the 336px case in en, ja and tc (scroll widths 126, 84 and 72 against 40)
and the plain palette's AA, at 2.75.

### A focused Material button shows an indicator inside it

Every Material button, of every kind, shows Material's own focus indicator,
a solid line in the button's own text colour, inside the button:

```scss
.mat-mdc-button-base {
  --mat-focus-indicator-display: block;
  --mat-focus-indicator-border-color: currentColor;
  --mat-focus-indicator-border-width: 2px;
}
```

- **3px under high contrast**, on `.high-contrast .mat-mdc-button-base`.
- **The text colour**, because it is what the button's label or glyph already
  reads in against what the button sits on, so the indicator reads wherever
  the button does.
- **Inside.** Material draws the line a few px past the edge of a flat,
  raised, stroked or tonal button and the FAB, where the label's colour meets
  the page rather than the fill (a flat button's white label on a white card
  is 1:1), and where a parent that clips its overflow cuts it off. A
  `margin: 0` on each kind's `.mat-focus-indicator::before` at (0,3,1)
  outranks Material's own (0,2,1). The FAB's line follows the FAB's corner,
  and the mini FAB's its own smaller one. Text and icon buttons already draw
  it inside.
- **An icon button's 12% focus state layer goes**
  (`--mat-icon-button-focus-state-layer-opacity: 0`): it tints the fill under
  the indicator, and took a pinned history pin on dark `--surface-muted` from
  3.99:1 to 2.86:1.
- **The app's outline gives way** on a focused Material button through
  `.mat-mdc-button-base:focus-visible { outline: none }` at (0,2,0), over the
  app's own `:focus-visible` at (0,1,0), whichever stylesheet reaches the page
  first; the app and Karma load the sheets in opposite orders. The rule sits
  under `@media (forced-colors: none)`, so forced-colours mode keeps the
  outline Material draws there.
- **A held button**, disabled but kept focusable so a keyboard user reaches it
  and the hint that says why it is held, draws its line in
  `--mat-sys-on-surface-variant`. In its 38% label colour the line scored
  2.2:1 to 2.7:1. The rule names both `.mat-mdc-button-disabled` and
  `.mat-mdc-button-disabled-interactive`, since Material sets the second
  whether or not the button is held.
- **A framed control shows one outline.** The frame mixin in
  `src/theme/_a11y.scss`, which draws the upload area's outline round the zone
  while Browse holds focus, now also hides the indicator of the control it
  frames, so Browse shows one outline, not two.

Chips, menu items, tabs, switches, checkboxes, radios and button toggles keep
their own focus look, and hand-rolled controls keep the app's outline.

`src/app/focus-indicator.spec.ts` reads the rules from the stylesheet (the
three tokens, the 3px width, the icon button's state layer, the outline
cleared outside forced colours alone, each kind's margin and the FAB's and
mini FAB's corners outranking Material's own) and measures the rendered
indicator through `readIndicator` and `expectIndicatorInEveryPalette` in
`core/services/testing/focus-indicator.ts`, in all four palettes, with
Material's focus state layer laid under it. `readIndicator` names each
ancestor that cuts the indicator off (`clippedBy`): one whose overflow is not
visible, or that contains its paint, when its padding box does not hold the
indicator, and one with a clip-path when its border box does not; a
clip-path's own shape is not read. The describe *what readIndicator reads*
puts a 100px stroked button in a 96px box that cuts it each of the three
ways and expects the box named, and in a roomy box that clips its overflow
and expects nothing named. The reading leaves Material's
`cdk-keyboard-focused` class as it found it, so a button a case had
keyboard-focused still shows its focus state after it. The filters' spec
measures Save and Cancel on the save-search pill and each suggestion's remove
on their real template, and the answer history's spec an open row's pinned
pin. Measured in Karma, plain and dark, high contrast equal to its scheme: an
icon button on a card 9.33 and 12.92, on the page 8.56 and 14.52, on the save
pill 8.48 and 10.67, in a field's suffix and in the suggestions 9.33 and
12.92, the pinned pin 6.24 and 3.99, the period chip's clear 8.34 and 6.96,
the filled picker button 6.29 and 5.95, a dialog header's close 8.87 and
14.36; on their own fill, flat 4.97 and 6.32, text 5.45 and 7.50, stroked
5.45 and 7.50, raised 5.18 and 8.58, the FAB 5.96 and 5.50. Without the
margin rules the flat case falls to 1.00 (1.27 in dark); without the
state-layer rule the pinned pin in dark reads 2.86. A copy of the outline
rule under another query fails:
`Unexpected $[0] = 'screen: .mat-mdc-button-base:focus-visible { outline: none; }'`.

### Focus stays in the list after a confirmed delete

Once a confirmed delete's row leaves, focus goes to the menu button of the row
now in its place, else of the row before it, else to the empty state's
button, and only if focus fell to the document. The chain names both views'
menu buttons for each row, `.action-btn` in the desktop table and
`.row-menu-btn` in the phone list, since only one view renders and which one
can change while the confirm is open, then `app-empty-state button`. It goes
through `focusWhenRendered` with `onlyIfDropped`, so focus the reader has
moved meanwhile stays where it is.

- **The list follows the row.** A confirm that closes on Delete arms
  `deletedRow`, `{ id, index }`. The index is read again as the confirm
  closes, so rows loaded above the row, or trimmed from above it, while the
  confirm was open move its place; the index read as the confirm opened
  stands only for a row that went while it was open. The page hides the row
  in the same task as the confirm closes, so the index read then is the one
  the hand-off uses; a row still listed after that is followed, its index
  kept current. An effect on the sorted rows hands focus on once the id has
  gone, and disarms.
- **The row leaves at once.** The page hides a confirmed row while its delete
  waits out the Undo window
  ([0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)),
  so the hand-off runs as the confirm is answered, not after a refresh.
- **A list still loading waits.** If the row's leaving leaves no row and no
  empty state, the list is still loading past a filter only the loaded rows
  are matched against; the arm stays, and the hand-off runs on the next change
  that brings a row or the empty state.
- **The swipe door lands where a menu does.** The drawer shuts as its Delete
  is pressed, which hides that button and moves it off-canvas, so a confirm
  the drawer opened, cancelled or not, gives focus to the row's
  `.row-menu-btn` (`restoreFocus` with the row's two menu-button selectors,
  read as the confirm closes).
- **A row that comes back** (its Undo, or a delete that failed) is followed no
  more; the page tells the list (`deleteUndone`, `deleteFailed`), which
  scrolls to it and offers focus to its menu button, or on a phone while
  rows are being chosen to its checkbox (0197).

The describe *focus after a dialog a row menu opened* in
`transaction-list.component.spec.ts` deletes from the desktop menu, the
phone's menu and the swipe drawer. Red before the fix, 12 cases failed, each
`Expected <body>...</body> to be <button ...>`. Each door also loads a row
above the row, and trims one from above it, while its confirm is open, with
the row hidden as the confirm closes, as the page does, and finds focus on
the row that followed it; with the place read only as the confirm opened,
focus went to the row before it or to the one after the next. The emulator
smoke `delete-undo.smoke.spec.ts` deletes by keyboard through the real menu
and confirm; with the hand-off made to prefer the row before, it read
`Timed out waiting for: focus on the menu button of the row now in the place of the one deleted; found focus on button…row-menu-btn… in row <newer>`.

### A failed dashboard read is quiet and touches nothing

Each of the five reads takes an error callback, `readStopped(read)` in
`dashboard.component.ts`. It returns without a word on `aborted`, which is
Firestore shutting down, and on a refusal (`isRefused`, `permission-denied`),
which is what an open listener hears when the account signs out under it.
Anything else logs one warning, `[Dashboard] The <read> read stopped; the page
keeps what it last showed:` with the error.

*Amended by
[0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
`readStopped` is `listenerStopped(owner, read)` in `firebase-error.utils.ts`
now, and the category, goal, saved-search, stored-answer, snapshot and rules
streams call it at their source; on the dashboard only budgets and recent
transactions keep a callback.*

Nothing else is touched. Every card keeps what it last showed, and no new copy
is shown. `upcomingArrived` is left as it was, so a pending `?bill` link is not
answered "absent" from a window that never emitted; a link followed after a
read that had painted and then failed is still asked of the window the card
shows.

The describe *a live read that fails* in `dashboard.component.spec.ts` holds
each read with `unavailable`, `aborted` and `permission-denied`, delivered
inside the Angular zone as AngularFire delivers them. A macrotask later nothing
reached `NgZone.onError`, the `ErrorHandler` double or `console.error`, and
the card's last value is still shown. Before the fix every case failed on
`NgZone.onError: Expected $.length = 1 to equal 0`. With the upcoming window
marked as arrived on a failure, the bill cases read
`the card is asked: Expected 'r2' to be null`.

### The receipt sweep asks only for slots that hold an image

`removeAllReceipts`, `deleteTransaction` and `wipeTransactions` hand
`deleteReceiptSlots` the slots of `receiptImageSlots(transaction)`, the slots
that held an image when the row was read, rather than every slot of the
array. `removeAllReceipts` tombstones only the slots it swept, with no span:
each comes from the array read for the sweep. Another device can append past
the array seen at read time or, once its own removal has truncated trailing
tombstones, into a slot that was empty then; either way that image is neither
swept nor tombstoned, and it survives the clear with its object.

The cases *sweeps every slot still holding an image and clears the receipt
fields* and *sweeps only the slots of a multi-image transaction that still
hold an image, gaps skipped* expect slots 0 and 2 once slot 1 was emptied; red
before the fix, `Expected $[2].length = 3 to equal 2`. A wipe case, *skips a
receipt slot whose image was removed before the wipe*, and a racer case,
*leaves an image another device appended into a slot that was empty at read
time*, sit beside them. The emulator smoke *deletes every stored object when
the transaction is deleted* pins the sweep to slots 0 and 2 and still finds
every object gone.

### The memory clears and the calendar pairs are named apart

The first run met two more sets of siblings.

- **The AI page's two *Forget all*.** The remembered-categories card and the
  remembered-tags card each end in a clear, and both read *Forget all* in en
  and tc. Each now carries a bound `aria-label` of its own,
  `aiPage.categoryMemoryClearLabel` and `aiPage.tagMemoryClearLabel`, *Forget
  all remembered categories* and *Forget all remembered tags*, which holds the
  words it shows and names the memory; the name is bound while the button is
  disabled too, and the shown words do not change. Before, both were named
  by their own text, the shape the ninth rule leaves out, so no gate had
  caught them.
- **Calendar buttons in pairs.** The filters' From and To each end in a
  calendar button, and both took the calendar's shared *Open calendar*. The
  recurring rule's Start and End date, shown together once the rule has an end
  date, and the household budget's start and end dates, always shown together,
  had the same pair. All six toggles read one key with a slot,
  `datepicker.openCalendarFor`, *Open calendar: {{field}}*, filled with the
  field's own label: *Open calendar: From*, ja *カレンダーを開く：開始*, tc
  *開啟日曆：從*. The name goes through the toggle's `aria-label` input, which
  Material hands to its inner button in place of the shared label; every
  other date field of the app stands alone and keeps *Open calendar*. The
  filters first read two keys of their own and moved onto the slotted one
  afterwards, with the same words in all three languages. No gate had read
  the pair: the toggle was no control to the ninth rule, by tag or by role.
  It is one by its tag now, for the ninth rule and the sixth, and the
  self-test holds the filters' pair under one bare key, which fails, and
  named by their field, which passes.

### The period chip's clear says what it clears, and hands focus on

A chosen month or year shows as a chip on the dashboard, the household
overview and Reports. Its button was named *Close*, though it closes nothing:
it clears the period and returns to the quick ranges. It reads
`dashboard.clearPeriod`, *Clear {{period}}*, filled with the chip's own words:
*Clear Oct 2026*, ja *2026年10月をクリア*, tc *清除 2026年10月*.

The chip and its button leave with the period, so focus on the button fell to
the page. A clear that held focus now hands it, once the render has checked
it, to the quick range the period returns to, *This Month*; a clear made while
focus is elsewhere leaves focus there.

### A single-choice group has a name, and a tenth rule holds it

A `mat-button-toggle-group` that is not `multiple` renders `role="radiogroup"`
on its host, and a screen reader entering one says the group's name before
its first choice. The category manager's Expenses / Income group had none. It
reads `settings.categoryType`, *Category type*. Seven more single-choice
groups had none either, and each now carries a name from the catalogs, none of
them beside a visible label: the transaction form's, the recurring rule's and
the category breakdown's type (`transactions.type`, *Type*, the word the
filters already label that choice with), the goal form's kind
(`goal.kindLabel`, *Goal type*), the contribution's direction
(`goal.directionLabel`, *Add or take back*), the forecast's horizon
(`reports.forecastPeriod`, *Forecast period*) and the period selector's quick
ranges (`dashboard.period`, *Period*). The period selector's key is new
because tc's `settings.period` is *週期*, a recurrence cycle, not a span of
time.

The tenth rule of `icon-labels:check`: a single-select toggle group, a
`mat-radio-group` and any element with a literal `role="radiogroup"`, the
role in single or double quotes, carry
`aria-label` or `aria-labelledby`, in any spelling, with a value that is not
blank (`readGroups`, `scanUnnamedGroups`). A `multiple` group renders
`role="group"` and is not read. It reads 12 groups today, all named, and its
hint quotes the category manager's binding as its model. With the category
manager's name taken off, the gate fails at that template.

### Targets and layouts the audit found on these screens

- **The dashboard's two *View All* links** are 40px tall
  (`min-height: 40px` on `.view-all-link`), their words centred where they
  were; the header row was already that tall for the card's menu.
- **The shortcuts hint's dismiss** in the header is a 40px button, with still
  no 48px touch span spilling past the hint.
- **The filter panel's *Clear all*** keeps the 40px floor, its words centred,
  and the panel's 12px padding still holds its focus outline inside the
  clipping container.
- **The phone's period totals** never start a wrapped line with a dot. Each
  part leads with its dot, the parts' start margin puts the dot of whichever
  part starts a line outside the line's box, and the line's
  `clip-path: inset(-24px -6px)` cuts it. The clip stands 6px out at either
  end, so an action that starts or ends a line keeps its whole focus outline,
  and 24px out above and below, so the actions' 40px tap targets stay whole.
- **The AI page's *Recommended* chip** stands in the Gemini card's header row:
  at the row's end, level with the avatar, where the title and the chip fit,
  and on a line of its own where they do not. The title block is capped at the
  room beside Material's 40px avatar, so the row breaks before the chip and
  never before the title. The chip ends at the header's padding, and the
  file's direction ratchet drops by the right offset it no longer sets. The
  row keeps Material's own alignment, so each provider's avatar stands at the
  top of its header beside its title's first line; only the chip is centred
  in its row.

## What was rejected

- **One outline for every button, in one colour, outside or inside.** No
  colour and offset read 3:1 on every surface: outside, 2.60:1 on the dark
  period chip; inside, 1.09:1 in the filled picker button.
- **Material's indicator where Material draws it.** Outside a filled or
  outlined button the label's colour scores about 1.0:1 against the page, and
  an `overflow: hidden` parent cuts it off.
- **The indicator on icon buttons alone**, as #546 asks. Text, flat, stroked
  and raised buttons and the FAB would have kept the app's outline, a second
  focus look beside the first.
- **Full provider names in the AI page's field labels.** Material's label
  ellipsis cuts them at 320px.
- **Names that open with their shown words.** "Opens with" would force an
  unnatural Japanese name, whose verb ends the sentence.
- **A naive sibling rule**, two controls of one template under one key. It
  cannot tell the arms of one `@if…@else` from two independent `@if`s; the
  rule reads the arm ancestry instead.
- **A Material outlined field for the save box.** It would be a second look
  beside the search pill it opens from.
- **A label for the save box that only a screen reader reads.** The box was
  first named by an off-screen label; a sighted reader still saw nothing that
  said what the box was for while it held the query, so that label became the
  caption.
- **Storing the control that held focus in the delete's arm.** It always
  leaves with the row, and the view can change while the confirm is open, so
  both views' menu buttons are named instead.
- **The drawer's own Delete as the swipe door's landing.** It is shut by then,
  `tabindex="-1"` and `aria-hidden`.
- **A list heading or the select toggle as a fallback.** The list has no
  heading, and the toggle shows only in a household.
- **Clearing a card, or answering a bill link, when a read fails.** The card
  keeps what it last showed, with no state change and no new copy; marking the
  upcoming window as arrived would answer a waiting link "absent" for every
  rule.
- **An emulator case for the dashboard shutdown.** A shutdown in the smoke
  would break the app every later case shares.
  *Corrected by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  a case that owns its app shuts that app's Firestore down and no other, as
  `dashboard-shutdown.smoke.spec.ts` and `goal.service.smoke.spec.ts` do.*
- **Reusing `settings.period` for the period selector's group.** In tc it is
  a recurrence cycle.

## Consequences

- A screen reader hears *Dismiss the currency suggestion*, *Dismiss the
  location suggestion* and *Close* on the form, and a remove, a field, a link
  and a test button per provider on the AI page, and a model select on the
  two cards that hold one, each apart.
- A speech-input user saying *Merge* in en or *分割* in tc reaches the review
  card's button. en shows *Merge…* where it showed *Merge into…*.
- The search box keeps its name while it holds a query. The save box shows
  what it is for while it holds one, and its pill is 60px tall where it was
  48.
- A keyboard user sees a 2px line, 3px under high contrast, inside every
  focused Material button, in the button's own text colour. Icon buttons lose
  their 12% focus tint, and no Material button shows the app's outline outside
  forced colours.
- After a confirmed delete from any of the list's three doors, focus is on the
  menu button of the row now in its place.
- Clearing the period chip by keyboard puts focus on *This Month*.
- Eight more single-choice groups announce what they choose.
- A dashboard read that fails leaves the card as it was and logs one
  `[Dashboard]` warning, or nothing for a shutdown or a refusal; the *Error*
  snackbar no longer shows for it. The dashboard shutdown has no emulator
  surface: a shutdown in the smoke would break the app every later case
  shares, so the unit cases hold it, and both browser runs read it, the
  first as its last step and the second with a reload after it (Run 2).
  *Corrected by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  the shutdown has an emulator case, `dashboard-shutdown.smoke.spec.ts`, and
  the period reads keep their figures through it.*
- A delete, a wipe or a clear asks storage for no slot whose image was removed
  before, so the not-found line for such a slot is gone. A row that holds a
  receipt count but no URL, which is inconsistent data, used to be swept at
  slot 0 and now sends an empty slot list, since no URL names an object there.
- `icon-labels:check` gains its ninth and tenth rules; its self-test passes
  336 cases today. The eighth rule's account of what it cannot see no longer
  cites the AI page's test buttons, which are named in both states now.
- New catalog keys, in en, ja and tc: the two dismissals, the four AI page
  keys with a provider slot and `settings.modelFor`, `searchBoxLabel`,
  `saveNameLabel`, the two memory clears, `datepicker.openCalendarFor`,
  `dashboard.clearPeriod` and five group names. `settings.apiKey`,
  `settings.modelLabel` and `transactions.searchLabelPlaceholder` leave them.

## What the browser runs found

### Run 1, on 19 November 2026

The UX audit walked the touched screens first, on 18 November, against the
local emulators, the app served from this branch's checkout on port 4300 with
the bundle naming `demo-home-account` alone, signed in as Alex, at 1024 and
320px in the light scheme, with the pane hidden. The run proper, journeys 121
to 124 ([../e2e.md](../e2e.md)), drove the same set-up on 19 November with
every change for #546 in, signed in through a session record written into the
page, emulators only. The pane emulated 1024×768 in an 800×600 view and
painted about four frames a second, so every read followed a flush and
finished animations; anything `:focus-visible` was reached by real keys, and
the swipe door by the pane's own drag. It read en, ja and tc, light and then
dark through Settings' Theme control, 375px dark and 320px light. Journeys 121
and 123 hold this record's parts.

- **Siblings and the AI page.** With both offers set on the form's state, its
  three closes read *Dismiss the currency suggestion*, *Dismiss the location
  suggestion* and *Close*; ja *通貨の提案を閉じる* / *場所の提案を閉じる* /
  *閉じる*; tc *關閉貨幣建議* / *關閉地點建議* / *關閉*. On `/ai`, with three
  keys set in the page's state (no blur, no press), each field read *Gemini
  API key* or its provider's short name the same way, each remove *Remove the
  … API key*, each link *Get API Key for …* and each test button *Test Key for
  …*, the provider filled in; ja and tc held their shown words. The floating
  labels were whole at 320px in en, ja and tc.
- **Split, Merge… and Remove.** On a two-row CSV's review card, every name held
  its shown words, the ellipsis folded, and its row, in three languages; the
  two rows read apart; en's Merge showed *Merge…*.
- **The filter boxes.** The search box was named *Search transactions* with
  and without its placeholder (ja *取引を検索*, tc *搜尋交易*). The save box was
  named by its real label, *Name for this search* (ja *この検索の名前*, tc
  *此搜尋的名稱*), 12px, shown while the box held *Parking*; Save and Cancel
  40 × 40. The caption read on its pill 6.87 plain, 9.37 high contrast, 5.84
  dark and 11.12 dark high contrast. At a 280px host the caption was whole at
  152px, the pill 256 × 60, Save and Cancel 40 × 40 inside it.
- **The focus indicator, on eleven kinds of button.** Each was read after a
  real Tab or Shift+Tab, `:focus-visible` true: Material's indicator, display
  block, 2px (3px in both high-contrast palettes), margin 0, in the button's
  text colour, the app's outline none. Against what it is drawn over, plain /
  high contrast / dark / dark high contrast: the desktop row menu 8.87 / 8.87
  / 14.36 / 14.36; the FAB 5.97 / 5.97 / 5.52 / 5.52, on its 16px corner; the
  text button Select 5.02 / 5.02 / 8.71 / 8.71; Save search in the pill 8.48
  / 8.48 / 10.67 / 10.67; the period chip's clear 8.34 / 8.34 / 6.96 / 6.96;
  the month picker with a month chosen 6.29 / 6.29 / 5.95 / 5.95; the receipt
  viewer's header close 8.87 / 8.87 / 14.36 / 14.36 and its footer Close 5.19
  / 5.19 / 8.57 / 8.57; the flat Add Goal 4.95 / 4.95 / 6.29 / 6.29; the
  stroked Contribute 4.94 / 4.94 / 7.77 / 7.77; a pressed history pin 6.30 /
  6.30 / 5.43 / 5.43.
- **Focus after a delete, from three doors.** From the desktop menu by
  keyboard (Enter on the menu button, End, Enter, Tab, Enter), the confirm
  read *Are you sure you want to delete "e2e two images"?*; the row left at
  once, 15 rows to 14, and focus was on the menu button of the row now at
  index 1, `:focus-visible`. From the phone's menu at 375px, dark, the row
  left at once, 13 to 12, the totals went from $2,550.98 to $2,538.98, and
  focus was on the menu button of the row now at index 1. The swipe door, a
  drag of the pane's pointer from 234 to 84, opened the drawer (Edit and
  Delete 72 × 83, named with the row); Delete and the confirm left the row and
  put focus on the `.row-menu-btn` of the row now at index 0. Undo from each
  door is [0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)'s.
- **The receipt sweep.** A row of three images had its middle one removed
  through the receipt manager (`receiptUrls` `[url, '', url]`, `receiptCount`
  2) and was deleted. Once the delete was real, Storage received two
  requests, `DELETE …/receipts/<id>` and `DELETE …/receipts/<id>_2`, none for
  slot 1, and no object was left.
- **The dashboard shutdown, the run's last step.** With `/dashboard` open as
  Alex, the origin's IndexedDB was deleted. Firestore terminated with the
  SDK's own warnings; the app logged `[OfflineQueue] Closing so a newer
  version can open` and `RowSharing`'s line that the account's households were
  not read. No `[GlobalErrorHandler]` line, no error-level console line, no
  window error or unhandled rejection and no *Error* notice followed; the
  cards kept what they showed, and the session stayed, since it lives in
  `localStorage`.
- **Contrast and the sweep.** In dark, a contrast sweep of every text node
  against its composited background, shown to fail on a planted line at 2.72,
  found nothing under its bar on `/transactions` with the filters open, on
  `/ai` or on the dashboard. At 375px dark, `/dashboard` and `/ai` scrolled
  nothing sideways and held no unnamed control, no text under AA and no target
  under 24px.

**The audit's findings, re-walked.** They were read again at 320px light,
375px dark, 1024px in both schemes and in ja and tc at 320px.

- **The dashboard's *View All* links** were 68 × 21 on 18 November, under the
  24px minimum; they read 68 × 40 at 1024 and at 320px. Fixed by `fix: Recent
  Transactions' View All is a 40px target` and `fix: Upcoming Bills' View All
  is a 40px target`.
- **The shortcuts hint's dismiss** was 32 × 32; it read 40 × 40 at 1024. Fixed
  by `fix: the shortcuts hint's dismiss is a 40px target`.
- **The AI page's *Recommended* chip** at 320px sat on the provider's title,
  chip x 167 to 279 over title x 89 to 260 in one row, reading *Google
  [RECOMMENDED]*. It stands at y 556 under the title (y 503 to 532), no
  overlap, and the three titles stand beside their avatars. Fixed by `fix: the
  AI page's Recommended chip stands clear of the provider's title`. That fix
  centred the whole header row, which moved every provider's avatar from the
  top, beside its title's first line, to beside a wrapped title's second
  line: at 320px, 8px lower at the default text size and 31px at Extra
  large. `fix: each AI provider's avatar stands at the top of its header
  again` centres the chip alone, and `ai-settings-page.overflow.spec.ts`
  holds each avatar at the header's top at both sizes.
- **The filter panel's *Clear all*** was 94 × 33; it read 94 × 40. Fixed by
  `fix: the filter panel's Clear all is a 40px target`.
- **The phone's period totals** at 320px wrapped with a separator leading the
  second line, *· Net Balance*; the second line starts *Net Balance*, with no
  leading separator. Fixed by `fix: the phone's period totals never start a
  wrapped line with a dot`.

Struck by the audit on these screens: the header's three icon buttons overlap
their neighbours' touch spans by 4px each way, which is Material's own layout
for adjacent 40px buttons; and a dashboard row's `.row-head` is 24px tall
inside an 83px row.

*The header's buttons are amended by
[0260](0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md):
the toolbar's icon buttons hold their touch spans to their 40px boxes, as
five other surfaces with flush neighbours now do.*

**Found:** four defects of this record's kinds, all small, each fixed with a
spec red before its fix and read again in the browser the same day, at
1024×768 in dark, in en, ja and tc through the live language switch. A fifth,
the sign-in page with no heading, is
[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)'s.

- **Two *Forget all* on `/ai`.** The two memory clears showed together, both
  *Forget all* in en and tc; ja differed only by chance, *すべて削除* and
  *すべて忘れる*. Red: `nothing to forget: the two names, apart: Expected 'Forget all' not to be 'Forget all'.`
  Fixed by `fix: the AI page's two Forget all buttons say what they forget`
  and `test: the two memory clears are named apart, in three languages`. Read
  again: *Forget all remembered categories* and *Forget all remembered tags*
  (ja *記憶したカテゴリをすべて削除* / *記憶されたタグをすべて忘れる*, tc
  *將已記住的分類全部忘記* / *將已記住的標籤全部忘記*), each holding its shown
  words, 40px tall.
- **Two *Open calendar* in the filters.** From's and To's calendar buttons
  shared one name, and the fix found the same pair in the recurring-rule
  dialog and the household budget dialog. Red, on the recurring dialog:
  `the two names, apart: Expected 'Open calendar' not to be 'Open calendar'`.
  Fixed by `fix: the filters' two calendar buttons name their date field`,
  `test: the From and To calendar buttons read apart` and `refactor: the
  filters' calendar buttons take the one slotted name`. Read again: *Open
  calendar: From* / *Open calendar: To* (ja *カレンダーを開く：開始* /
  *カレンダーを開く：終了*; tc *開啟日曆：從* / *開啟日曆：至*), 40 × 40; the
  recurring dialog *Open calendar: Start Date* / *Open calendar: End Date
  (Optional)*; the household budget dialog *Open calendar: Starts on* /
  *Open calendar: Ends on (optional)*; the transaction form's single toggle
  still *Open calendar*.
- **The period chip's clear named *Close*.** Red:
  `"Close" closes nothing: Expected 'Close' not to be 'Close'.` Fixed by `fix:
  the period chip's clear button says what it clears` and `test: the period
  chip's clear button is named for its period`. Read again, with October 2026
  chosen: *Clear Oct 2026* / *2026年10月をクリア* / *清除 2026年10月*, holding the
  chip's words, 24 × 24; a real Enter on the focused clear took the chip away
  and left focus, `:focus-visible`, on the checked *This Month*.
- **The category manager's type group with no name.** Red:
  `the group's name: Expected '' to be 'Category type'.` Fixed by `fix: the
  category manager's type group has a name` and `test: every toggle group of
  the app has an accessible name`. Read again, every group a `radiogroup`:
  the category manager *Category type* / *カテゴリの種類* / *類別類型*, the
  period selector *Period* / *期間* / *期間*, Reports' Categories *Type* /
  *種類* / *類型* and Forecast *Forecast period* / *予測期間* / *預測期間*, the
  recurring rule and the transaction form *Type*, the goal form *Goal type* /
  *目標の種類* / *目標類型*, the contribute dialog *Add or take back* /
  *追加するか戻すか* / *存入或取回*; Settings' Theme and Font size were named
  already. `/settings` and every Reports tab held no unnamed control.

The console at the re-read held one 404 and three `ERR_CONNECTION_REFUSED`
lines, as the run's own did, since that set-up starts no functions emulator.

Seen and left open: the boxes of the desktop row menu's `.action-btn` and of
the form's `.suggestion-dismiss` read 32 × 32 (*Focus after a delete*, under
Known gaps, says what their targets are); and after Continue, Material moves
focus to the import's Review step header, whose focus state layer reads as a
grey block in dark.

### Run 2, on 20 November 2026

The second run drove version 26.11.186, every fix since run 1 in, in the
same venue: emulators only (Auth, Firestore and Storage), started from the
data run 1 left, as Alex, still signed in from 19 November; served from
this branch's checkout on port 4300, the bundle naming `demo-home-account`
alone. The pane emulated 1024×768, in the account's light theme, then
375×812 in dark through Settings' Theme control, and 320px; every read
followed a flush and finished animations. It read en, ja and tc. Journeys
121 and 123 hold this record's parts.

- **Siblings and the AI page, read again.** With both offers set on the
  form's state, its three closes read *Close*, *Dismiss the currency
  suggestion* and *Dismiss the location suggestion*; ja *閉じる* /
  *通貨の提案を閉じる* / *場所の提案を閉じる*; tc *關閉* / *關閉貨幣建議* /
  *關閉地點建議*. *Close* was 40 × 40 and the two dismissals' boxes 32 × 32
  still (Known gaps). On `/ai`, with three made-up keys set in the page's
  state alone, the fields read *Gemini API key*, *OpenAI API key* and
  *Claude API key*, and each card's remove, link and test button named its
  provider: *Remove the Gemini API key*, *Get API Key for Gemini* and *Test
  Key for Gemini* on the first; ja *GeminiのAPIキーを削除* /
  *GeminiのAPIキーを取得* / *Geminiのキーをテスト*; tc *移除 Gemini API 金鑰* /
  *前往 Gemini 取得 API 金鑰* / *測試金鑰：Gemini*. Every name held its shown
  words. The two memory clears read *Forget all remembered categories* and
  *Forget all remembered tags*, 40px tall.
- **The AI page at 320px.** Read after a reload at that width, the three
  field labels were whole, 109, 111 and 108px, each its `clientWidth`;
  loaded in ja, 113, 115 and 112px, whole in a 214px field; loaded in tc,
  whole at 118, 120 and 117px. Each provider's avatar stood 16px from its
  header's top, as `fix: each AI provider's avatar stands at the top of its
  header again` set it, the *Recommended* chip stood under the title and
  clear of it, and nothing scrolled sideways. A read straight after a live
  resize to 320px found the labels cut, the main area overflowing by 189px
  and the headers 171 to 262px tall, and one after a live language switch
  there found the labels cut. Both were stale measures, since the label's
  notch is measured by an observer, so the labels are read after a reload in
  each language.
- **Split, Merge… and Remove.** On a two-row CSV's review card, each card's
  six names held their shown words and named their own row in en, ja and
  tc, every control 40px tall. tc's Split now read
  *將「r2 coffee beans」分割成兩列*, in the order of its Merge,
  *將「…」合併到其他列*, since `fix: a review row's split is named in the
  Chinese sentence order its merge uses`.
- **The filter boxes, read again, identical.** The search box was named
  *Search transactions* with and without its placeholder (ja *取引を検索*, tc
  *搜尋交易*). After a real click and real typing in it and a real click on
  Save search, the save box held *Parking* and was named by its label, *Name
  for this search* (ja *この検索の名前*, tc *此搜尋的名稱*), 12px, reading
  6.87 plain, 9.37 high contrast, 5.84 dark and 11.12 dark high contrast;
  Save and Cancel 40 × 40; at a 280px host the caption whole at 152px and the
  pill 256 × 60. New since run 1, the pill's padding read 12px at the start
  and 4px at the end, written as `padding-inline`, and under `dir=rtl` 4px on
  the left and 12px on the right (`fix: the save-search pill's padding
  follows the reading direction`).
- **The calendar buttons and the targets.** The filters' *Open calendar:
  From* and *Open calendar: To*, 40 × 40, now read the slotted
  `datepicker.openCalendarFor` (`refactor: the filters' calendar buttons
  take the one slotted name`), their words unchanged. *Clear all* read
  94 × 40, and the dashboard's two *View All* links 68 × 40. The recurring
  rule's and the household budget's calendar pairs, the period chip's clear
  and the single-choice groups were not read again: no commit since they
  were last read, on 19 November, touched their templates.
- **The focus indicator, five of the eleven, identical.** Each was focused
  from the console and then reached by a real Shift+Tab and Tab,
  `:focus-visible` true, and read in the four palettes, plain / high
  contrast / dark / dark high contrast: the desktop row menu 8.87 / 8.87 /
  14.36 / 14.36; the FAB 5.97 / 5.97 / 5.52 / 5.52, on its 16px corner; the
  text button Select 5.02 / 5.02 / 8.71 / 8.71; the flat Add Goal 4.95 /
  4.95 / 6.29 / 6.29; the stroked Contribute 4.94 / 4.94 / 7.77 / 7.77. Each
  was display block, 2px (3px in both high-contrast palettes), inside, in the
  button's text colour, the app's outline none. Save search, the period
  chip's clear, the month picker, the receipt viewer's two closes and the
  pressed history pin were not read again: no commit since run 1 changed the
  indicator's rules.
- **Focus after a delete, from three doors.** From the desktop menu by keys,
  *r2 two images* left at once, 14 rows to 13, and focus was on the menu
  button of the row now at index 1, *More actions for r2 one image*. From
  the phone's menu at 375px, dark, *Parking garage* left at once, 12 to 11,
  *Total Expenses* went from $2,537.23 to $2,525.23, and focus was on the
  menu button of the row now at index 1, *More actions for Bookshop*. The
  swipe door, the pane's drag started on the row's description line, opened
  the drawer (*Edit r2 two images* and *Delete r2 two images*, 72 × 83); real
  clicks on Delete and on the confirm's Delete left 11 rows and put focus on
  the `.row-menu-btn` of the row now at index 0, *Parking garage*, not
  `:focus-visible` after a pointer. A row brought back while rows were being
  chosen on a phone took focus on its checkbox, *r2 two images, -$10.00,
  Today*, `:focus-visible`, as `fix: undo while choosing rows on a phone
  gives focus to the row's checkbox` made it. Undo from each door is
  [0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)'s.
- **The receipt sweep.** *r2 three images* had its second image removed
  through the receipt manager by real clicks (`receiptUrls`
  `[slot0, '', slot2]`, its first and third addresses with `''` between
  them, and `receiptCount` 2) and was deleted by keys. Its document
  read 200 from 0 to 9.2 s after the notice and 404 at 10.1 s. Once the
  delete was real, Storage received two requests, `DELETE …/receipts/<id>`
  and `DELETE …/receipts/<id>_2`, none for slot 1, and its listing held
  nothing of the row. *r2 one image*, deleted and left for `/dashboard`
  inside the window, sent one, `DELETE …/receipts/<id>`.
- **The dashboard shutdown.** With `/dashboard` open as Alex, the origin's
  IndexedDB databases were deleted: `firebase-heartbeat-database`,
  `firebaseLocalStorageDb`, `firestore/[DEFAULT]/demo-home-account/main`,
  `homeaccount-offline-queue` and `homeaccount-share-intake`. Firestore
  terminated with the SDK's own warnings, *Terminating Firestore due to
  IndexedDb database deletion* among them; the app logged `[OfflineQueue]
  Closing so a newer version can open` and `RowSharing`'s line that the
  account's households were not read, its code `aborted`. No
  `[GlobalErrorHandler]` line, no `console.error`, no window error or
  unhandled rejection (`e2eErrors` `[]`) and no notice followed; the four
  cards' words were unchanged, and the session stayed. It was not the run's
  last step this time: the page was reloaded, and journey 124 followed.

**The driver's mistakes, not the app's.** At the desktop door's first
attempt, a Tab sent with the menu keys reached the list before the confirm
took focus, and the driver's reads between the confirm and Undo ran past the
ten seconds, so *e2e two images* was deleted for real, its receipts with it;
the door was driven again on *r2 two images* after a reload. At the swipe
door, the driver's first three drags started on the row's middle line, its
category strip (`.row-category`), where a press by design never starts a
swipe. The pane delivered `pointerdown`, two `pointermove`s (−79 and −80px),
`pointerup` and `click`, all trusted, and each drag was taken as a tap that
opened *Edit Transaction*, closed by Cancel with nothing changed.

**Found:** nothing in this record's parts; the run met no app defect.

## Departures from the issues

- **"Contains", not "opens with".** #546 proposed names for Split and Merge
  that open with their visible words. A name holds them whole instead (What
  was rejected).
- **en's shown Merge text changed, not its name.** *Merge into…* became
  *Merge…*, as ja and tc already showed; the name is unchanged.
- **No list heading, so the fallback is the previous row, then the empty
  state.** #546 proposed the list's heading after the row in the deleted row's
  place. There is none, and the select toggle shows only in a household.
- **The 404s' true source.** #546 lays the console 404s at the sweep of a
  `''` slot. The 404s 0187's third run logged came from the rows it wrote past
  the rules, which carried a made-up receipt, not from emptied slots. The
  app's own data meets the same line only for a slot whose object is already
  gone, and the sweep now skips such a slot; this record's run read no request
  for it.
- **Every button kind, not icon buttons.** #546 asked for an indicator for
  icon buttons; every Material button gets Material's, inside it.
- **An error callback in the component, not `catchError`.** #546 offered
  either. The five reads take callbacks in `DashboardComponent`; the services'
  streams and their thirteen other consumers are unchanged (Known gaps).
  `permission-denied` is quiet too, beside the shutdown's `aborted`.
  *Amended by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  the services' streams end in a `catchError` too, so their thirteen other
  consumers end quietly.*
- **"No `GlobalErrorHandler` call" is read on the zone.** Under TestBed a zone
  error never reaches an `ErrorHandler`: the fixture subscribes to
  `NgZone.onError` itself and rethrows. The cases read `NgZone.onError`, where
  the unfixed tree failed, and keep an `ErrorHandler` double for any other
  path.
- **The save box loses its placeholder.** #546 offered labels for both boxes;
  the save box's caption made its placeholder, which showed only once the
  box was emptied, redundant, and its catalog entry goes with it.
- **More than the issue named.** The AI page's fields, links, test buttons and
  model selects; the first run's memory clears, calendar pairs, chip clear and
  toggle groups, with the tenth rule; the chip's focus hand-off; and
  `removeAllReceipts` tombstoning only the slots it swept.

## Things that only became apparent while building

- **The swipe door's confirm gave focus to a shut button.** Before this
  branch, a confirm the drawer opened, cancelled or confirmed, gave focus
  back to the drawer's Delete, which was shut by then, `tabindex="-1"`,
  `aria-hidden="true"` and off-canvas. Red:
  `Expected <button class="swipe-action swipe-action-delete" tabindex="-1" aria-hidden="true">`
  to be the `.row-menu-btn`. It now lands on the row's menu button.
- **The first readings left Material's focus layer out.** Inside the button,
  with Material's 12% focus state layer composited, a flat button reads 4.97
  and 6.32 and the FAB 5.96 and 5.50, where a reading without the layer gave
  6.48 and 7.74 and 7.21; every kind still clears 3:1.
- **A field's suffix does not clip.** `.mdc-text-field` is `overflow: hidden`,
  but Material's outlined field sets `overflow: visible`, and every field in
  the app is outlined. The clipping case is the search suggestions' scroller,
  where a remove button's box ends at the scroller's padding edge: an outset
  line would be cut there, and the inset one fits.
- **A held button's indicator was the faintest line on the page.** In the 38%
  label colour Material gives a disabled button it read 2.29 for text and
  stroked and 2.20 for flat in light, 2.72 and 2.35 in dark.
- **A framed control would have shown two outlines.** Browse sits inside the
  upload area's frame, which draws its own outline round the zone.
- **The mini FAB needed a corner rule though the app has none.** Without it
  the FAB's (0,3,1) rule would give a mini FAB the large corner over
  Material's own; the case reads `Expected '16px' to be '12px'` when the two
  rules swap.
- **A zone error under TestBed ends the run.** `ComponentFixture` rethrows
  what `NgZone.onError` hears, which Karma reports as an error in `afterAll`
  and then a disconnect after 30 s of silence. Red for the five reads was
  recorded in separate focused runs.
- **[0007](0007-transactional-receipt-edits.md)'s premise for the span does
  not hold after a truncating removal.** It sweeps only the span seen at read
  time because "an appender always targets slots at or past that length".
  Once a removal has truncated trailing tombstones, an append can land in a
  slot that was empty at read time. The full-span sweep would have deleted
  that image's object; a sweep narrowed to the slots that held an image would
  have tombstoned its entry, until `removeAllReceipts` learned to tombstone
  only what it swept.
- **Material's calendar toggle takes its name through an input.**
  `MatDatepickerToggle` binds `[attr.aria-label]="ariaLabel || _intl.openCalendarLabel"`
  on its inner button, so a host `[attr.aria-label]` does not reach the button;
  the `aria-label` input does.
- **Axe reads no radiogroup's name.** The category manager's axe case passed
  with the group's name removed; only the name cases failed. So the gate holds
  it.
- **The model selects were the AI page's second pair.** Both read *Model*,
  and turned up beside the removes once those were named.
- **The audit's first fixes on two of these screens did not hold.** The
  *Recommended* chip's first wrap dropped each provider's title under its
  avatar at 320px; the title block's cap keeps it beside. Its row, centred
  for the chip, then moved each avatar off the top of its header; only the
  chip is centred now. The totals line's
  first clip was a margin on `overflow-x: clip`, which Chrome applies only
  where both axes clip, and which the iOS 15 WebView, with no clip value at
  all, would have shown as a dot before every line; `clip-path` is drawn on
  both.

## Known gaps

### Names and their gates

- **No rule reads siblings named by their own text.** The first run's two
  *Forget all* had that shape, and the ninth rule leaves it out by design. A
  rule that compares the text of two controls that can show together would
  close it.
  *Closed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  the ninth rule reads controls named by their own text, the steps of one
  stepper and the tabs of one tab group as apart; the import's header Back
  reads Back to transactions beside a step's Back.*
- **The ninth rule reads one template.** The shared dialog header's *Close*
  beside a dismiss in the form it heads is not read, nor any pair across two
  templates shown on one page.
  *Closed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  each page is read with the components it stamps once, and one action offered
  twice under one name is no pair; the dashboard's two dismissals and the two
  Retries are renamed, and the four dialogs' header ✕ and footer Close pass as
  one action.*
- **What else the ninth rule cannot see:** a name built in TypeScript; a field
  named by its `<mat-label>`, as the AI page's key fields and model selects
  are; a ternary nested in another; a menu trigger named by
  `common.moreActions`; and two blocks their conditions keep apart without an
  `@else`, such as two `@if`s on one signal and its negation, read as
  rendering together.
  *Narrowed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  a field named by its `<mat-label>`, a nested ternary, a once-rendered
  `common.moreActions` trigger and two `@if`s on a signal and its negation are
  read. A name built in TypeScript stays its component spec's.*
- **What the tenth rule cannot see:** a name or a role set in TypeScript or by
  a directive's host binding, or bound through `[attr.role]`; a `[multiple]`
  bound to an expression, read as multiple whatever it holds; and whether the
  name says what is chosen.
  *Narrowed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  a role in host metadata is read, a bound role is refused and a bound
  `[multiple]` needs a name. A name or role written at run time stays unread,
  and whether a name says what is chosen waits for the native read of the
  twelve groups' names.*
- **No gate reads label in name.** The cases that use `holdsShownWords` hold
  the controls this record names; a control added later is held only if its
  spec adds such a case.
  *Closed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  an eleventh rule of `icon-labels:check` holds a name of catalog keys to the
  words its control shows in en, ja and tc, an `aria-labelledby` read where it
  points.*
- **The app smoke cannot tell the two filter calendars apart.** No catalog is
  served there, so it reads `datepicker.openCalendarFor` twice; the unit specs
  hold the per-field words.
  *Closed by
  [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
  an echoing `t` in the filter grid's step alone reads From and To apart, then
  is lifted.*
- **The new words want a native read in ja and tc.** The caption, the AI
  page's provider names (tc's *測試金鑰：{{provider}}* above all), the two
  memory clears, the calendar names, *Clear {{period}}* and the five group
  names have not been read by a native reader.
- **Nobody listened for the search box's placeholder.** The run read the box's
  name with and without it; whether a screen reader then also speaks the
  placeholder, and how WebKit and VoiceOver treat it once the box holds a
  value, was not heard.

### The focus indicator

- **Other controls keep their own focus look.** Chips, menu items, tabs,
  switches, checkboxes, radios and button toggles are not measured against
  their surfaces here, and hand-rolled controls keep the app's outline. The
  import's Review step header, focused by Material after Continue, shows its
  focus state layer as a grey block in dark.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  chips, menu items, tabs, switches, checkboxes, radios, button toggles, step
  headers, the sidebar's links, expansion panel headers, calendar cells and a
  select's active option show Material's indicator, 2px in their own text
  colour and 3px under high contrast, each read at 3:1 or better in the four
  palettes; an on switch adds an on-primary band inside its line. The Review
  step header takes no fill after Continue.*
- **Forced colours are read from the stylesheet alone.** The spec finds the
  outline rule only under `forced-colors: none`; no run emulated forced
  colours.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  `npm run test:forced-colors`, a local Karma launcher started with
  `--force-high-contrast`, renders forced colours on macOS, and a focused
  Material button keeps its outline there. CI does not run it.*
- **The upload area's drag handle is no button.** It is a `cdkDragHandle`
  element and takes no focus, so it has no indicator; the photo row's arrows
  and remove do.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  decided pointer-only, a photo's Move up and Move down being its keyboard
  path, and pinned out of the tab order by a case in the upload area's spec
  that lists every tab stop.*

### Focus after a delete

- **A list that never shows a row or its empty state keeps the arm.** If the
  row's leaving leaves neither, as after a first load that failed and was
  never retried, the hand-off waits until the next confirm or until the list
  is destroyed.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  the hand-off waits only while the list loads, and a failed load's Retry is
  its last landing, kept while that Retry leaves for its load.*
- **A prefetch in the same change can still shift the place.** The index is
  read as the confirm closes and followed while the row is listed, so only
  rows that land in the same list change as the row's leaving can move the
  landing.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  the arm keeps the ids of the rows on either side of the deleted row, and
  focus lands on the row that followed, else the row before, else by index.*
- **Two 32px boxes.** The run read the desktop row menu's `.action-btn` and
  the form's two `.suggestion-dismiss` buttons at 32 × 32. The figure is the
  box, not the target: `.action-btn` carries an `::after` overhang that
  takes its target to 40px, as its stylesheet's comment says. The
  dismissals are `mat-icon-button`s that keep Material's 48px touch span at
  the theme's density 0, since nothing in the form's stylesheet holds it in,
  and no spec measures where that span reaches.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  `expectTapsWithin` hit-tests the form's two dismissals and the row actions
  trigger in their real templates: each takes a tap 20px from its centre each
  way. No style changed.*
- **0187's datepickers opened from a menu's entry** still give focus back to
  the detached entry.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  the menu's button is focused before the picker opens, so the picker gives
  focus back to it on Escape or a pick.*

### The dashboard's reads

- **Thirteen other consumers of the same streams have no error path.**
  `loadCategories()` is subscribed with nothing to take an error in
  `transactions.component.ts`, `search-answer-history.component.ts`,
  `transaction-form.component.ts`, `budget-form.component.ts`,
  `budgets.component.ts`, `data-management.component.ts`,
  `reports.component.ts`, `ai-search-dialog.component.ts` and
  `import-wizard.component.ts`, and with a `next` alone in
  `recurring-transactions.component.ts` and
  `recurring-form-dialog.component.ts`; `getGoals()` with nothing in
  `transaction-filters.component.ts` and `transaction-form.component.ts`. A
  failing listener there still reaches the global handler. An error path on
  each, or one in the services' streams, would close it.
  *Closed by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  both streams end at their source in `listenerStopped` and `EMPTY`, so every
  page that holds them sees a completion and keeps its list; five more readers
  and Forecast's occurrences end the same way, and three form reads end with
  their form.*
- **What a card showed is checked on its signals.** For budgets, goals and
  categories the cases read the service-owned signals the cards bind, not the
  rendered cards.
  *Narrowed by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  an emulator case reads Budget Progress, the chart's legend and the summary's
  deltas on the page through a real shutdown; a refusal and the other codes
  are still read on signals, and goals feed no card.*
- **No emulator case.** The shutdown is held by the unit cases and the two
  browser runs' reads (Consequences).
  *Closed by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  `dashboard-shutdown.smoke.spec.ts` and `goal.service.smoke.spec.ts` each
  terminate a client their case owns, which errors every open listener
  `aborted`.*

### The receipt sweep

- **An emptied slot whose object survived a failed sweep is orphaned.** The
  sweep never asks for a `''` slot again, so an object a failed earlier sweep
  left behind stays, a variant of 0007's failed-sweep gap. A reconciler, which
  0007 left to the server-side quota work, would close it.
  *Closed by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  a trigger on a transaction's update deletes the object of each slot the
  write emptied, when it was written before the update; an orphan left before
  the trigger's first deploy stays.*
- **A slot refilled after a truncating removal can outlive its row.**
  `deleteTransaction` and `wipeTransactions` skip a slot that was an interior
  `''` when the row was read. If another device's removal truncates the array
  and its next append refills that slot before the delete, the new object
  outlives the document with nothing naming it. The old full-span sweep
  deleted it, at the price of asking for every emptied slot; the same
  reconciler would close it.
  *Closed by
  [0204](0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md):
  a trigger on a transaction's delete lists the id's objects and deletes each
  named exactly for it and written before the delete, a refilled slot's
  included.*

### The rest

- **The phone's totals line was not read on iOS 15.** Its clip is a
  `clip-path`, which caniuse-lite lists as drawn unprefixed by iOS Safari
  from version 13; no simulator or device has shown the line there. A run on
  an iOS 15 simulator would close it.
  *Corrected by
  [0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md):
  the iOS targets deploy to 15.6, but the shipped bundle needs 16.4 and the
  build targets Safari 17, so no iOS 15 WebView is known to run the app; the
  read waits on the floor #559 asks the owner to settle.*
- **The period chip's clear has a 24 × 24 box**, as the run read it. It is a
  `mat-icon-button`, and nothing in the period selector's stylesheet holds
  in Material's 48px touch span, which the theme's density 0 keeps round the
  box; no spec measures where that span reaches. Nothing here changed its
  size; a case that hit-tests the span would say whether it reaches the
  40px floor.
  *Closed by
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
  Material's 48px touch span takes a tap 20px from the clear's centre each
  way, hit-tested in its real template; a tap on the label's last 10px clears
  the period, accepted.*
