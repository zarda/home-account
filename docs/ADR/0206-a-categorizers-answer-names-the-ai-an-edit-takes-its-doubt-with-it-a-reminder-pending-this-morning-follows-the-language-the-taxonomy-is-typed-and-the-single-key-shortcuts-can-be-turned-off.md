# 206. A categorizer's answer names the AI, an edit takes its doubt with it, a reminder pending this morning follows the language, the taxonomy is typed, and the single-key shortcuts can be turned off

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #554

Reference documentation lives in [../import-fields.md](../import-fields.md),
[../receipt-import.md](../receipt-import.md),
[../reminders.md](../reminders.md), [../weekly-recap.md](../weekly-recap.md),
[../locale-formatting.md](../locale-formatting.md),
[../i18n.md](../i18n.md), [../analytics.md](../analytics.md),
[../prompts.md](../prompts.md), [../shortcuts.md](../shortcuts.md),
[../accessibility.md](../accessibility.md), [../data.md](../data.md),
[../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../performance.md](../performance.md) and [../e2e.md](../e2e.md).

[0190](0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)
and
[0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)
each listed what they left, and #554 gathered both lists in five groups: the
review sentences, the reminders, the calendar, the taxonomy and the rest.
This record has every sentence of a categorizer's answer name the AI and
claim no confidence of it, and gives an answer with no number of its own a
source and a sentence of its own, `model`; takes the reason for a field's
doubt off a row with the grade an edit drops; books a reminder still pending
for 09:00 today again in the new language, at the moment the operating
system holds; holds `material:check`'s calendar rule to a range picker and to
a calendar created in code; has `analytics:check` read only app code, refuse
a tracking call made from a template, look for a declared value in its
senders' import graph and hold the doc's value cells to the taxonomy, which
becomes a typed object the compiler reads; and takes the rest: a date
field's stale parse error, the sort's emulator case, the reports page's tab
link, a notification tap heard before the app is idle, a quiet week that
gains an expense on this device, and an off switch for the single-key
shortcuts.

Closes six gaps of [0190](0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md):
the band sentences that said the AI is confident, the answer with no number
that read the unsourced sentence, the emulator case that could not reach a
reported row, the stale reason for a doubt an edit answered, the offline
queue's source, as no gap, and the doors no spec held to their sources.

Closes eight gaps of [0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md):
the reminder due the same morning, the calendar created in code or projected,
the testing helpers read as app code, the value cells nothing compared, the
value no type held, the filter dates' stale parse error, the sort no
emulator case walked, and the reports page that read its tab once.

Closes a gap of [0182](0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md):
the stale parse error a change of language or date format left on a date
field.

Closes a gap of [0167](0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md):
the web tap in the first idle window after load.

Narrows one more of 0190's: a device run was made, and the device's sentence
was not reached. Narrows five more of 0191's: the device read of the
reminders, the comparison label, the private field the directive reads, the
common word the value check passes, and what #446 left. Narrows 0182's open
calendar further: a range picker fails the gate. Narrows three more of
0167's: the week that gains news, the iOS half proven by unit specs alone,
and the tap nobody made on a device. Narrows the rebinding gap that
[0168](0168-the-palette-lists-the-shortcuts-and-the-header-opens-it-and-about-offers-to-install-the-app.md)
keeps as
[0073](0073-shortcuts-live-in-the-shell-and-the-palette-reads-the-sidebars-list.md)'s:
`n` and `?` can be turned off, and nothing is rebound.

