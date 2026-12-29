# Dates and numbers in the chosen language

Translating the strings is half of a language. The other half is the values
beside them — 19 Aug 2026 against 2026年8月19日, `1,234.6` against `1.234,6`.
This page is how the app formats those, and where it deliberately does not.

The reasoning and the rejected alternatives are in
[ADR 0058](ADR/0058-a-formatted-date-follows-the-chosen-language.md), and
for the date pickers and amounts in
[ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md),
for a share in [ADR 0226](ADR/0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md) and for a range in [ADR 0229](ADR/0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md).
Word translation is [i18n.md](i18n.md); date *arithmetic* — boundaries,
windows, zones — is [dates.md](dates.md) and is a separate concern from
rendering.

## One chokepoint

`LocaleFormatService` (`src/app/core/services/locale-format.service.ts`) is
the only place a user-facing date, number or file size is formatted. It
resolves the active language to a BCP 47 tag through
`TranslationService.getIntlLocale()` (`en` → `en-US`, `ja` → `ja-JP`,
`tc` → `zh-Hant-TW`) and owns the `Intl` formatters.

Formatters are memoized per locale **and** option set. They are reached from
impure pipes that run on every change-detection cycle, and constructing an
`Intl.DateTimeFormat` is expensive relative to formatting with one.

The service's spec reads most of what it expects off the runtime's own CLDR
data, through `Intl`, rather than hardcoding the strings, since the exact
glyphs move between ICU versions: what it pins is that the service agrees with
`Intl` for the active locale, and that two locales really differ.

### Text is ordered by the account's collator

`compare(a, b)` orders two pieces of text as the account's language orders
them, with an `Intl.Collator` kept per locale beside the formatters. A bare
`localeCompare` orders by the device's language instead, so a list an account
reads in Japanese on a phone set to English was ordered as English orders it.
The transaction list's description sort and the review card's category menu
use it; it reads the locale signal, so a computed that sorts with it re-sorts
on a switch of language, with no second click on the header. An account in
Traditional Chinese sees Han text before Latin, by stroke; one in Japanese
sees it after, by reading. Comparisons of ids and keys stay bare, since no
reader sees their order ([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)).
On the emulators, `transaction-sort.smoke.spec.ts` "orders descriptions
through the Description header in the account's language, and re-orders on a
switch": at 1440 px it clicks the header and reads *apple*, *家賃*, *東京* in
en, then switches to tc and reads *東京*, *家賃*, *apple* with no second click
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
No gate fails a bare `localeCompare`.

### Dates take a named style, never a pattern

`short`, `medium`, `long` — a closed set, deliberately. `MMM d, yyyy` hard-
codes English field order and an English separator, which is the defect this
service exists to remove; a name lets `Intl` order the fields the locale's own
way. `formatDate` accepts a `Date`, a Firestore `Timestamp`, or a string or
number one of those round-tripped through, and renders an absent or
unparseable value as the empty string — a binding is not the place to surface
bad data as "Invalid Date".

### Numbers keep Angular's digitsInfo

`'1.0-2'` still means "at least one integer digit, zero to two fraction
digits". The vocabulary was kept because every call site already speaks it and
the meaning is exact; only the rendering moved. A malformed string is ignored
rather than thrown on.

