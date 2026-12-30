# Dates and period windows

Every date boundary in the app is computed by
`src/app/core/utils/transaction-date.utils.ts`. Nothing else builds one. That
rule is the whole of
[ADR 0026](ADR/0026-every-period-window-comes-from-one-helper.md): four
confirmed bugs (#167, #171, #173, #174) were each a defect in a private copy of
arithmetic this module already had.

This page is about computing a date. *Rendering* one for a reader — which
language's field order and month names it wears — is a separate concern, in
[locale-formatting.md](locale-formatting.md).

## Local parts, always

A date is read and written through its **local** parts — `getFullYear()`,
`getMonth()`, `getDate()` — never through `toISOString()` and never by parsing
a date-only string with `new Date(...)`.

`new Date('2026-08-01')` is UTC midnight by language specification. West of
UTC that instant is 31 July, so a receipt dated the 1st filed into the previous
month's budget, comparison and snapshot; east of UTC the export leg produced
the opposite shift. That is #174, and the fix is that `parseDayKey` /
`parseDateInput` are the only doors a date-only string comes through.

A date a person **types** is the third door, `parseTypedDate`
([below](#a-typed-date)). The date pickers read typed text through it, and
read a date-only string handed to an input through `parseDayKey`, so
neither reaches the platform's parse.

The consequence to keep in mind: day-of-week and day-of-month are a function of
the runtime's IANA zone. Anything that *persists* one of those results records
the zone alongside it (the insight snapshots do).

### Anything the app did not compute is untrusted input

A model's JSON, an on-device OCR extraction, a CSV cell, a queued row, a
restored backup, a query param — none of these is a date until `parseDateInput`
or `parseDayKey` has read it, and both answer `null` rather than an Invalid
Date. That matters because an Invalid Date is *truthy*: the receipt form's
`primary.date || new Date()` fallback never fired, and the datepicker rendered
blank with no error to explain it (#248).

The receipt prompts pin the reply at `YYYY-MM-DD`, so this is the ordinary
path through `parseReceipt`, not an edge case.

The text Vision returns on a device has no such pin. Where no model structures
it, `receipt-text-parser.ts` finds the date: three numbers parted by one to
three marks or spaces, year first or year last, built with
`localDateFromParts`. A cased letter, a currency sign and a colon part no date,
nor does a line break, but for a year wrapped onto the next line. The colon,
plain or fullwidth, is there because it joins the parts of a time: both
`10:15:26 01/15/2026` and `01/15/2026 10:15` are 15 January 2026, where a colon
read as a mark would make 15 October of each. It has two costs. A date whose
own marks are colons (`2026:01:15`) is not read, so its row is dated today and
asked about. And a time with seconds, which is no date, stays among the figures
an amount is looked for in, so on a receipt that prints no currency mark a part
of it can be read as the amount, flagged
([receipt-import.md](receipt-import.md#where-the-amount-comes-from),
[ADR 0286](ADR/0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)).

Two runs that look like a date may hold a price instead. A four-digit number
before a figure with two decimals (`2025 1.10`) is a code and its price or a
year apart from its month and day, and nothing tells them apart: it is graded
0.3, under the bar, so the date is asked about. After a word on its line it
gives way to a date printed whole, and that one is graded 0.3 as well: the run
that gave way may be the receipt's own date behind its label (`Datum 2026
1.15`), and the other the day a member joined, or a card's digits beside an
amount. At the start of its line it is taken for the receipt's date, and gives
way to none but a year-first date printed above it, so the day a member joined
or a *best before* does not date the purchase. And a run that holds a whole
price before its currency sign and a parenthesis
(`(2) 12,10 €`) is a count and a price, and no date, where every other figure
printed is money after it that repeats that price, or there is none. Beside any
other figure, the items above it included, it stays a date, at 0.3
([ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)).

A day that leaves the app and comes back — the transactions page's `date` query
param is the one that exists — is written with `dayKey` and read with
`parseDayKey`. They are exact inverses; a private copy of either half is how
that round trip came to write local and read UTC.

### An import door resolves a date before it writes one

`parseDateInput` answers "is this a date". Every wizard door — the receipt
lanes, the CSV parse and the JSON backup file alike — and the offline queue
have a second question, "is this date worth writing", and `resolveImportDate`
in `core/utils/import-dto.utils.ts` answers it. It calls
`parseDateInput` and adds the confidence rule: a value nothing can parse, one
the reader graded below `VERIFY_FIELD_THRESHOLD`, or — for a graded row only —
one that parsed cleanly but lands more than a day ahead or more than ten
calendar years back, resolves to `new Date()`, and the review step marks the
row `dateAssumed` (the implausible case also marks `dateImplausible`, so the
review tooltip can say which kind of doubt it is). A value nobody graded keeps
its parsed date, however far off it reads — absent confidence means nobody
looked, not that the reader was unsure, and the same gate applies to the
plausibility check: an ungated window would redate every row of a years-old
CSV backup to today on re-import. A graded value inside the plausible window
and at or above the bar keeps its parsed date too.

"Now" there is the instant, deliberately **not** `startOfDay(now)`: a parsed
date lands at local midnight, so only the actual instant sorts strictly above
every other row dated today in a newest-first list, which is the point of moving
the row at all. The helper does now build a window and compute a boundary — a
day ahead of `now`, ten calendar years behind it, the latter via
`setFullYear` rather than a millisecond constant so leap years cannot drift
it — but it is not this module's kind of window: there is no `DateWindow`, no
calendar alignment, nothing a period selector could reuse. It still lives
beside the mapper rather than in this module because what it decides is only
ever "is this the date, or is this now," never a bound anything else compares
against.

What the helper decides is no longer the last word on the row. The review card
**lets the reviewer answer** rather than only marking: the resolved date is a
button that opens a picker seeded on the row's own day, and a receipt row
dated on any day but today is a question that must be answered — kept as read,
or re-dated — before Continue and Import will move. The answer clears the
marks and the grade the resolver set, and `datedToday(date, now)` in
`core/utils/import-review.utils.ts` is what "today" means for that question:
the local calendar day through `dayKey`, so a day picked today counts as
today even though the resolver's own substitution is the instant.

See [ADR 0074](ADR/0074-a-date-the-scan-cannot-vouch-for-lands-on-today.md),
[ADR 0080](ADR/0080-an-impossible-date-lands-on-today-however-well-it-was-read.md),
[ADR 0100](ADR/0100-a-receipt-dated-before-today-is-a-question-the-reviewer-answers.md)
and [receipt-import.md](receipt-import.md).

## Keys

| Helper | Shape | Notes |
|---|---|---|
| `dayKey(date)` | `2026-08-01` | Sorts lexicographically = chronologically |
| `monthKey(date)` | `2026-08` | Same |
| `parseDayKey(value)` | `Date \| null` | Exact inverse of `dayKey`; rejects `2026-02-31` |
| `parseMonthKey(key)` | `{ year, month } \| null` | `month` is 0-11, to match `Date` |
| `parseDateInput(value)` | `Date \| null` | For untrusted input: model JSON, CSV cells, queued rows, and the `{ seconds, nanoseconds }` map a backup file carries |
| `parseTypedDate(text, order)` | `Date \| null` | For what a person typed into a date field, in the order their format names the fields (`ymd`, `mdy`, `dmy`); [below](#a-typed-date) |

`dayKey` and `monthKey` are the only places a day or month key is built, and
`dayKey` is built on `monthKey`. A caller that wants the parts splits the
key: `DateFormatService`'s numeric patterns take `dayKey(d).split('-')`. The
search context's `today` is `dayKey(new Date())`, and the widget snapshot's
`monthKey` is `monthKey(now)`. Each of the three had its own `padStart` copy
until [ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md).
`grep -rn "padStart(2, '0')" src/app --include='*.ts' | grep -v spec` prints
the two helpers and two hex encoders, and nothing else.

`parseDayKey` rejects a well-shaped date that does not exist rather than
falling through to the platform, which does not reject it either —
`new Date('2026-02-31')` is 3 March in V8. Having recognised the format, a date
the receipt never named is better reported than quietly moved.

`parseDateInput` reads one object shape besides a `Date`: `{ seconds,
nanoseconds }`, which is what a Firestore Timestamp becomes once a backup has
been through `JSON.stringify` — no `toDate` left on it, and the shape a
restored row's date arrives in. Only a finite numeric `seconds` makes that
reading, so nothing else object-shaped starts answering; the sub-second part
is dropped to whole milliseconds and ignored entirely when it is not a number,
because a hand-edited field must not turn an instant `seconds` states plainly
into NaN. An out-of-range `seconds` is null rather than an Invalid Date.

### A typed date

Which of `08/09/2026`'s two numbers is the month is the reader's format, not
something the digits say, so `parseTypedDate` takes the field order as an
argument and has no default. `DateFormatService.parseDate` supplies it: the
stored pattern's order, or under `auto` the order the language's own short
date prints in, read off `Intl` by `LocaleFormatService.fieldOrder()` (`mdy`
in en, `ymd` in ja and tc). The app's date adapter calls it for every
picker ([locale-formatting.md](locale-formatting.md#what-a-datepicker-shows-and-reads)).
It builds the date from parts, never with `new Date(text)`:

- The text is NFKC-normalised first, so full-width digits and separators
  read as the ASCII they stand for, and one trailing `日` is dropped.
- A strict `YYYY-MM-DD` is read by `parseDayKey`, as that local day, in
  every order: ISO is not an order a format chooses.
- Anything else must be exactly three numeric fields, split by whitespace or
  by one of `/ . - 年 月 ・ ー 。`, one separator per gap. The last three are
  what a Japanese keyboard types for `/`, for `-` and for `.` (its full stop)
  in kana mode, which NFKC does not map; it folds a half-width `｡` into `。`.
- A leading four-digit field is the year, and the other two are month then
  day, in every order. Otherwise the order places the fields, and a
  two-digit year is `20YY`.
- Month and day are not limited in length: `8/019/2026` is 19 August under
  `mdy`.

Refused, as `null`: no year (`8/19`), a word (`Aug 19 2026`), a one- or
three-digit year, a doubled separator (`2026//8/19`), a fourth field, and a
day that does not exist (`2026-02-31`, `31/02/2026` under `dmy`), which
`localDateFromParts` refuses on the round trip. The adapter turns that
`null` into an Invalid Date, because Material counts a `null` as a valid
empty value and would never report the text; an empty field is `null` and
no error.

The adapter's `deserialize`, which reads a value handed to an input, takes a
date-only string through `parseDayKey` as well, so a `2026-02-31` handed to a
picker is invalid rather than `new Date`'s 3 March, and its `toIso8601`
writes an input's `min` and `max` with `dayKey`, from the local day
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).

## Windows

A `DateWindow` is `{ start, end }`, **inclusive at both ends**. Every window
this module returns opens at local midnight and closes on
`23:59:59.999` of its final day.

| Helper | Window |
|---|---|
| `startOfDay` / `endOfDay` | One local day |
| `monthWindow(date \| { year, month })` | One calendar month |
| `yearWindow(year)` | One calendar year |
| `weekWindow(date)` | Monday through Sunday |
| `periodWindow(option, now, custom?)` | A named selector period |
| `clampWindowToNow(window, now)` | Any window, narrowed to end-of-today |
| `previousPeriodWindow(selection, now)` | The dashboard's comparison window |
| `budgetPeriodWindow(period, anchor, now)` | The budget period containing `now` |

Shifting is done with `addDays` and `addMonths`, both of which rebuild from
local parts. Adding `86_400_000` ms lands an hour out across a DST transition,
which is enough to move a date to the neighbouring day; `wholeDaysBetween`
normalises to UTC midnight before subtracting for the same reason.

`addMonths` clamps the day to the length of the month it lands in, so
31 January plus one month is 28 February. Shifting first and clamping after
cannot work — the overflow has already spilled into March before anything reads
February's length. That is #167.

### The selector emits full calendar bounds

`periodWindow` is the origin of every period in the app, and it does **not**
care whether the period has finished: `thisMonth` on the 3rd still runs to the
end of the month. Consumers with to-date semantics narrow it themselves, with
`clampWindowToNow`.

That split is deliberate. A window that silently stopped at today would make
"this month" mean something different depending on when it was read, and the
reports tab genuinely wants the whole month for its month-over-month axis.

### The comparison window truncates

The dashboard clamps its current window to end-of-today, so its *comparison*
window has to be cut to the same elapsed span. Comparing part of this month
against all of last month reads as a large false decline for roughly the first
25 days of every month, and the generated summary asserts it. That is #173, and
`previousPeriodWindow` is where the truncation lives — it shifts the clamped
end back a whole number of months with `addMonths`, so a window clamped to
31 March compares against 28 February.

A period that has already closed keeps its whole calendar bounds; there is
nothing to truncate.

### Budgets anchor on their start date

Budget periods are not calendar-aligned. A monthly budget started on the 15th
runs the 15th to the 14th, a weekly budget started on a Tuesday runs Tuesday to
Monday, and a yearly budget runs from its start month and day.

The anchor day is clamped to the length of the month being tested **before** it
is compared against today. Comparing against a raw day 31 in February rolled
the period back to January and ended it on 27 February — so 28 February
belonged to no period at all, and an expense that day counted against nothing
and raised no alert. That is #171. The end of a period is computed as one
millisecond before the next one opens, rather than as a second date, so
consecutive periods cannot overlap or leave a gap.

`budgetPeriodKey` labels a period: `2026-W33`, `2026-08` or `2026`.

## Where the boundaries are asserted

- `transaction-date.utils.spec.ts` — the unit specs, including one regression
  spec per issue. Run under `TZ=America/New_York` and `TZ=Asia/Tokyo` by
  `npm run test:dates`, because at offset 0 a local bound and a UTC bound are
  the same instant and no assertion can tell them apart.
- `period-window.smoke.spec.ts` — the same bounds against the Firestore
  emulator, where a real `Timestamp` comparison decides what is inside a
  period. Seeded on the first millisecond of a month, the last, and one
  millisecond past the end.
- `recurring.service.smoke.spec.ts` — the forecast horizon against a stored
  `Timestamp`, seeded late on the last day the chart draws.
- `weekly-recap.utils.spec.ts` and `weekly-recap.service.spec.ts` — the week
  the recap speaks about, its Monday key, and the 09:00 nudge moment. The
  recapped week is derived by stepping back from the current one, so at offset
  0 the step and the boundary agree by coincidence; the two non-UTC zones are
  what tell them apart ([weekly-recap.md](weekly-recap.md)).
- `weekly-recap.smoke.spec.ts` — those bounds against stored `Timestamp`s,
  seeded on the first and last milliseconds of the recapped week and one
  millisecond outside each.
- `upcoming-bills.component.spec.ts` — the Upcoming card's days, keyed by
  local day. Two occurrences an hour apart across local midnight are two
  days. A UTC-keyed grouping folds them into one at any offset but zero, so
  on a UTC runner the case could not fail. The spec joined `test:dates` with
  the card's bill links, whose cases date every row at noon so that no
  zone's midnight or DST change moves it to another day.
- `household-ledger.service.smoke.spec.ts` — the rows two members shared
  into their household, read back as copies through each member's
  generation-filtered query of the household's ledger, with the rules live,
  for a whole local month. The owner's shared rows sit on the first and last
  milliseconds of that month and one millisecond outside each. Its unit spec,
  `household-ledger.service.spec.ts`, checks that a period ending mid-morning
  is still read through the last millisecond of its final local day.
- `household-plans.utils.spec.ts` and `household-plans.service.spec.ts` — a
  household budget's window in the viewer's zone (`householdBudgetWindow`,
  built on `budgetPeriodWindow`). Monthly, weekly and yearly windows, and an
  end date inside one, run from the first local millisecond through the last
  millisecond of the final local day. A copy on either of those milliseconds
  counts, and one a millisecond outside does not. The service spec pins the
  bounds of the ledger listener that reads the window.
- `household-plans.service.smoke.spec.ts` — the same window against stored
  `Timestamp`s, through the rules. Members' shared rows are seeded on its
  first and last milliseconds and one millisecond outside each, while the
  page's period is the month three before the current one, so the window is
  read by a listener of its own.
- `app-date-adapter.spec.ts` — what a picker shows and reads: a typed date,
  ISO or in the reader's order, is its local day; a date-only string handed
  to an input is its local day; and an input's `min` and `max` come from
  the local day, not the UTC one. At offset 0 a UTC midnight and a local
  one are the same instant, so the spec is in `test:dates`.
- `insight-chips.service.spec.ts` — last month's fold, read from the six
  months the chips read, against the totals the service's own live read
  answers, with rows on UTC midnights either side of each bound ("folds last
  month from the six months the chips read to the totals its own live read
  answers, at each bound and for each kind of row").
- `transaction-query.utils.spec.ts` — an `endDate` clause's end-of-day
  bound, and the matcher that holds a row against the clauses the query
  sends (`` `keeps and drops a row by ${field} as the clauses the query sends
  for it do` ``, a case per field). Both hold cases the delete's count
  brought
  ([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md))
  that only the UTC unit run ran until they joined the list
  ([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)):
  `endDate`'s bound taken with `setUTCHours` failed three cases in New York
  and in Tokyo, and last month's fold started at UTC midnight failed the fold
  case in both, while UTC stayed green. The list holds 26 specs.
- The `test:dates` include list is the enumeration of unit specs whose
  assertions depend on the zone, and `test:smoke:dates` is the same statement
  for the emulator suite — `period-window`, `transaction.service`,
  `recurring.service`, `reminder.service`, `weekly-recap`,
  `household-ledger.service` and `household-plans.service`, run under
  `TZ=America/New_York` and `TZ=Asia/Tokyo` inside one `emulators:exec` by
  `npm run smoke:dates` (ADR 0050). Anything asserting a calendar day or a
  window bound belongs in one of the two lists; a spec left out of both is
  only ever run at one offset. A lone `test:dates` run prints no browser
  console line, `WARN:` or `ERROR:`, in either zone, and a run that prints
  one fails: `test:dates` runs `ng test` through `scripts/quiet-run.mjs`,
  which exits 1 when the command passed but its output held a line whose
  own level is `WARN: ` or `ERROR: `, listing each such line once with
  advice on holding it, and keeps a failing command's own exit code. Its
  28-case self-test runs first, in the same npm script. A case that makes the
  code under test warn on purpose spies the console and expects its line.
  The household and export specs do it through `quietConsole`
  (`core/services/testing/console-quiet.ts`), which holds back only the lines
  that start with a prefix the spec names and passes every other line on, and
  they check after each case that every line held back was read
  (`expectEveryHeldLineRead`). A spec that joins the list expects the lines
  its cases cause, or the run fails. Karma's own three font
  `WARN [web-server]: 404` lines still print, and pass: they put a bracket
  between the level and its colon
  ([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md),
  [ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
  `test:ci` and `smoke:dates` are not wrapped, so the silence is the date
  list's alone.
- `import-dto.utils.spec.ts` is left out **on purpose**, and this is the
  place that says so, so it is not re-filed. Every `resolveImportDate` case
  there freezes the clock with `jasmine.clock().mockDate` and then compares
  an instant, or delegates to `parseDateInput` and compares against its
  answer for the same string; the function's only calendar arithmetic is
  built from the same frozen `now` on both sides. No zone can change an
  outcome, so running it under the two zones would prove nothing it does not
  already prove at one offset
  ([ADR 0080](ADR/0080-an-impossible-date-lands-on-today-however-well-it-was-read.md),
  restated by
  [ADR 0123](ADR/0123-the-unit-sweep-is-silent-on-a-normal-path.md)).
- `receipt-text-parser.battery.spec.ts` is left out **on purpose** too. It
  records each receipt's amount, grade and direction and never a day, and its
  readings are the same at both offsets and under either day/month order. It
  holds the clock at 30 October 2026, because the future-date guard decides
  some of them: read day first, `23.01.27` is a date to turn down only until
  22 January 2027. The parser's dates are asserted in
  `receipt-text-parser.spec.ts`, which is in the list
  ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

### The audit greps

`npm run dates:check` (`scripts/check-dates.mjs`) runs all five of them in CI,
and a sixth that is not arithmetic, [below](#a-date-printed-past-the-date-writers).
Run them by hand too when touching anything date-shaped; the grep is still the
faster way to read the surrounding code.

These should return **nothing in production code** outside this module. Every
one of them has caught a real bug, which is why it is listed rather than
described:

```
grep -rn "23, 59, 59\|setHours(23" src/app --include='*.ts'
grep -rn "getMonth() + 1, 0" src/app --include='*.ts'
grep -rn "toISOString().split" src/app --include='*.ts'
grep -rEn "getTime\(\) [+-] .*24 \* 60 \* 60 \* 1000" src/app --include='*.ts'
```

Specs match all four freely — an expectation literal is not arithmetic, about
fifteen suites build their bounds that way on purpose, and `reminder.service.spec.ts`
spells a staleness horizon as `61 * 24 * 60 * 60 * 1000` in three places. So
`dates:check` reads production code only, and exempts
`core/utils/transaction-date.utils.ts` from the first two greps and from neither
of the others: the module is where an end-of-day and a month end are meant to be
written by hand, and it has no more business than anyone else taking a UTC day
key or stepping a day in milliseconds.

This last one cannot be zero, because cloning a `Date` looks the same as parsing
a string. Read every hit:

```
grep -rEn "new Date\([a-zA-Z0-9_$]+\.(date|startDate|endDate)\b" src/app --include='*.ts'
```

Allowed today, and why. `check-dates.mjs` holds the same three rows **with a
count**, and the counts may only go down: a sixth clone in a file already listed
here is a deliberate edit to both tables in one commit, not a hit that hides
behind a file name.

| Hit | Count | Why it is fine |
|---|---|---|
| `recent-transactions.component.ts` | 1 | cloning a value already typed as a `Date`, not parsing a string |
| `insight-card.component.ts` | 2 | the legacy-ISO-instant fallback, reached only after `parseDayKey` returns null |
| `import-review.utils.ts` | 2 | `CategorizedImportTransaction.date` is typed `Date` (`import-history.model.ts`), so `blankImportRow`'s `new Date(after.date)` and `splitImportRow`'s `new Date(row.date)` both clone; recorded here for the first time when `dates:check` landed |

Anything else is the #174 shape and should go through `parseDateInput`.

### A date printed past the date writers

A date in figures is written by `DateFormatService`, which reads the
account's *Date format*, and a worded one by `LocaleFormatService` or the
`localeDate` pipe ([locale-formatting.md](locale-formatting.md),
[ADR 0229](ADR/0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md)).
`dates:check` reads two ways round them:

```
grep -rn "toLocaleDateString(" src/app --include='*.ts'
grep -rEn "localeDate\s*:\s*['\"]short['\"]" src/app --include='*.html' --include='*.ts'
```

The first is read in production TypeScript, comments blanked. The second is
read in every template, a `.html` file or an inline one: `'short'` is the
pipe's one style that is all figures (year, month and day, each numeric),
and no template passes it since the duplicate warning's date moved to
`formatDate`.

This one is a ratchet, like the clone table above, because the calls that
stand cannot be told from the defect by their text: whether a call prints
figures or words sits in its options, which may be on another line. Eight
calls stood when the check landed, in six files, and each words a month or a
year in the app's locale. `check-dates.mjs` holds them in `PRINTED_DATES`
with a count: a call in a file with no row fails, a file holding more than
its row fails, and a row left higher than its file fails as stale, so the
counts only go down. `node scripts/check-dates.mjs --print-baseline` prints
the map for the current tree
([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).

| File | Count | What it prints |
|---|---|---|
| `insights-tab.component.ts` | 1 | the Patterns window's month names, a short month and a year |
| `snapshot-compare.component.ts` | 1 | a compared snapshot's month, a long month and a year |
| `snapshot-timeline.component.ts` | 1 | a timeline snapshot's month, a short month and a year |
| `monthly-comparison.component.ts` | 1 | a chart month's label, a short month and a year |
| `spending-analysis.component.ts` | 2 | the trend chart's month label and its day label |
| `period-selector.component.ts` | 2 | the selector's own label, a year alone or a short month and a year |

Two files are exempt by name, in `DATE_WRITERS`, because they are where a
date is meant to be written: `core/services/date-format.service.ts`, whose
`formatRelativeDate` words an older day's month with `toLocaleDateString`,
and `core/services/locale-format.service.ts`. A helper beside either is
feature code like any other.

## Known gaps

- **The greps run; the judgement still does not.** `dates:check` enforces the
  five shapes of arithmetic above and counts the dates printed past the date
  writers, so a new instance of any of them fails CI rather than shipping
  green — what it cannot see is a shape nobody has written a grep for, the
  same arithmetic split across two lines, a day step hidden behind a
  `DAY_MS` constant, or a date printed by another road: `toLocaleString`
  with date options, `new Intl.DateTimeFormat`, date-fns `format`, Angular's
  `date` pipe, `LocaleFormatService.formatDate(x, 'short')` called in code,
  or a `'short'` handed to the pipe through a variable. The printed-date
  count does not know figures from words: a recorded call whose options turn
  numeric keeps its row. `eslint.config.js` still has no date rule. Two
  sweeps' worth of stragglers (#248, #266, #267) is what reviewer-only greps
  cost; see ADR 0032. `dates:check` came with ADR 0145 (#435), which narrowed
  this gap to what the greps cannot see.
- **Weekly budgets label with an ISO week but window on their own weekday.**
  `budgetPeriodWindow('weekly', …)` runs from the anchor's day of the week,
  while `budgetPeriodKey(…, 'weekly')` is an ISO week number, which always
  starts on a Monday. The two only line up for a budget that started on a
  Monday. The label is display-only in `BudgetSummary` and is never parsed or
  persisted, so this is a cosmetic mismatch — preserved rather than corrected,
  because changing it would move a rendered value under cover of a refactor.
- **The weekly label is unpadded.** Week 5 renders `2026-W5`, not `2026-W05`,
  so a set of them does not sort lexicographically. Same reasoning as above.
- **The upper bound widened by 999 ms.** The period selector and the dashboard
  used to emit `23:59:59` flat while the utils used `.999`, so the same named
  period had two different ends depending on who asked. Unifying on `.999` is
  strictly more inclusive: a transaction posted in the final second of a month
  is now inside the month it belongs to.
- **A yearly budget anchored on 29 February moves to 1 March** in a common
  year, because that arm builds its date directly rather than through
  `dateAtClampedDay`. Pre-existing behaviour, kept as it was; the monthly arm
  does clamp.
- **`defaultBudgetStart('weekly', …)` is Sunday-based** while `weekWindow` is
  Monday-based. The former is a suggested anchor the user can overwrite, not a
  reporting boundary, so the two are not required to agree — but it is easy to
  read as an inconsistency.
- Nothing here is calendar-aware beyond weekends: `DEFAULT_WEEKEND_DAYS` is
  Saturday and Sunday for all three shipped locales, and there are no
  public-holiday concepts.