Supersedes [0003](0003-analytics-consent-and-taxonomy.md)'s *The taxonomy is
JSON* and *One JSON file feeds three consumers*: the taxonomy is one typed
object, which the compiler, the runtime check and the registry script all
read. Reverses an option 0191 rejected, *Narrowing the wrappers' types*.
Amends 0191's third `material:check` rule, its value check and its *Only what
is ahead*; amends 0190's source table with `model`; amends 0167's page
listener, which hears a tap before the idle task, and its nudge, asked again
at this device's next write; amends 0168's hint, which shows only while the
single-key shortcuts are on. Applies
[0045](0045-a-confidence-grade-names-its-source.md) (a grade names its
source),
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)
(the switch rides the account with the other accessibility preferences),
[0082](0082-one-shot-query-params-leave-the-url-once-consumed.md) (the
reports page's tab leaves the URL once read) and
[0145](0145-a-class-found-by-reading-becomes-a-gate.md) (each class the
survey found by reading becomes a gate rule).

Three statements are corrected here by record, below: 0191's *the
transaction list renders as cards at the smoke harness's width*, which holds
for `app.smoke.spec.ts` alone, since three other smoke specs fake a 1440px
window and open the list as its table; 0191's blind spot of a calendar
*declared in a template another component projects*, which is none; and
#554's *cancel and schedule again*, which contradicts 0191's *nothing is
cancelled*.

## Context

**What 0190 and 0191 left, as the survey measured it.**

- **The band sentences.** `confidenceTooltip` chooses `import.confidenceHigh`,
  `Medium` or `Low` for a `reported` answer alone. Only the high one named a
  source, *High confidence (95%) — the AI is confident about this category*.
  The other two opened with a band label and named none: *Medium confidence
  (72%) — you may want to verify this category*. Every other sentence of the
  dot opens with what suggested the category.
- **The answer with no number.** `applyCategorizations` graded a placed
  answer with no usable number 0.8 and marked only a `reported` one. The ladder
  hands on whatever source a row has, so this row arrived with none, and its
  dot fell through to `import.categorySuggested`, the words of a floor at 0.5
  or above.
- **The emulator case.** `stubReceiptSeams` stands in for the whole cloud
  provider, above `applyCategorizations`, so no emulator case ever showed a
  reported row on the card; four of its categorizer fakes answer 0.9 with no
  mark, a shape the real adapter never returns.
- **The doubt.** An edit on the card, a split and a merge dropped a field's
  grade through `withoutFieldConfidence` and left `fieldDoubt` behind. The
  flag reads the reason only under a grade, so nothing showed it, and
  `fieldDoubt`'s JSDoc in `import-history.model.ts` called that intended.
- **The offline queue holds the image, not rows.** Its drain reads the image
  again, grades the category through `gradeCategorySuggestion`, keeps only
  `suggestedCategoryId` and writes with no review step, and
  `toCreateTransactionDTO` never forwards a source. 0190's bullet, that the
  queue keeps a category's id and not its source, describes nothing that
  could read one.
- **The doors.** By design, a backup's rows are `backup` or none; a CSV's
  `file`, `memory`, `reported` or none; statement screenshots, a PDF and the
  single-image fallback `reader` or none; cloud receipt photos `reader`,
  `memory`, `reported` or none; the camera's conversion `device`, `reader` or
  none. The card adds `reviewer`. No spec tied a door to its set.
- **The reminder due the same morning.** On its reminder day a bill is
  inside its lead, so the sweep produces its key with no `schedule.at`. The
  key is in the sent log, and the re-booking filter takes only a reminder
  with a moment ahead, so the 09:00 request booked the day before kept its
  old words. Only bills: at 08:00 on a Monday the recap nudge's own moment is
  still 09:00, so it was booked again already. On iOS an add under the same
  id replaces the pending request, and a request whose moment has passed is
  raised at once. `getPending` hands `schedule.at` back as an ISO 8601 string,
  though the plugin's typings say `Date`.
- **The calendar.** Of the three blind spots 0191 gave the third rule, two
  were none. A calendar projected into another component's content is
  matched in the template that writes it, by the rule and by the directive
  alike. And the pin that a host without the directive keeps the old label
  already fails once Material relabels an open calendar by itself; 0191's own
  bullet says so, and #554 dropped that clause. The one real door was a range
  picker: neither the rule nor the directive's selector matches
  `<mat-date-range-picker>`, so one added later would ship a stale close
  label and pass. No calendar is created in code.
- **The taxonomy.** `valueProblems` passed any value a non-spec `.ts` under
  `src/app` quoted. `walk()` read the non-spec testing helpers as app code.
  `parameterProblems` read each doc row's first cell only. And the taxonomy
  was JSON, so each value list typed as `string[]` and every wrapper's
  parameter as `string`; TypeScript 6.0.3 reads no JSON `as const`. An
  in-memory compile with the JSON inlined `as const` raised one new error, a
  cast in `analytics-events.ts`, and none at a call site or in a spec.
- **The rest.** On `localeChanges` Material's datepicker input writes its
  value again and marks it valid without telling the form, so unreadable
  text kept `matDatepickerParse` until the next keystroke, after a change of
  date format as much as of language, in every one of the ten components
  that declare a calendar. `/reports` read `?tab=` once and kept it. On the
  web the tap service is armed from an idle task, and a worker's message
  that reached the page before then went to no listener. A quiet answer from
  the recap gate booked nothing until the next sweep. And `n` and `?` are
  page-wide character-key shortcuts with no way to turn them off, which
  WCAG 2.1.4 (Level A) asks for and no record named.

**The device.** A native simulator build signs in to production, and the
simulator keeps the Mac's clock. A reminder for 09:00 can be booked only the
day before, so a read of the re-booking spans two days and must be made on
the reminder's own day, before 09:00.

## Decision

### Every sentence of a categorizer's answer names the AI

The three band sentences keep their keys and `{{percent}}`, and say in en,
ja and tc who suggested the category and quote its number, claiming no
confidence of it:

| Band | English |
|---|---|
| high | *Suggested by the AI, which was {{percent}}% sure of it* |
| medium | *Suggested by the AI, which was only {{percent}}% sure — check that it fits* |
| low | *The AI was only {{percent}}% sure of this category — check it, or pick another* |

*The AI* is the word the app's other sentences about a model's figure
already use: *Double-check this amount — the AI was only {{percent}}% sure it
read it correctly*. Medium and low say *only* in each language. Low asks the
reader to check the category the chip still shows, since a reported answer
under the bar keeps its category; it used to ask them to *select the correct
category* as if none were there. ja quotes the number as 確信度 and tc as
信心, as the amount and date flags do, and each sets its dash straight after
the full-width bracket that holds the number.

The rule the spec holds, in every locale: a word that claims confidence may
stand only inside a quote of the AI's own number, *72% sure*, 確信度72%,
信心僅有 72%. Anywhere else it vouches for the answer, as *the AI is sure*,
確信しています, 很有信心 or a band label would.

### An answer with no number is the model's

`CategorySource` gains `model`. `applyCategorizations` marks every placed
answer: `reported` when it carried a number, `model` when it carried none,
still graded 0.8. An unplaced answer, a missing entry and the provider's
failure fallback stay unmarked. `SOURCE_SENTENCE_KEYS`, the one exhaustive
map over the type, names `import.categoryFromModel`, *Suggested by the AI —
check that it fits*, so a source added later fails the build until it has a
sentence. The dot stays green at 0.8 and quotes no number.

With every builder marking its rows, `import.categorySuggested` at 0.5 or
above is a fallback for a row whose builder forgot its mark. Nothing writes a
source: `toCreateTransactionDTO` names the fields it writes, and neither mark
is one.

### An edit takes its field's doubt with it

`withoutFieldDoubt(doubt, field)` sits beside `withoutFieldConfidence`: it
drops one field's reason and gives `undefined` once none is left, never an
empty object. Each site that drops an amount's or a date's grade drops its
reason too:

| Site | Field | Left behind |
|---|---|---|
| the card's `commitAmount` | amount | `fieldDoubt: undefined` when none is left |
| the card's `dateAnswered`, under `updateDate`, `keepDate` and `keepAllDates` | date | the same |
| `splitImportRow`, on each half | amount | no key |
| `mergeImportRows`, on the target | amount | no key |

The card writes the key as `undefined`, because `replaceRow`'s spread and
`keepAllDates`' own would otherwise keep the old reason; a split and a merge
delete it, as a merge case already required. A row doubted on both
fields keeps the reason of the field nobody touched. The type has no doubt,
so its edits clear none, and the transaction form needs no change: it drops
only the type's grade on an edit, and clears grade and doubt together when a
scan fails or is withdrawn.

*Amended by
[0323](0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md):
another amount typed in the form drops the amount's grade and reason too.*

### Each door is pinned to its own sources

One spec drives every door of `AIImportService` with categorizer and memory
stand-ins that reach every source, the real `applyCategorizations` behind
them, and holds each door's rows to its lane both ways: no row outside the
lane, and the lane reached whole.

| Door | Lane |
|---|---|
| CSV | `file`, `memory`, `model`, `reported`, none |
| backup | `backup`, none |
| statement screenshots | `reader`, none |
| PDF | `reader`, none |
| cloud receipt photos | `memory`, `model`, `reader`, `reported`, none |
| a photo read on the device | `device`, none |
| a photo read in the cloud, the same lane | `reader`, none |
| the single-image fallback | `reader`, none |
| the camera's conversion | `device`, `reader`, none |

The offline drain is `OfflineQueueProcessorService`'s door, not this
service's; it files no source and has no row here. A door or a source added
later joins the table.

### A reminder pending this morning is booked again at its own moment

On a re-booking sweep that has permission to book, `deliverNative` asks a
new private `stillPending` once. It reads `getPending()` and returns each
reminder the sweep produced with no moment of its own and did not queue,
whose id is still pending at a moment after now, set at that moment; they go
into the one schedule call with the rest, in the new words. The same id
replaces the pending request: nothing is cancelled.

- **A moment that is not ahead is left alone**, 09:00:00 sharp included,
  since iOS raises such a request at once, a second banner.
- **Both forms of the moment are read**, the ISO string iOS hands back and a
  `Date`.
- **A refused read, or an answer with no list in it, books none of them** and
  lets the rest of the sweep go on. The language is recorded all the same,
  so such a request keeps the words it was booked in until it fires (Known
  gaps).
- **Only a re-booking sweep with permission reads the list again.** Every
  other whole sweep reads it once, for the prune, as before.
- **A reminder with a moment of its own is never taken from the list.** It
  matters when time passes while a re-booking sweep waits for the bills: the
  nudge's own 09:00 can pass during the wait while a change of zone has left
  its request pending later.

### The calendar rule reaches a range picker and a calendar made in code

`material:check`'s third rule:

- **fails any range picker**, a `<mat-date-range-picker>` in a template,
  template comments masked, or a `MatDateRangePicker` created in code,
  whatever its component imports. A range picker's calendar copies its close
  label, `MatCalendarBody.comparisonDateAccessibleName` and the start and end
  dates' descriptions once, as it opens; the directive writes the close label
  only, and naming it in a call's `directives` throws, since it injects
  `MatDatepicker`, which a range picker does not provide. The message says to
  widen the directive and the rule first.
- **fails a calendar created in code without the directive**: in a non-spec
  `.ts` under `src/app`, comments and strings masked, a `createComponent(`,
  the method or the function, or a `new ComponentPortal(` whose first
  argument is `MatDatepicker`, unless the balanced call names
  `RelabelOpenCalendarDirective`, which all three take in their `directives`.
  A call the scan cannot close is reported and fails the run.
- **keeps a projected calendar**: the file's overview loses the *projected*
  clause, and a self-test case pins the reading.

The tree passes: ten components declare a calendar, none is created in code,
and none is a range picker. The pin that a host without the directive keeps
the old label now says, in its failure, what to do when Material relabels by
itself: remove the directive and the calendar rule.

### `analytics:check` reads only app code and the senders' imports

- **A testing helper is no app code.** `isAppSource` refuses a `testing`
  directory and a `*.testing.ts` file, so a helper is neither a source of
  values nor a call site.
- **A tracking call from a template fails**, from a `.html` file or an inline
  `template:`, which TypeScript's parser finds: *calls trackX from a
  template; call it from the class*. A template is read for calls, never as a
  source of values, since its attribute values (`mode="none"`) would widen
  the floor below. A `trackBy` binding is no call.
- **A declared value counts only where a file in its event's senders' import
  graph quotes it.** The senders are the files that call the event's
  wrapper. The graph follows relative `import`, `export … from` and
  `import()` specifiers to any depth, type-only imports included, landing on
  `x.ts`, then `x/index.ts`, and never enters a testing helper or a skipped
  file, the taxonomy among them, which quotes every value. An event with no
  sender is left to the dead-event check. A value nothing in the graph writes
  is reported at the taxonomy and at each sender. The graphs hold 47 to 219
  of the 339 app files.
- **The doc's value cells are held to the taxonomy, both ways**, per
  parameter: the backticked words of each cell, a word that names an event
  dropped unless it is also one of the parameter's values, and an en-dash
  digit range written out, equal the union of the values every event declares
  for that parameter. A value the doc lists and the taxonomy does not fails,
  and so does a declared value the cell omits. All nineteen cells passed with
  no edit.

### The taxonomy is a typed object

`analytics-events.json` is gone. The taxonomy is `ANALYTICS_EVENTS` in
`analytics-events.ts`, an `as const` object that `satisfies` the old shape,
equal to the JSON key for key and in order, so `AnalyticsEventParams` types
each parameter as the union of its declared values. A call site that passes
an undeclared literal no longer compiles. The runtime check stays: it holds a
value cast past its type, and a wrapper that fills a parameter from a boolean
or a number.

The file stays import-free. `analytics:check` loads it alone with
`ts.transpileModule` and a `data:` import, as `measure-receipt-parser.mjs`
loads TypeScript, and refuses it by name when it imports anything, type-only
included, does not parse, throws as it loads or exports no
`ANALYTICS_EVENTS`.

### A date field drops a stale parse error

`RelabelOpenCalendarDirective` keeps its name and its selector and also
listens to the adapter's `localeChanges`, which carries a change of date
format as well as of language, since `AppDateAdapter` calls `setLocale` for
both. On each it calls its input's `_validatorOnChange()`, the callback forms
registers to revalidate the control, which Material's typings mark public
though it starts with an underscore. It calls it at once, so a field whose
input is declared before its calendar, as in every form the app has, never
says its stale reason again in the new language, and again in a microtask,
for an input declared after its calendar, which hears the change later. A
spec pins that the member still revalidates, and says what to do when it
does not.

### The description sort is walked on the emulators

A new smoke spec renders the transaction table at 1440px, clicks the
Description header and reads *apple*, *家賃*, *東京* in en, then switches to
tc and reads *東京*, *家賃*, *apple* with no second click.
`FakeMediaMatcher`, whose four identical copies sat in four smoke specs, is a
shared testing helper.

### The reports page follows a tab link while it is open

`ReportsComponent` follows `queryParamMap` as `BudgetsComponent` does: a
`tab` sets the field and the strip, and leaves the URL with `replaceUrl`. A
moved strip reports the tab as a chosen one is, once. Settings' `?panel=`
stays read once: its accordion opens the panel a link names on arrival, near
the top of the page, and its links come from the dashboard and the data hub,
other routes.

Where focus is on one of the strip's tabs, it goes to the tab the link opens
(D131-1, below). Material's render moves the strip's key manager without
moving focus, so focus left on the old tab made Enter choose nothing; and
once the key manager is on the opened tab, `focusTab` finds it there and
moves nothing, so the move happens before the render. Focus anywhere else is
not moved.

### A tap heard before the app is idle lands

Until the tap service is armed, `armNotificationTaps` listens on
`navigator.serviceWorker`. The first tap's message loads and arms the service
at once and hands it the route, the latest if several arrive while it loads;
the idle task then arms nothing a second time, and the listener comes off
once the service is armed, whether arming worked or not. The worker
container is read lazily and inside the guard, since a frame sandboxed
without `allow-same-origin` throws from its getter. The message's constant and
its reader, `workerMessageRoute`, live in `notification-route.utils.ts`, so
the service's chunk stays lazy.

### A quiet week that gains an expense on this device books the nudge

A quiet answer from the recap gate is remembered for its account. While it
stands, one effect watches `TransactionService.lastMutation`, resolved as
the gate's reads are. The first add or update this device saves that can
give the week news drops the answer and sweeps at once, past the debounce:
one saved under that account, while the recap is on, dated in the fortnight
the gate reads for the week announced at the write. A delete never makes a
week news, and any other write starts nothing, so an import of last month's
statement asks the gate nothing however many rows it saves. A yes ends the
watch.

### The single-key shortcuts can be turned off

`preferences.characterShortcuts`, absent meaning on, is switched in
Accessibility settings, a third switch after *Reduce motion*, named by its
label and described by its hint. `n` and `?` are the only document-level
character-key shortcuts; the data dropzone's Space and the household
select's typeahead act only on focus. With the keys off,
`KeyboardShortcutService`'s `n` and `?` handlers return before every guard
and before `preventDefault()`, so the key reaches the page; Ctrl or Cmd+K
and Ctrl or Cmd+Z never read the switch. The palette's Shortcuts section
then lists only the chords and says where to turn the keys back on, and the
header's `?` hint stands down without being retired.

The switch acts on the device the moment it moves, as *High contrast* does:
the service holds the choice until the account's answer changes or another
account comes in, and a save that fails puts the switch back. It is reported
as `settings_change` with `setting: 'character_shortcuts'`, a value the
taxonomy, the doc's cell and the switch's own file declare in one commit.

## What was rejected

- **Cancelling and scheduling again**, as #554 proposes. A same-id add
  already replaces the request, and a cancel followed by a refused schedule
  would lose the 09:00 reminder.
- **Reading the pending list on every sweep.** Only a re-booking sweep can
  need it, and every other sweep would pay a second round trip to the native
  side; the case that counts a sweep's passes by its `getPending` calls holds
  the count.
- **Booking a moment that has passed**, which iOS raises at once.
- **Re-reading the account document on a return to the foreground**, so a
  switch made on another device reaches this one mid-session. Every
  preference would change under an open page, the theme and the currency
  with the language; kept as a gap.
- **Showing a web notification again under its tag** in the new language. It
  has been seen or dismissed already, and the tag holds ids, not the words
  to rebuild it; kept as a gap.
- **A neutral word for the categorizer**, or `categorizer` as the source's
  name. The app's sentences say *the AI*, and `model` is 0190's own word.
- **Arming `GeminiService` with a fake SDK in the emulator case**, which
  would hold the prompt and the parse too, at the cost of a heavier case. The
  real `applyCategorizations` behind the stand-in reaches both marks.
- **Clearing a row's whole doubt on any edit.** A row doubted on both fields
  would lose the reason for the field nobody answered.
- **A union type per door** in place of the pinned table: the table holds
  the same thing with no runtime or type change.
- **Renaming the relabel directive** now that it also revalidates: ten hosts
  and the rule would change for a word.
- **Widening the directive to a range picker now.** The app declares none;
  the gate fails the first.
- **Depth one for the senders' graph.** It failed six values when the survey
  measured it, `receipt_import.path`'s and
  `budget_exceeded_viewed.severity`'s among them, whose writers sit one
  import further.
- **Counting a template as a call site and a source** rather than refusing
  its call: the Source cells would list templates, and attribute values
  would pass common words again.
- **Comparing cells per event.** Only the `action` row splits by event; the
  union per parameter needs no prose exceptions.
- **Keeping the JSON and recording the runtime-only check as accepted.** A
  typed object costs the script one transpile and lets the compiler hold
  every value at every call site.
- **Importing the `.ts` taxonomy with Node's own type stripping.** Node 22
  prints `MODULE_TYPELESS_PACKAGE_JSON` for a package with no `"type"`, and
  the script would be tied to a Node that strips types; `transpileModule`
  needs neither.
- **`@ts-expect-error` in the union spec.** It is a comment; a conditional
  type that must be `never` is red as a compile error instead.
- **Following `?panel=` in Settings** while open: no link reaches a mounted
  Settings, and the panel opens on arrival by design.
- **Holding an early tap's route until the idle task** rather than arming at
  once: the tap would wait up to ten seconds for nothing.
- **A Firestore listener on the recap window while a week is quiet**, which
  would see another device's expense while the app is open, at the cost of a
  live read per session. This device's own writes cost no read.
- **Rebinding every shortcut**: one dispatcher over a stored map and an
  editor with conflict checks. An off switch meets WCAG 2.1.4, and rebinding
  stays a gap.
- **A per-device switch.** It rides the account with the other accessibility
  preferences (0070).
- **Not reporting the switch.** It is a setting like the others, reported
  under its own value.

## Consequences

- A categorizer's answer reads the AI's name in every language, a reported
  one with its number, a `model` one with none. One new key,
  `import.categoryFromModel`, and three reworded values, in en, ja and tc.
- A row's reason for doubt goes with the edit that answers it; a row's
  `fieldDoubt` may be absent or `undefined` and means the same. Nothing
  writes it.
- A bill reminder pending for 09:00 today reads the new language after a
  switch made that morning, on a device where the app is open before 09:00.
  A re-booking sweep with permission reads the pending list twice: its own
  read and the prune's.
- A range picker, or a calendar created in code without the directive, fails
  `material:check`. Its live run prints *Checked 0 calendars created in
  code.*
- `analytics:check` needs the `typescript` package, which CI installs with
  `npm ci` before it runs, and takes about half a second on this Mac, from
  about 0.3 s, as TypeScript reads each file once for templates and imports.
- The taxonomy is a `.ts` file that imports nothing and stays in the gate's
  skipped files; a value added to it goes, in one commit, into the doc's
  cell and into a file the event's senders import. `resolveJsonModule` stays,
  for the JSON other files import.
- Each bound date control re-runs its validators on a change of language or
  date format, emitting its unchanged value; a form's date listener sees the
  same day.
- `/reports?tab=…` no longer stays in the address bar, so a reload or Back
  opens Spending Analysis, as on Budgets.
- A new account preference, `characterShortcuts`; a new value of `setting`,
  `character_shortcuts`, reported after the save whether it held or not, as
  the other switches are; three keys, `settings.characterShortcuts`,
  `settings.characterShortcutsHint` and `shortcuts.characterKeysOff`. Every
  spec that builds the real `KeyboardShortcutService` provides an
  `AuthService` double with a `currentUser` signal. The palette and the
  service import each other; each reads the other only as it is made or
  opened, so the modules load in either order.
- The initial bundle grew by 3,263 bytes across these changes, as each
  landed: 293 for the sentences and the doubt, 413 for `stillPending`, 2
  fewer for the typed taxonomy, and 2,559 for the rest: 344 for the
  revalidation and the datepicker input it reaches from the first chunk, 368
  for the early tap listener, 729 for the quiet week's watch and 1,118 for
  the switch. [../performance.md](../performance.md) keeps the budget.
- The change landed as twenty commits on 24 and 25 November 2026, each
  ending `Refs #554`: the sentences, the `model` source, the doubt, the door
  table and the emulator case (`8dbbb043`, `a83b5b2a`, `b77649bf`,
  `1a012ab9`, `a169455c`); the reminder, the calendar rule and its pin
  (`7d4e6356`, `b687af56`, `8b90cd34`); the taxonomy (`cdd0d29f`,
  `b3dabfae`, `10f8a4e8`, `38e2320e`, `64d3b1d6`); and the rest (`ee3caaab`,
  `ffbd50d0`, `ea6c6a56`, `59ee88f1`, `75e05e32`, `6ba4629d`, `2a2baad3`).
  The tab link's focus came with the browser run's fixes (`ee60011d`,
  `08b6f370`).

What holds it, with the mutations run once by hand as each part landed:

- `category-suggestion.component.spec.ts`, per locale:
  `` `names the AI in every sentence of a categorizer's answer, and claims no
  confidence of it, in ${locale}` ``, `` `tells a claim of confidence from a
  quote of the AI's own number, in ${locale}` ``, `` `says the AI's number was
  only so much in the medium and low bands, and not in the high one, in
  ${locale}` ``, `` `asks the reader to check the category the chip shows in
  the medium and low bands, in ${locale}` `` and `` `sets the dash straight
  after the full-width bracket that quotes the AI's number, in ${locale}` ``;
  and `'names each source with its own sentence, whatever the grade'`. The tc
  `model` sentence without *AI* failed two cases.
- `categorization.utils.spec.ts`: `"marks a placed answer with no number of
  its own as the model's"` and `'marks an answer that carried its own number
  as reported'`, a zero and an off-scale figure among its rows; a mark that
  read only a truthy number failed one case.
- `ai-import.service.spec.ts`: `"keeps a categorizer's reported or model
  mark on the row, and none on the floor it could not answer"`, and `"files
  each door's rows only under its own lane's sources"`, green on arrival;
  `device` stamped in the statement builder turned the statement, PDF and
  single-image fallback doors red.
- `import-review.utils.spec.ts`: `withoutFieldDoubt`'s `'drops one reason,
  undefined when none is left'`, `"drops the amount's reason on both halves,
  keeps the date's, and leaves no key once none is left"` and `"drops the
  target's amount reason, keeps its date's, and leaves no key once none is
  left"`; a split that kept the doubt failed one case.
  `transaction-preview-table.component.spec.ts`: `"takes the reason for the
  amount's doubt with its grade, and leaves the date's"`, `"leaves no reason
  at all once the amount's was the only one"`, `"picking a day takes the
  reason for the date's doubt with its grade, and leaves the amount's"`,
  `'keeping the date takes its reason too, and leaves none once it was the
  only one'` and `"takes the date's reason off every row it answers, leaves
  the amount's, and touches no other row"`; a `withoutFieldDoubt` that gave
  back its input failed five.
- `import-wizard.smoke.spec.ts`, under the emulators: `"names a
  categorizer's own number, and an answer with none, on the card"`, reported
  at 72% and `model` at 0.8; the date-pick case's `{ date: 'unread' }` gone
  after the pick; the device row's dot reading `import.categoryFromDevice`.
  No `model` stamp, no date reason cleared and a device row stamped `reader`
  each failed its own case.
- `reminder.service.spec.ts`, under *a change of the account's language*:
  `'books a reminder pending for 09:00 today again, at 09:00, after a switch
  made at 08:00'`, `'books it at that moment as well when the pending list
  hands the moment back as a Date'`, `'leaves a logged reminder that is not
  pending'`, `'leaves one whose moment has passed (09:01)'`, `'leaves one
  whose moment is now (09:00:00.000)'`, `'books no reminder with a moment of
  its own from the pending list, though its moment passed while the sweep
  waited'` (green on arrival; without its clause the nudge was booked
  twice), `'books no pending id again that the sweep did not produce; the
  prune retires it'`, `'still books what it would have when the pending list
  cannot be read, and says nothing'`, `'still books what it would have when
  the pending list comes back with no list in it'` and `'reads no pending
  list for a booking where the operating system has not granted
  permission'`. Taking `>=` for `>` failed the 09:00:00 case alone.
  `reminder.service.smoke.spec.ts`: `"books a stored rule's reminder pending
  for 09:00 today again in the new language"`, in both date zones.
- `check-material-imports.mjs --self-test`, 91 cases: `'a range picker fails
  even with the directive imported'`, `'a range picker only inside a template
  comment is none'`, `'a range picker beside a calendar without the directive
  is named under each'`, `'a calendar created in code without the directive
  fails'`, `'a calendar created only through a portal fails'`, `'a calendar
  class named after the first argument is no calendar created'`, `'a calendar
  created in code with the directive passes'`, `'a call written inside a
  string or a template literal is none'`, `'the directive named only in a
  string inside the call does not count'`, `'a call the scan cannot close is
  reported, not skipped'`, `'a range picker created in code fails even with
  the directive'` and `"a calendar projected into another component's content
  still counts"`, green on arrival.
  `relabel-open-calendar.directive.spec.ts`: `'is what does it: a host
  without the directive keeps the old label'`, whose failure prints what to
  remove.
- `check-analytics-registry.mjs --self-test`, 40 cases where 19 stood:
  `'a testing helper is neither a source nor a call site'`, `'a tracking call
  in a template is reported'`, `'a trackBy binding is not a call'`, `'a
  tracking call in an inline template is reported, and the template is
  neither a call site nor a source'`, `"a value written only outside its
  sender's import graph is reported"`, `'a value nothing its senders import
  writes is reported at the taxonomy and at each sender'`, `'a value an
  imported helper writes passes'`, `'an index barrel is followed'`, `'a
  skipped file is never entered'`, `'a dynamic import() is followed'`, `'an
  import cycle ends'`, `'a value the doc lists and the taxonomy does not is
  reported'`, `'a declared value missing from its cell is reported'`, `'an
  event name in a cell is not a value'`, `'a declared value that is also an
  event name can be listed'`, `'a digit range stands for each digit'` and the
  loader's five. A doc cell short of a declared value, and an import graph
  that followed only `./`, each turned the live run red.
  `analytics-events.spec.ts`: `'types each parameter as the union of its
  declared values'`, red as a compile error before the move and with `as
  const` taken out.
- `relabel-open-calendar.directive.spec.ts`: `'revalidates its input after a
  change of language: unreadable text holds no parse error'` and `'finds the
  revalidation where Material keeps it'`;
  `transaction-filters.component.spec.ts`: `"a language switch drops From's
  outline and its described reason"`. `app.smoke.spec.ts` walks the filters
  with a change of date format.
- `transaction-sort.smoke.spec.ts`: `"orders descriptions through the
  Description header in the account's language, and re-orders on a
  switch"`, green on arrival; a bare `localeCompare` in the list's
  comparator turned it red.
- `reports.component.spec.ts`, *a ?tab= link followed while the page is
  open*: `'switches from a tab the reader chose'`, `"switches before the strip
  reports the reader's choice"`, `'switches again for the same link'`,
  `'leaves the reader when no tab is named'` (green on arrival; reading every
  emission as the first tab turned it red), `'a tab link that arrives while
  focus is on a tab moves focus to the tab it opens, so Enter and the arrows
  start from there'` and `'a tab link moves no focus that was outside the
  strip'`. `app.smoke.spec.ts` follows `/reports?tab=insights` twice.
- `app.config.spec.ts`: `'opens the route a worker message named before the
  idle task armed the service'`, `'removes its early listener once the service
  is armed'` and `'never throws where the page refuses it the worker
  container, and logs why'`; `notification-tap.service.spec.ts`: `'opens a
  route handed to it on arming'`.
- `reminder.service.spec.ts`, *the gate on what the announced week has to
  say*: `'books the nudge when an expense lands in a week the gate called
  quiet'`, `'books the nudge when an update moves an expense into a week the
  gate called quiet'`, `'drops the quiet answer with the write that asks
  again'`, `'asks nothing again for a write dated outside the fortnight it
  reads, and books on the first one inside it'`, `'reads the fortnight from
  the clock at the write, once Monday 09:00 has moved the announced week
  on'`, `'starts no pass for a write saved under another account than the one
  it called quiet'`, `'starts no pass for a write once the account has turned
  both reminders and the recap off'`, `'starts no bills pass for a write once
  the recap alone is off'` and `'stops watching once the week has news'`. A
  watch that took adds alone failed the update's case.
  `reminder.service.smoke.spec.ts`: `'books the nudge once an expense this
  device adds gives a quiet fortnight news'`.
- `keyboard-shortcut.service.spec.ts`: `'n and ? do nothing and stay
  unclaimed when character shortcuts are off; Ctrl+K still opens the
  palette'`, `'reads the switch as each key is pressed: n acts again once the
  account turns the keys back on'` and `'holds the switch on this device
  before the account has it, until the account answers otherwise or another
  account comes in'`. `accessibility-settings.component.spec.ts`: `'saves the
  switch and reports character_shortcuts'`, `'shows what the account holds,
  and says so when the save fails'`, `'puts the switch back when the save
  fails before the page has drawn the flip'` and `'turns n and ? off on this
  device as it is switched, while the account is still saving it'`.
  `command-palette.component.spec.ts`: `'lists what the keys do on this
  device, which the switch sets before the account has saved it'` and `'passes
  the axe sweep with n and ? off, in both schemes, and paints the note as the
  section paints its quiet words'`. `header.component.spec.ts`: `'stands the
  hint down while the single-key shortcuts are off, without retiring it, and
  keeps the button'`. `user.model.spec.ts`: `'is on for missing preferences,
  and for an account that never chose'` and `'is off only for a stored false,
  and leaves the keys on for junk'`. `shortcuts.smoke.spec.ts`: `"leaves n and
  ? to the page while the account has the single-key shortcuts off, stands the
  '?' hint down, and still opens the palette on Ctrl+K"`. The header's hint
  reading no switch failed one case; the palette's `n` row shown whatever the
  switch said failed two.

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only, as Alex, served from this branch's checkout, the bundle
naming `demo-home-account` alone, on the pane's own size, 1024 × 768, with
the pane hidden; one step was read again at 375 × 812 after a full load at
that size. Light, text size 1. Journey 131 in [../e2e.md](../e2e.md) is that
run, driven from 06:52 to 07:06; journey 101's household goal step and
journey 86's palette were driven again as regressions the same morning. The
language was switched through the page's own write of the account's
preference, never a reload.

- **The categorizer's two answers** (diagnostic-grade: the provider was the
  documented in-page arm, given a queue of text answers, and no key was
  typed). One request, its prompt *Categorize these transactions…*, answered
  `food` at 0.72 for one unseen merchant and `transport` with no number for
  the other. The rows read `reported` and `model`; the dots read *Suggested
  by the AI, which was only 72% sure — check that it fits*, amber, and
  *Suggested by the AI — check that it fits*, green, and the same two in ja
  and tc in place, each name equal to its tooltip. No vendor host was
  reached, and nothing was imported. **Pass.**