Currency is **not** here — `CurrencyService.formatCurrency` owns it, because
an amount needs its currency code and that currency's decimal rules. It
formats in the active language too, and a template reaches it through
`localeCurrency` ([below](#in-templates)).

`formatCurrency` builds one `Intl.NumberFormat` for a language and a currency
and keeps it, in a map keyed by the two together, so a table's cells and a
tooltip's hovers do not each build one, nor a second to learn the currency's
decimal places. A change of language is a new key. A code `Intl` refuses is
never kept: it is written with its symbol and a fixed figure each time.

A chart's figures are formatted from inside the Chart.js callbacks. An axis
tick keeps the short form, the currency's symbol and
`formatNumber(Number(value))`. A tooltip's money line prints what the chart's
table prints, through `formatCurrency(value, currency)`, on Forecast, on
Spending Analysis and on Monthly Comparison alike, whose table is *Monthly
Details*; the savings rate keeps one decimal and a percent sign, and
Forecast prints no line for a point with no finite value, as its table
leaves the cell empty. The callbacks read the language when they run, not
when the options are built, so a chart redrawn after a language switch
follows it
([ADR 0302](ADR/0302-a-charts-tooltip-prints-its-tables-figure.md);
[ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)).

A currency's decimal places are its own in every one of them: none for the
yen, two for the dollar, three for the Kuwaiti dinar and the Bahraini
dinar. `currency.service.spec.ts` reads *KWD 1,234.568* and *BHD 0.500*
through `formatCurrency` in en-US, ja-JP and zh-TW, and each chart's spec
reads a dinar point's tooltip beside its table's cell.

### A share is a whole percent

`formatShare(percent)` writes a share of a total, already multiplied by 100,
as its rounded whole number in the language's digits and a `%`. A share
above zero that rounds to nothing reads `common.shareUnderOne` (*<1%*,
*1%未満*, *不到 1%*), so money spent never reads *0%*; only exactly nothing
does. A negative is its rounded value, and an absent or non-finite value is
the empty string. Spending Analysis, Category Breakdown's row and its *%
of Total*, the dashboard's list with its spoken names and tooltip, By
Country and Recurring all read it, the templates through the `localeShare`
pipe ([ADR 0226](ADR/0226-a-share-of-a-total-is-written-one-way-and-a-share-above-nothing-never-reads-0.md)). The exported files' tables and an insight's
sentence keep their own figures.

### A side's figure carries its sign joined

`signedFigure(sign, amount, figure)` in `core/utils/money-display.utils.ts`
writes a figure that stands for one side, income or expenses: the sign, a
WORD JOINER (U+2060), then the figure as `formatCurrency` wrote it, so no
line breaks after the sign. A zero carries no sign, so an empty side reads
a bare zero. A figure that already starts with a minus keeps its own,
joined through `pinLeadingMinus`, and takes no second sign. The import's
summary step, Import History's totals and the duplicate warning's rows read
it; the summary's figures and Import History's totals carry `appFitText`,
since a figure that cannot break after its sign must fit its box
([ADR 0230](ADR/0230-a-sides-figure-carries-its-sign-joined-and-a-zero-carries-none.md)).
The list rows' `signedAmountText` writes the same joiner between its sign
and its figure, on a transaction row and on the review card's amount
([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).

### Times take the locale's own clock

`formatTime` renders the hour and minute in the active language's convention
(`9:05 PM` in `en`, `21:05` in `ja`) and does not pad the hour, because
padding is a choice the locale makes for itself. Same input and empty-string
contract as `formatDate`. The two rows that show a day and a time put them
together differently. Import History writes `DateFormatService.formatDate`
and `formatTime(date)` with a space between, on a record's header and,
through `formatDateTime`, in its buttons' names
([below](#a-range-and-a-date-with-its-time)). The security activity list passes
its relative day and the time through the translated `settings.activityAt`
pattern (*{date} at {time}* in `en`), so each language orders and joins them
its own way. Both used to call `toLocaleTimeString` with a two-digit hour,
from two different locale sources
([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)).

### File sizes take Intl's units, and the catalog's word for a byte

`formatFileSize` writes whole bytes below 1024, then kB, MB and GB to one
decimal place, each step 1024 of the one before. It steps on the figure as it
will be written, so 1,048,525 bytes reads `1 MB` rather than `1,024 kB`. From
a kilobyte up the unit is `Intl`'s own short form: `10 MB` in all three
languages, `kB` in `en` and `tc`, `KB` in `ja`. Below that the figure goes
through the catalog's `common.fileSizeBytes` (*{size} B*, *{size} バイト*,
*{size} 位元組*), because CLDR writes the byte in English for `zh-Hant` at
every width, and its short `en` form does not agree in number (*281 byte*).
An absent or non-finite size is the empty string, as with `formatNumber`.

The upload area's rows, the limit its refusal names and Import History's
size chip all read it. The upload area used to write *281 Bytes* and *KB* in
every language, and Import History kept a copy of its own that wrote *KB*
and *B*; both fold onto this one
([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md),
[ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)).

The space between figure and unit is whatever the runtime's ICU writes.
Today's Node and Chrome write a plain space, so the specs' `10 MB` and
journey 88's read U+0020; an ICU that wrote U+00A0 there would fail them
loudly rather than pass a different string.

## In templates

Use `localeDate`, `localeNumber`, `localeShare` and `localeCurrency`. Angular's `date`,
`number` and `currency` are gone from this codebase, and adding one back
reintroduces the bug: each formats against the `LOCALE_ID` of the bootstrap,
not the language the account chose. The `.html` block of `eslint.config.js`
bans all three (`BindingPipe[name="date"]`, `"number"` and `"currency"`), on
a `.html` file and on an inline `template:` alike, and `lint-guards:check`
holds the ban to the files it governs.

```html
{{ transaction.date | localeDate }}
{{ category.percentage | localeShare }}
{{ category.total | localeCurrency:baseCurrency() }}
```

`localeShare` writes the `%` itself, so a template adds none. A date in
figures is no pipe's: it follows the account's Date format, so a component
writes it through `DateFormatService` ([below](#the-dateformat-preference)),
as the duplicate warning's date now does.

`localeCurrency` takes the currency code as its argument, because an amount
has no default currency, and returns `CurrencyService.formatCurrency`'s
string, after `snapDisplayZero` turns a figure that rounds to zero at the
currency's decimals into an unsigned zero (a sign on a zero is a wrong
figure): the symbol and separators of the reader's language and the
currency's own decimals, so a yen amount has no `.00` and tc writes the
dollar as `US$`. A `null` or `undefined` amount renders as the empty string.
It replaced the 27 `| currency` sites in the reports, the data hub and the
duplicate warning
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).
A component that formats an amount pulls `CurrencyService` into its spec,
whose real constructor fetches the live rates, so a spec that renders one
provides a double carrying `formatCurrency`, and `showsCodeBesideFigure`
too for a total or an insight card. A spec that wants the real
service, as `locale-currency.pipe.spec.ts` does, clears
`home-account.exchangeRates` and stubs `window.fetch` to reject before its
first `inject`: the constructor starts the rates ladder at once, and a live
fetch that succeeded would write a cache the next spec file's ladder reads.

**The code stands beside a figure only where its symbol does not tell the
currency.** `CurrencyService.showsCodeBesideFigure(code)` answers for the
three totals, on the dashboard and the household overview, and for an
insight card's headline. It is true where the reader's language writes the
currency's full symbol the same as its narrow one, and that symbol is not
the code: a bare *$* or *¥*. It is false for *US$*, *NT$* or *CHF*, and true
where the browser refuses to format the code. The answer follows the
language and the browser's own symbols. In Chrome USD takes its code in en
and ja but not in tc, TWD in tc alone, EUR, GBP and JPY in all three, and
HKD, CHF, SGD, AUD and CNY in none
([ADR 0283](ADR/0283-the-currencys-code-goes-where-the-figures-own-symbol-tells-it-apart.md)).

All four pipes are **impure with a per-instance memo**, exactly like
[`TranslatePipe`](../src/app/shared/pipes/translate.pipe.ts). The locale is
not a pipe input, so a pure pipe would render the boot locale and never
re-run on a language switch; the memo makes the impurity cost an equality
check per cycle instead of an `Intl` call. `LocaleDatePipe` keys its memo on
the *instant* rather than the object, because Timestamps are rebuilt on every
snapshot and Dates are mutable. `LocaleCurrencyPipe` keys its memo on the
amount, the code and the language. `LocaleSharePipe` keys it on the value,
the language and `translationsVersion`, since a share under one reads a
catalog word.

## Why LOCALE_ID is not enough, and still provided

`LOCALE_ID` is resolved **once at bootstrap**, from the browser's language,
before the account's own language has arrived. It can never follow a language
switch made in the running app, which is why the pipes above and the date
adapter below exist.

It is provided regardless, from a factory reading the active locale, with `ja`
and `zh-Hant` locale data registered at module scope in `app.config.ts`.
Two things still read it: Angular's registered locale data, and the app's
date adapter, whose starting locale it is (through `MAT_DATE_LOCALE`'s
default) for the moment between the adapter's construction and its first
look at the reader, which happens in the same constructor. Without
registered data anything reading it for those locales throws "Missing locale
data" instead of degrading. No picker, pipe or template reads it after that:
the built-in pipes that did are banned, and the native date adapter, which
took its locale from it for the life of the app, is no longer provided
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).

## The dateFormat preference

`DateFormatService.formatDate()` reads the account's stored `dateFormat`,
through `DateFormatService.preference()`, a `computed` that is the one place
the `auto` default is written:

| Value | Renders |
|---|---|
| `auto` | the active language's own short form (the default for new accounts) |
| `MM/DD/YYYY` | `01/15/2024` |
| `DD/MM/YYYY` | `15/01/2024` |
| `YYYY-MM-DD` | `2024-01-15` |

**An account that stored one of the three patterns keeps it.** A stored
`MM/DD/YYYY` cannot be told apart from a deliberate choice, because it was
also the value every account was created with before `auto` existed, so
overriding it would silently undo a real setting. Existing users opt in from
Settings, where Automatic is listed first with a worked example rendered in
their own language.

The three fixed patterns live in one table, `FIXED_FORMATS`, each with the
order its fields are written in and the writer that prints it, so what
`formatDate` prints is what `parseDate` reads back and the Settings examples
are the same writers. A stored value is looked up with `Object.hasOwn`,
since it is a string from the account document. The date pickers read the
same preference (below), so an input shows a date the way the row it edits
does.

**A format the account refuses is not shown.** Settings' *Date Format*
select saves the pick as it is made. A refused save puts the select, and the
worked example under it, back to `DateFormatService.preference()`, which is
what every date is written and read by ([ADR 0293](ADR/0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md)). Only the newest pick does
so: with two picks out at once, an older one that is refused leaves the
select to the newer save ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)). On the emulators,
`profile-settings.component.smoke.spec.ts` picks `YYYY-MM-DD` on a profile
the rules refuse an update to and reads the select back on `auto` and its
example unchanged.

### A range, and a date with its time

`DateFormatService.formatRange(start, end)` writes each end by `formatDate`
and joins them by `common.dateRange`: `{{start}} – {{end}}`,
`{{start}}〜{{end}}`, `{{start}} 至 {{end}}`. Swapped ends are put in order,
one local day reads as that one date, and a missing end reads empty, so an
open period is its caller's to word (the answer card and the search dialog
put `…` inside the same pattern). `formatDateTime(date)` is `formatDate`,
one space and `formatTime`. The transaction list's phone caption, Export's
range, the household budget's window and the answer card's and search
dialog's periods read `formatRange`, so on *MM/DD/YYYY* the caption reads
*11/01/2026 – 11/30/2026*, as the filters' From and To do; Import History's
buttons read `formatDateTime`. Patterns' window joins its two month names by
the same pattern.

The PDF's period joins its two `formatDate` days by an ASCII ` - `
(`ExportService.pdfPeriod`), since the face a PDF falls back to offline
cannot draw 〜 or 至; its row dates and footer are `formatDate`'s. The weekly
recap's worded range stays `LocaleFormatService.formatRange(…, 'medium')`,
its one caller, as does every date written with a month's name
([ADR 0229](ADR/0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md)).

## What a datepicker shows and reads

Every date picker in the app reads one adapter, `AppDateAdapter`
(`core/services/app-date-adapter.ts`), provided once at the root by
`provideAppDatepicker()` (`core/config/datepicker.config.ts`) with the
formats that route an input's text through it and the calendar's labels.
No component brings its own: the pickers import Material's standalone
`MatDatepicker`, `MatDatepickerInput` and `MatDatepickerToggle`, and a lint
rule bans `MatDatepickerModule`, `MatNativeDateModule` and
`NativeDateModule`, any of which would re-provide an adapter or English
labels in the injector of the page that imports it.

**What it shows.** An input's text is `DateFormatService.formatDate`: the
language's own short form under `auto` (`10/1/2026` in en, `2026/10/1` in ja
and tc), or the stored pattern, zero-padded, in every language
(`10/01/2026` under `MM/DD/YYYY` on a Japanese account). The calendar's
month and weekday names, its period and its cells' accessible names are
Material's own Intl formats in the reader's language, so a ja or tc day cell
reads `19日`. The toggle's name and the calendar's buttons and labels
(*Open calendar*, *Previous month*, *Choose month and year*, *Previous 24
years* and the rest) come from the `datepicker.*` keys through
`AppDatepickerIntl`. Where two date fields stand together, as in the
transaction filters, the recurring-rule dialog and the household budget
dialog, each toggle is named by its field instead, through its `aria-label`
input: `datepicker.openCalendarFor`, *Open calendar: {{field}}*, filled with
the field's own label, so *Open calendar: From* and *Open calendar: To*
read apart
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**What it reads.** Typed text goes through `DateFormatService.parseDate`,
which hands `parseTypedDate` ([dates.md](dates.md#keys)) the order the
reader writes a date in:

| Stored format | Order a typed date is read in |
|---|---|
| `auto` | the language's own short form: `mdy` in en, `ymd` in ja and tc, read off `Intl` by `LocaleFormatService.fieldOrder()` |
| `MM/DD/YYYY` | `mdy` |
| `DD/MM/YYYY` | `dmy` |
| `YYYY-MM-DD` | `ymd` |

Full-width digits and separators read as ASCII, and `年`, `月`, a Japanese
keyboard's own `・`, `ー` and `。` (what it types for `/`, for `-` and for `.`
in kana mode, which NFKC does not map) and a trailing `日` read as separators,
so `２０２６年８月１９日`, `２０２６・８・１９` and `２０２６。８。１９`
are dates. A `YYYY-MM-DD` date is that local day in every order, a leading
four-digit year is always the year, followed by the month and the day, and a
two-digit year is `20YY`. Text that names no day, `8/19` with no year,
`Aug 19 2026`, `2026-02-31`, is an Invalid Date, which raises Material's
`matDatepickerParse` error, and every form a date can be typed into says so
in one sentence, `datepicker.dateInvalid` (*Enter a valid date.*), ahead of
any *required* message. The transaction filters' compact From and To have no
room for it beneath the field, so there it is the input's description,
off the screen: a text of its own for each, named by `aria-describedby`
through `MatInput`'s own input (which the form field merges with its other
ids; the attribute bound directly would be overwritten), filled once the
reader has left the field and it holds a parse error, and announced politely
([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)).
It waits for the field to be left on every entry, not the first alone: while
the reader types, the description is empty and the field is not marked
invalid, however often it was left before
([ADR 0225](ADR/0225-a-filter-dates-refusal-waits-out-every-entry.md);
[accessibility.md](accessibility.md#a-filter-date-says-why-it-is-refused)). (The period
selector's and the import review's pickers have hidden inputs and take a
date only from the calendar.) An emptied field is no date and no error. A
value handed to an input as a date-only string is read as its local day.

**When the reader changes.** The adapter takes the reader's language and
format when the first picker builds it and follows both from then on: a
switch of either re-renders every input and the labels with no reload.
Material re-renders inputs on the adapter's `localeChanges`, which it sends
on a change of format alone too, and an open calendar on the labels'
`changes`, which they send only after relabelling. Material's calendar
copies its visually hidden *Close calendar* button's words once, when it
opens, and listens to nothing afterwards, so
`RelabelOpenCalendarDirective` (`shared/directives/`), whose selector is
`mat-datepicker`, writes the new words into an open calendar and asks it to
redraw. It does not close and reopen it: `open()` is ignored for the length
of the exit animation, and the month the reader had moved to would be lost.
Every component that declares a `<mat-datepicker>` imports the directive,
and `npm run material:check` fails one that does not, since a missing import
fails in silence ([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)).
The same rule fails any range picker, a `<mat-date-range-picker>` in a
template or a `MatDateRangePicker` created in code, whatever its component
imports: its calendar copies more words once, as it opens, than the
directive writes, and the directive cannot be handed to it, since it injects
`MatDatepicker`. It fails a `MatDatepicker` created in code, through
`createComponent(` or `new ComponentPortal(`, unless the call names the
directive in its `directives`. Today ten components declare a calendar, none
is created in code and none is a range picker
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
The rule cannot see a calendar created under another name: through an
alias, a variable that holds the class, or a helper that wraps the call.

**A stale parse error goes with the switch.** The directive also listens to
the adapter's `localeChanges`, which carries a change of date format as well
as of language, and on each calls its input's `_validatorOnChange()`, the
callback forms registers to revalidate the control. It calls it at once and
again in a microtask, for an input declared after its calendar, which hears
the change later. So a field that held unreadable text through a switch,
cleared by the adapter, says no stale reason in the new language, and the
recurring dialog's **Save** follows at once. The directive's spec pins both
halves: "revalidates its input after a change of language: unreadable text
holds no parse error" and "finds the revalidation where Material keeps it",
which fails, with what to do, if Material moves the member.

What still lags: an open range picker's comparison label and its two date
descriptions would keep the language they opened in, because Material reads
them once; the gate fails any range picker until the directive is widened
for it.

A spec provides the app's adapter through `provideAppDatepickerForTests`,
never by hand ([testing.md](testing.md#shared-stubs)).

## What deliberately stays in English

Two formatters are machine-facing and must not follow the UI language:

- **`signFor`** (`receipt-text-parser.ts`) builds currency symbols to match
  against OCR text. Localizing it breaks matching.
- **`formatReceiptItemLines`** (`receipt-consolidation.ts`) builds text that
  is **persisted** onto a transaction note. Its format must not depend on
  whichever language happened to be active when the receipt was imported.
  Its `toLocaleString('en', …)` is pinned on purpose, and the function's
  JSDoc says why and points here. It is the one `toLocaleString(` left
  outside this service.

The distinction to apply: formatting that is *rendered* follows the reader;
formatting that is *stored or matched against* does not.

## When you add another one

Reach for `LocaleFormatService`, or its pipes in a template. A date in
figures, alone, as a range or beside a time, goes through `DateFormatService`
instead, so it reads as the filters do; a share goes through `formatShare`
or `localeShare`, never `localeNumber` and a `%`; a figure signed by its
side goes through `signedFigure`, never a `+` or `-` written before an
interpolation. If you find
yourself writing `toLocaleDateString()`, `toLocaleTimeString()`,
`toLocaleString()` or a `new Intl.…` in feature code, the question is which
of the two kinds above it is. `npm run dates:check` counts
`toLocaleDateString(` and a `localeDate:'short'` against a baseline that may
only shrink ([dates.md](dates.md#a-date-printed-past-the-date-writers)).
Rendered values belong here. Stored or matched
values belong pinned, with JSDoc saying so, since the code carries no
comment ([code-comments.md](code-comments.md)) — the three sites that called
`toLocale*` with no argument at all were following the *browser's* locale,
which is neither.