- **A row handed off with a low amount grade and its reason**, its amount
  retyped with real keys and committed by Tab: no flag, `fieldDoubt`
  `undefined` on the card and in the wizard, the date's grade kept.
  **Pass.**
- **The description sort in ja, then tc**, two rows written for it: *家賃*,
  *東京* after the Latin rows in ja; *東京*, *家賃* first in tc, no click
  counted on the header. **Pass.**
- **`next tuesday` in From, then the language switched**, at 1024 in en to
  ja and at 375 in tc to en: the outline, `aria-invalid` and the described
  reason went with the switch, no keystroke. **Pass.** The regression read
  the same in a dialog's form: *31/02/2026* refused in the household goal
  dialog in tc, then a switch to ja, the field empty, valid and *作成*
  enabled.
- **A tab link on `/reports` with Forecast chosen, twice** (diagnostic-grade:
  the worker posts only from a `notificationclick`, so its message was
  dispatched in the page in its shape): Spending Patterns opened both times,
  the address `/reports`. **Pass**, with D131-1 met on the way.
- **The single-key shortcuts off, then on**: off, `n` by the real key and a
  `?` dispatched in the page (diagnostic-grade: the key tool cannot send it)
  opened nothing and were not prevented, Ctrl+K opened the palette with the
  chords alone and the off note, the header's hint gone; on again, `n`
  opened *Add Transaction*. **Pass.** The switch's report, a failed save and
  the offline case were not driven. The palette's four
  chords, Ctrl+K, ⌘K, Ctrl+Z and ⌘Z, each held one line at 375 and 1024 in
  the regression.

**Found:** one defect.

- **D131-1, a tab link moved the strip's keys but not focus.** With focus on
  the Forecast label, the link left focus there while the strip's roving tab
  stop and its key manager moved to Spending Patterns, so Enter on the
  focused label chose nothing and the next arrow seemed to do nothing.
  Fixed by `ee60011d`, *fix: a tab link followed while focus is on a tab moves
  focus to the tab it opens*, and `08b6f370`, *test: a followed tab link
  leaves focus outside the strip where it was*. Read again from 09:26 to
  09:34 at `2e696db5`, the message dispatched as before: focus on Spending
  Patterns both times, its tab stop the only one, and a real Enter kept it.
  **Pass.** Budgets' tab link writes its strip the same way and is drafted
  with the audit's
  [F13](../ui-audit/ledger-2026-11.md#f13-focus-falls-to-the-page-after-a-first-add-clear-history-a-preview-delete-or-the-recaps-dismiss-and-a-budgets-tab-link-leaves-it-on-the-old-tab).

The run left Alex's preferences as it found them, the switch's field removed
past the rules, and the two sort rows deleted.

### The device run, on 26 and 27 November 2026

Recorded in [../e2e.md](../e2e.md#device-journeys) as D4: the native build
on an iPhone 17 simulator, iOS 26.2, signed in to production on the account
already signed in there, which the owner chose to use. Every write was
listed and put back.

- **The booking, the evening before.** One pending notification at 09:00
  local the next morning, *D4 device run test is due in 1 day*, its route
  `/dashboard?bill=<the rule's id>`, read from the app's console. **Pass.**
- **The language, before 09:00.** **Not read on a device.** The morning
  half began at 09:53, after the moment, so the language was never switched
  before it. A second morning was set up for 28 November and withdrawn the
  same day; the re-booking runs only on the reminder's own day before 09:00,
  and the simulator keeps the Mac's clock. #560 asks for a device run against
  the emulators that sets its own clock.
- **The banner and its tap.** Delivered at 09:00 in English; a tap, then
  **Open**, opened the dashboard scrolled to Upcoming Bills with the rule's
  row in view. **Pass.** No focus indicator was drawn on the row, and
  without Web Inspector whether it took focus is not read.
- **The device's sentence.** Two fixtures scanned, both read on the
  device: on each the device lane placed no
  category, so the dot read *No category could be suggested — please pick
  one* and `import.categoryFromDevice` was never shown. **Not reached.** The
  Japanese fixture's tendered cash was read as its total
  ([F41](../ui-audit/ledger-2026-11.md#f41-the-on-device-read-of-the-japanese-fixture-takes-the-tendered-cash-for-its-total));
  four more findings of the run are drafted in the same ledger, F37, F39, F40
  and F42.

### Run 2, on 28 November 2026

The same venue at `e34a7112`: journey 131 from 22:38 to 22:50 UTC on 27
November, at the pane's 1024 by 768 but step 4's 375 by 812, the pane
reported hidden while its page read `visible`; every clause was read from
the DOM, the components' signals and the database, and its eleven shots are
diagnostic-grade.

- **The dots (diagnostic-grade, the arm).** The arm answered
  `[{gemini:true,openai:false,claude:false},'gemini',true]`; the rows read
  `['e2e-131 numbered deli','food',0.72,'reported']` and
  `['e2e-131 unnumbered kiosk','transport',0.8,'model']`, the medium dot
  amber `rgb(180,83,9)` and the high one green `rgb(21,128,61)`, each name
  equal to its tooltip in en, ja and tc; one request, the text handle, both
  answers in its reply; the vendor read on the armed page `[]`.
- **A field's doubt (diagnostic-grade).** After the camera's hand-off the
  card read *-$15.00* with *Double-check this amount — no printed total was
  read, so it is added up from the lines that were*; retyped by real keys to
  16.40 and left by Tab, *-$16.40* and no flag, `fieldDoubt` undefined on the
  card and in `extractedTransactions()`.
- **The sort.** In ja a real click on *説明* gave `ascending`, the Latin rows
  A to Z, then *家賃* and *東京*; after the switch to tc the header *描述*,
  still `ascending`, the click counter 0, *東京* and *家賃* first.
- **A stale parse error.** At 1024 from en to ja and at 375 from tc to en:
  after the refusal `aria-invalid` `true`, described by *Enter a valid date.*
  or *請輸入有效的日期。*, the outline `rgb(186,26,26)`; after the switch the
  field empty and valid, `aria-invalid` `false`, with no keystroke logged.
- **The tab link (diagnostic-grade).** The router logged Start
  `/reports?tab=insights`, Cancel, Start `/reports`, End `/reports`; the
  strip and the page on Spending Patterns, focus on its tab, and a real
  Enter kept it.
- **The single-key switch.** Off: `aria-checked` `false`, the hint gone,
  `preferences.characterShortcuts` `false`; a real `n` and a dispatched `?`
  not prevented; Ctrl+K's palette holding the two chords and *The n and ?
  keys are off…*. On: a real `n` prevented and *Add Transaction* open. The
  hint had been dismissed on this origin before, so the browser's
  `homeaccount.shortcuts-hint-dismissed` was removed and the page reloaded
  first; the step now names that precondition.

**Journeys 101 and 120 again, under *When it runs*.** In the first pass
101.5, 101.7, 101.8 and 101.10 held what they prove; in the re-drive at
`85f9a75d`, 101.6 and journey 120's steps 4 and 5, which the first pass had
not driven, passed as written.

- **101.5.** *Aug 19 2026* invalid in ja with `DD/MM/YYYY`, the filter
  dropped and no `mat-error`. Its count clause read the window, not the
  list: `transactions().length` read 50, 20, 50 and 50 where the header,
  `totalCount()` and the count past the rules read 68, 20, 68 and 140, the
  window opening at 50 and capped at 100. The equality of *Aug 19 2026*'s
  count with *05/03/2026*'s holds on the household seed alone, whose rows
  begin in May; and the sentence after the Pass, *the outline alone, with no
  sentence*, has not described the page since `3cc7fde1`, the `.date-error`
  sentence *正しい日付を入力してください。* describing the field. The step
  now reads the header's count and says both.
- **101.6.** Quick add opened by `n` showing *28/11/2026*; after the switch
  to `{tc, auto}`, `[true, '2026/11/28', '開啟日曆']` on the same dialog and
  toggle, no error, the calendar in tc, the chip *本月新增: 電費*.
- **120.4.** Before Tab `['', 'false', '']`, after Tab
  `['Enter a valid date.', 'true', '']`, the outline `rgb(186, 26, 26)` once
  the pointer was off, the describing span 1 by 1 under
  `clip-path: inset(50%)` and `aria-live` `polite`, every rect of the grid as
  before and nothing scrolling sideways; at 375 the same three values.
- **120.5.** `[1, 'Close calendar', 'NOV 2026']`, then
  `[1, 'カレンダーを閉じる', '2026年11月']` and `[1, '關閉日曆', '2026年11月']` and
  back, the close button and the calendar's content the same elements.

**Found:** one defect, older than this branch and beside this record's
date field. **A filter date already touched shows its reason at the first
keystroke of a new entry**, while focus is still in it: on *開始*, touched by
earlier Tabs and emptied, one keystroke, `A` or `0`, read
*正しい日付を入力してください。*, `aria-invalid` `"true"`, in its polite live
span. 0191 says the reason shows once the reader has left the field; the
filters' gate, `startModel.touched && hasError('matDatepickerParse')`, holds
that for a first entry only, which is all 120.4 drives. It came with
`3cc7fde1`. Drafted for filing as
[F52](../ui-audit/ledger-2026-11.md#f52-a-filter-date-already-touched-says-it-is-refused-at-the-first-keystroke-of-a-new-entry).

A refused *From* drops the list's lower bound, 20 rows to 144 with *Month*
unpressed: read in both runs and judged in neither, it is left to the owner
(0207).

## Departures from the issue

- **Nothing is cancelled.** #554 proposes cancelling the pending reminder and
  scheduling it again; it is booked again under its own id, which replaces
  it.
- **"A row whose flagged field was edited carries no `fieldDoubt`" holds per
  field.** A row doubted on both fields keeps the reason for the one nobody
  edited.
- **The offline queue's bullet is closed as no gap.** The queue holds the
  image, not a category's id.
- **The *projected* blind spot is struck**, not guarded: it never was one.
  And the directive's pin is not new; its reason moved into its failure.
- **The door table and the sort's emulator case pass on arrival.** Each pins
  behaviour that already shipped, and its commit names the mutation that
  turns it red.
- **The reminder's acceptance is held by the unit and emulator cases on the
  native lane, not on a device** (#560).
- **The device run used the account already signed in on the simulator**,
  on the owner's word, not a test account as #554 asks.
- **The device's sentence was not reached**: the simulator's device lane
  placed no category for either fixture.
- **An off switch, not rebinding.** #554 restates *no shortcut can be
  rebound*; the switch meets WCAG 2.1.4, which no record had named, and
  rebinding stays a gap.
- **The value check is still a floor**, now drawn at the senders' imports;
  it is restated under Known gaps rather than closed.
- **A tab link that arrives while focus is on a tab moves focus**, which
  #554 does not ask; the browser run found it.
- **Beyond the issue**: the taxonomy file's loader refusing an import;
  calendars created in code; a scan that cannot close a call failing the
  run; the early tap listener's lazy read of the worker container; the
  switch reported as `character_shortcuts`; `FakeMediaMatcher`'s four copies
  folded into the shared helpers; and three JSDoc blocks outside the
  changed code that the change made false, each rewritten and nothing else:
  `CategorizedTransaction.categorySource` in `llm-provider.interface.ts`,
  `AnalyticsService.send()`, and `DYNAMIC_ANALYTICS_IMPORT_SELECTOR` in
  `eslint.config.js`, whose comment, that the registry check reads no module
  specifier, became its JSDoc.

## Things that only became apparent while building

- **A list of claim words fails both ways.** The first patterns let *the AI
  is sure*, 確信しています and 很有信心 through, and refused *the AI's
  confidence was 72%*, a plain quote. The rule became a claim word anywhere
  but inside a quote of the number, held per locale against a list of claims
  and of quotes in each language.
- **The emulator case's categorizer saw no categories.** `categories()` fills
  only once something subscribes to `loadCategories()`, and the wizard is
  built after the import, so both rows fell to the catch-all until the case
  loaded them first, as the adapter's callers do.
- **A spread keeps what a change set leaves out.** The card's `replaceRow`
  and `keepAllDates` merge over the old row, so the card writes `fieldDoubt:
  undefined`; a split and a merge build their rows and can delete the key,
  which the merge's spec required.
- **The offline drain is another service's door.** It had to leave the door
  table, named in its place.
- **iOS answers `getPending` with an ISO string** where the plugin's typings
  promise a `Date`; the spec books from both.
- **A refused pending read still records the language.** Holding the record
  back would make a list that always fails re-book everything ahead on every
  sweep, so such a request keeps its words (Known gaps).
- **The own-moment clause has a case after all.** Time passes while a
  re-booking sweep waits for the bills, so the nudge produced for 09:00 can
  be past at delivery while a change of zone left its request pending at
  22:00.
- **Six of the seventeen calendars the app declares sit outside a form
  field**: the filters' three hidden pickers, the period selector's two and
  the import card's. The rule's overview says *such as a `<mat-form-field>`'s*.
- **A string can hide a call, and a quote can open one.** The scan masks
  strings as well as comments, and a call it cannot close fails the run,
  since the misread quote that keeps it open can hide a calendar later in
  the file.
- **A quoted literal in a type counts as written.** `receipt_import`'s `path`
  values `camera`, `wizard` and `form`, and its `failure` values
  `nothing_extracted` and `queue_write`, are written by the senders' callers
  and quoted in the graph only in `ReceiptDoor`, `ReceiptFailureReason` and
  `ReceiptFailureClass`; deriving those unions from `AnalyticsEventParams`
  would fail all five.
- **The taxonomy in a `.ts` file quotes every value.** Unless it stays
  skipped and outside every graph, the value check passes trivially.
- **TypeScript names the alias, not the parameter.** The union spec's
  failure prints `Widened`, so its message does not claim to name the
  offending parameter.
- **A change of date format reaches the directive as a change of locale**,
  through `AppDateAdapter.follow()`, so one listener serves both.
- **Revalidating in a microtask alone let the reason be said again.** An
  input declared before its calendar was already written again, so the field
  described its reason once more, in the new language and in a live region,
  before the microtask cleared it; the directive calls at once and again.
- **No in-app link reaches a mounted `/reports`** today: the data hub links
  there from its own route. The follow is for a notification's link and any
  later one.
- **`focusTab` after the strip's render moves nothing**, since the render
  has already put the key manager on the opened tab.
- **A sandboxed frame throws from `navigator.serviceWorker`'s getter.** The
  early listener first read it as a default argument, outside its guard; a
  case that makes the getter throw found it, and the read is lazy now.
- **Fifty saves of last month's rows started fifty-one passes** and a
  hundred and two server reads, until the watch took only a write dated in
  the fortnight the gate reads, under the account it called quiet, with the
  recap on.
- **An account preference reaches `currentUser()` only once its write
  lands**, so the switch, read from the account alone, left `n` acting
  offline while it showed off; the service now holds the choice on the
  device first.

## Known gaps

### Review sentences

- **An off-scale number reads as certainty.** A categorizer that answers
  `confidence: 72`, where the prompt asks for 0 to 1, is clamped to 1, marked
  `reported` and reads *which was 100% sure of it*. Clamping, rescaling or
  reading it as no number is a decision not yet taken;
  `gemini.service.spec.ts`'s `'passes the model-reported confidence through,
  clamped to [0, 1]'` pins the clamp.
  *Closed by
  [0280](0280-a-confidence-off-the-scale-is-no-number.md):
  it is read as no number, so the row is marked `model` and the sentence
  quotes no percent.*
- **The dot is a 10px span with a tooltip and no tab stop**, older than this
  record; a keyboard reaches its sentence only through the accessible name.
  Not drafted.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  the dot is a hidden mark, the category button is described by its
  sentence, and a keyboard focus on that button opens it.*
- **Four emulator categorizer fakes still answer 0.9 with no mark**, a shape
  the real adapter never returns.
  *Closed by
  [0280](0280-a-confidence-off-the-scale-is-no-number.md):
  all four answer through the real `applyCategorizations`.*
- **No emulator case retypes an amount on a row with its reason.** The card's
  and the utilities' specs hold it, and journey 131 drove it.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  `import-wizard.smoke.spec.ts` retypes one and reads the row, the
  card and the stored document.*
- **No native reader has read the ja and tc sentences**, and no screen
  reader's own speech of the dot was heard.
- **No real provider's answer was read in a browser**: journey 131's
  categorizer was the in-page arm.
- **The device's sentence has never been read on a device**: on the
  simulator the device lane placed no category for either fixture.

### Reminders

- **A switch made on another device arrives at the next start.** The account
  document is read once, at sign-in (rejected above).
- **The web has nothing to re-book**, and a web reminder already shown stays
  in the words it was shown in (rejected above).
- **The re-booked reminder in another language was not read on a device**
  (#560).
- **A refused or empty pending read leaves that morning's request in its old
  words**, the language recorded all the same.
- **No case pins that a granted re-booking sweep reads the pending list
  exactly once inside `stillPending`**, and no run put a summer-time change
  of clock on the cases' dates.
- **A quiet week's nudge waits for the next sweep** when the expense is added
  on another device, or saved here while the gate is reading; a closed app
  runs nothing. An income row in the week before still starts a pass,
  though only spending there makes news.
- **The early tap's path was not shown in a browser**: 4.5 seconds after a
  load the service was already armed in journey 131, so the spec holds the
  early message. The nudge booked by an expense was not read on a device.

### The calendar

- **The comparison label stays in the language the calendar opened in**,
  with a range picker's two date descriptions; the gate fails any range
  picker until the directive is widened for it.
- **The directive reads `_componentRef`**, private in Material's types, and
  calls `_validatorOnChange()`, which they mark public; each has a spec that
  fails when it moves.
- **What the third rule cannot see**: a calendar created in code under
  another name, through an alias, a variable holding the class or a helper
  that wraps the call; by a call whose type argument holds a parenthesis; or
  after an unescaped quote outside a real string, such as a regex literal.
  There is none today.
- **No self-test holds which list `run()` files a finding under**; the
  evaluators have their cases. Whether a directive named in a call's
  `directives` relabels at run time rests on the typings, since nothing
  creates a calendar in code.
  *Closed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  the self-test runs the whole check over a small tree for each list. What a
  directive named in a call does at run time still rests on the typings.*
- **Of the ten calendar hosts, two were read after a switch**: the filters,
  in their spec, on the emulators and in the browser, and the household goal
  dialog in the browser. The other eight, the recurring dialog whose Save
  0182 named among them, rest on the directive's own cases.

### The taxonomy

- **The value check is a floor.** A quoted literal anywhere in the senders'
  graph counts, a type included: `none` is quoted in 4 of the 47 files of
  `receipt_import`'s graph. A value a sender's caller hands in passes only
  where a type quotes it, and a word filed under the wrong event of one
  parameter's cell passes the union.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a literal counts within two imports of a sender, not anywhere in
  the graph.*
- **What the template rule cannot see**: a template kept in a constant or
  imported, a component's host bindings, a decorator imported under another
  name (`Component as C`, `core.Component`). A `//` inside a binding is not
  blanked and fails closed.
- **A hyphen in a cell's range reads as two values**; only an en dash
  expands. A parse error in the taxonomy is reported at the next token's
  line.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a hyphen makes a range, and a missing comma is reported at its own
  line.*
- **The main section's wiring is held by the live run alone**: the
  self-test holds the pure checks, and the loader's cases run on synthetic
  files.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the main section is `run()`, and the self-test runs it.*
- **A value cast past its type** is held only by the runtime drop.

### The rest

- **Settings' `?panel=` is read once**, on arrival.
  *Closed by
  [0298](0298-three-small-holds.md):
  Settings follows it while it is open, which this record had turned down. No
  link reaches a mounted Settings with a panel to open, but Back and Forward
  do.*
- **Budgets' tab link leaves focus on the old tab**, as Reports' did
  (F13).
- **The single-key switch made on another device** reaches this one at its
  next profile read; `AuthService` holds no live listener.
- **No shortcut can be rebound**, and the palette lists destinations, not
  content.
- **A notification was never tapped in a browser**: the worker's
  `notificationclick` cannot be raised there, and journey 131 dispatched its
  message.
- **Journey 120 was driven in part on the final tree.** Run 2 drove its
  steps 4 and 5, the parts this record's date field touches, and 131's
  fourth step and 125's ninth read 120.4's after-Tab half and 120.5's close
  button again; 120.2's sort rests on 131's third step, and steps 1, 3 and
  6 rest on journey 120's own earlier runs.
