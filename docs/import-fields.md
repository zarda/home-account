# What an import writes, and how it travels

Every import door builds its transaction through **one mapper**, and every row
shape on the way there carries **optional slots whose absence means "nobody
looked"**. A field a source can answer travels to the stored transaction
without any door naming it; a field a source cannot answer stays absent all
the way down — no empty arrays, no defaulted flags, no `{ name: '' }`.

The decisions behind this shape are in
[ADR 0059](ADR/0059-one-mapper-builds-every-imported-transaction.md) (the
mapper and the widened rows),
[ADR 0060](ADR/0060-a-confirmed-import-keeps-its-photos-and-names-its-source.md)
(photos and the recorded source),
[ADR 0062](ADR/0062-the-review-step-can-correct-every-field-the-import-writes.md)
(what the review step may correct),
[ADR 0063](ADR/0063-an-import-suggests-only-what-the-account-already-knows.md)
(where a suggestion comes from) and
[ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md) (what
each door's grades may claim). This document is the part you need when
adding a field, a door, or a suggestion.

## The row shapes

Three shapes carry a row from a reader to the write, with two renames along
the way:

| Shape | Declared in | Role |
|---|---|---|
| `ExtractedTransaction` | `llm-provider.interface.ts` (re-exported by `gemini.service.ts`) | what a reader produced — model extraction or the CSV parser's rows mapped in |
| `ProcessedTransaction` | `ai-types.ts` | the strategy lane's equivalent, produced by cloud or native engines |
| `CategorizedImportTransaction` | `import-history.model.ts` | what the review step shows and the confirm step receives |

All three carry the optional field set `tags`, `location`, `period`,
`isRecurring` and `recurringId` (plus `note` on `ExtractedTransaction` and
`merchant` on the extraction and review shapes). `ProcessedTransaction` also
carries `imageIndex`/`mergedFromImages`, the photo mapping the camera path
needs. `ExtractedTransaction`, `ProcessedTransaction` and the review shape
also carry `receiptCountry`, a mark rather than a field: `printedLocationSlot(name, country)`
files it under a printed address and nowhere else.

`CategorizedImportTransaction` carries sixteen more that are **review-step
marks, not fields**: `currencyFellBack` (nobody read a currency, so the base
currency is standing in), `dateAssumed` (the row's `date` is *now* rather than
something read off the source, because `resolveImportDate` could not vouch
for what arrived — see
[ADR 0074](ADR/0074-a-date-the-scan-cannot-vouch-for-lands-on-today.md)),
`dateImplausible` (set alongside `dateAssumed` when the source value was read
clearly and was still beyond belief — more than a day ahead or ten years
back — rather than unreadable; the one discriminator the review tooltip
checks to pick its wording, see
[ADR 0080](ADR/0080-an-impossible-date-lands-on-today-however-well-it-was-read.md)),
`dateReviewed` (a human answered the date question — set by Keep, by a picked
day and by the bulk Keep, each of which clears `dateAssumed`,
`dateImplausible` and the date's grade in the same move, so an answered row
stops looking flagged and is not asked again; see
[ADR 0100](ADR/0100-a-receipt-dated-before-today-is-a-question-the-reviewer-answers.md)),
`splitFrom` (the row this one was split off from on the review card, set by
**Split** and carried through a merge — the attachment planner keys such a row
on its own id so it uploads its own copy of the photo, and the duplicate
detector never reads rows born of one split as each other's twins; see
[ADR 0106](ADR/0106-the-review-step-splits-a-row-and-merges-two.md)),
`suggestedTags` (what was offered, so the confirm step can
tell a removal from a row that never had any), `recurringMatch` (the rule
this row looks like), `receiptCountry` (the country the reader concluded the
receipt was issued in — it reaches the transaction only inside
`location.country`, and from this mark only when an address was printed;
an attached coordinate writes that field from its own bundled table
instead, see [ADR 0064](ADR/0064-the-country-comes-off-the-paper-before-the-phone.md)) and
`currencySuggestion` (the currency ladder's offer for a fallen-back row —
`AIImportService.currencySuggestionSlot()` fills it and the review card reads
it, while `currencyFellBack` keeps standing; see
[ADR 0064](ADR/0064-the-country-comes-off-the-paper-before-the-phone.md)),
`fileRate` (the conversion a backup row was stored with: its rate, the base
currency it converts into and the currency it converts from — never the
converted figure, because the card can still change the amount; see
[ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)),
`importFailure` (the catalog key for why this row's last confirm attempt was
refused, read off the failed write's error, its code first, and cleared by the
edits that set `editedOnCard` below, and on both halves of a split; the
presses that do not mark the row — a selection, a duplicate overruled, a
currency offer dismissed, a recurring link taken or let go — leave it standing;
see [ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)),
`importAttempts` (how many confirm attempts the row has failed — at two the
wizard hands it back deselected; a split starts both halves again at none, and
a merge its survivor, since none of them is the row that was refused),
`editedOnCard` (the user changed something on this row on the card, which is
what makes **Remove** ask before it throws the row away; see
[ADR 0149](ADR/0149-the-review-step-says-what-it-changed.md)),
`movedCategory` (the category and grade a change of side moved off the row —
a flip, a merge's net or the catalogue's arrival — which a flip back
restores; a pick forgets it, a split carries it to both halves, a merge on
one side keeps the target's, and a merge across sides drops it, the re-file
writing a fresh one where it moves the category),
`placeAddedOnCard` and `countryPickedOnCard` (the place on the row, or the
country under it, is one the reviewer gave on the card and not one the
import proposed, which is what the location chip's remove reads to say
*the location you added* in place of *suggested*; cleared with the
location, carried to both halves of a split and, in a merge, taken from
whichever row gave the survivor its place — see
[ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)),
`typeFlaggedAs` (the type the reader flagged, filed by the flip that
answered the flag, since the flip drops the type grade that was the only
record of it; the first verdict stands through a second flip, and the batch
counts the flags raised and overturned from it — see
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md))
and `readOnDevice` (the row was read on the device, so its amount and date
grades are the device's policy rather than a confidence a model reported,
and a doubted amount's flag says what made the parser doubt it, or that the
scan could not read it for certain, and quotes no percentage;
set by `convertStrategyResultToCategories` from the row's `source`, and
carried through a split and a merge's target — see
[ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md)). None of them
reaches the mapper — it names its fields, and its spec pins that `fileRate`,
`importFailure`, `importAttempts`, `editedOnCard`, `placeAddedOnCard`,
`movedCategory`, `typeFlaggedAs`, `readOnDevice`, `categorySource` and
`fieldDoubt` never come out of it —
and none of them is ever written to a transaction as itself: `fileRate`
reaches the write only as the snapshot the confirm step computes from it,
over the amount actually being written.

The renames, applied only at the confirm step's call into the mapper:
`suggestedCategoryId` → `categoryId`, `notes` → `note`. Nothing else is named
there, which is the point — a new optional with the same name on both sides
travels with zero edits.

## The one mapper

`toCreateTransactionDTO(row, baseCurrency)` in
`src/app/core/utils/import-dto.utils.ts`:

| Field | Guard |
|---|---|
| `type` | the row's own, else derived from the amount's sign |
| `amount` | `importAmount` — absolute, and whole in the row's currency. The four review-row builders call it too, so the figure is already whole by the time it reaches here; the second call is for the offline drain, which has no builder in front of it, and rounding an already-rounded figure returns it ([ADR 0117](ADR/0117-every-doors-figure-is-whole-in-its-currency.md)) |
| `currency` | the row's, else the account's base currency (empty string falls back) |
| `categoryId` | the row's, else the catch-all of the row's own declared type — `other_income` for an income row, `other_expense` for an expense row and for a row that declared no type at all, whatever its amount's sign (empty string falls back) |
| `description` | the row's, else `Imported transaction` |
| `date` | passed through — the review-row builders and the queue drain resolve via `resolveImportDate` before the row reaches here, and the wizard's JSON backup door now does too; the data hub's CSV path still parses and defaults its own |
| `note`, `tags`, `location`, `period` | spread only when truthy / non-empty |
| `isRecurring` | spread when **present** — `false` is an answer and travels |
| `recurringId` | spread when truthy — an id has no `false` to preserve, and a declined link arrives as a key holding `undefined` |

A bare row produces exactly the six required keys. That key set is spec-pinned;
an undefined-valued key would ride into Firestore, which rejects it.

Callers: `ExportService.parseImportedData` (the data hub),
`AIImportService.confirmImport` (the wizard, every kind) and
`OfflineQueueProcessorService.createTransactions` (the offline queue drain,
which writes without a review step). The wizard composes `receiptFiles` onto
the mapper's output afterwards — the mapper stays pure. The queue drain used
to hand-build a seven-field DTO and dropped everything else the reader filled;
it is the fourth door now, not an exception to the rule.

## What travels through which door

| | CSV (data hub) | CSV (wizard) | Receipt photos | Statement photos | Bank PDF | JSON backup | Queued receipt (offline drain) |
|---|---|---|---|---|---|---|---|
| type, amount, currency, date, description | yes | yes | yes | yes | yes | yes | yes |
| a refund filed as income | yes, the file's type | yes, the file's type | yes, with the type graded for review: the cloud read types each line and a receipt's net sets the row's type; the camera's on-device read files income when the model says refund, or on the regex lane when the total prints as a negative ([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md), [ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)) | yes, a credit line, ungraded | yes, a credit line, ungraded | yes, the backup's type, ungraded | yes, whichever reader read it, unreviewed |
| note | yes | yes | items list → note | — | — | yes | items list → note |
| tags, location, period, recurring | from the file | from the file | `location` when the receipt prints one | `location` when the document prints one | `location` when the document prints one | from the file; a rule link only when this account still holds the rule | `location` when the receipt prints one |
| suggestions (tags, rule link) | — | yes | yes | yes | yes | — | — (no review step) |
| currency marked as fallen back | — | yes | yes | yes | yes | yes | — (the base currency is written, unmarked) |
| category | the file's Category cell, matched exactly; else the type's catch-all (ADR 0150) | the file's Category cell, matched exactly; the ladder for the rest (#258) | extraction, else the ladder | extraction, else the type's catch-all | extraction, else the type's catch-all | the backup's own when this account holds it, on the row's side; else the type's catch-all (ADR 0147) | extraction, else catch-all |
| base-currency rate written | today's | today's | today's | today's | today's | the file's, while the row's currency is still the one it converts from | today's |
| photo attached | — | — | **yes** | no (known gap, ADR 0060) | no | no | **yes** |
| recorded as | n/a | `csv` / `generic_csv` | `image` / `receipt_image` | `image` / `screenshot` | `pdf` / `bank_pdf` | `json` / `backup_json` | a failed attempt only: `image` / `receipt_image`, door `queue` |

The form's **Scan Receipt** writes through the form rather than the mapper,
so it has no column, but it follows the same reading: a scan read as income,
on the device or through the cloud's `receiptParse`, switches the form to
Income, flags the type in the checked segment, and leaves an expense category
the model named blank for the user to fill. An expense reading never moves a
type the user picked. A category a type change blanks is said aloud and held,
and a type turned back to the side it fits gets it back, said aloud too
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

The data hub's CSV path has no review step, so it takes no suggestions and
carries no marks. The JSON backup is the one wizard door that takes none
either: its rows already carry what the backup recorded — checked against this
account rather than trusted. A category is kept at 1.0 only when this account
holds it, active, on the row's own side. One it does not hold — deleted since
the backup, from another account, or on the other side — and one the backup
did **not** record are filed under the row's own catch-all and graded 0.3,
the grade 0045 gives a default nobody answered for — the shared mapper's, not
the categorization ladder's own unanswered floor of 0.1 — so the chip wears
the low-confidence dot
([ADR 0113](ADR/0113-the-wizards-picker-takes-a-backup-and-grades-the-category-it-defaulted.md),
[ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).
While the account's categories have not loaded, the file's id is kept at 0.3:
an empty list can neither vouch for it nor show it wrong. A rule link is kept
only when it names a rule the account holds, paused ones included, and a
failed read of the rules keeps none. The row's rate travels as `fileRate` and
is applied to the row's own amount when it is written, so a split, a merge or
an edited amount is converted at the file's rate rather than written beside a
figure it no longer matches; a row whose currency was changed on the card, or
a file stamped in another base currency, converts at today's rate instead.

A mixed wizard batch is recorded as its dominant kind by row count (ties keep
the first processed), sized by every file still selected when the write runs.
It is named after the first file the upload area lists, and the area lists
photos first, so a CSV picked before a photo is recorded under the photo's
name while its kind still follows the CSV's rows ("names the history record
of a CSV picked before a photo after the photo, the first file listed, while
its kind still follows the CSV's rows", `import-wizard.component.spec.ts`;
[ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).
Photos the wizard stored for the offline queue have left the picker by then,
so they count towards neither the record's name nor its size — they produced
no rows here, and the transactions they become are the drain's to record. See
*Offline capture and the queue* in
[receipt-import.md](receipt-import.md#offline-capture-and-the-queue). Import
History renders `fileType` as a labelled, iconed chip.

A receipt attempt's record also carries `door`, `engine`, `fellBackFrom`,
`provider`, `errorType` and `durationMs` — written at extraction time for a
failed attempt by `ReceiptAttemptService`, and at confirm time for a
successful one from `ImportResult.diagnostics`. A record for an import that
completed with at least one row also carries `transactionIds`, the ids it
created, in selected-row order
([ADR 0075](ADR/0075-a-successful-import-remembers-the-transactions-it-created.md)),
and, when above zero, `typesFlagged` and `typesFlipped`: of the rows the write
took, how many had their type flagged by the reader, and how many of those
the reviewer moved to the other side and left there (`countTypeAnswers`,
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)). The importer builds and the history service stores one
shape, `ImportCompletion`, a `Pick` of the record, so a count added there
reaches the write without a second list to keep in step.
A record also carries `totalsByCurrency` — what a write actually landed,
per currency and whole in each, in the order the currencies were first
seen. A record completed before the field existed carries none of it: its
single `totalIncome`/`totalExpenses` pair is a raw sum across whatever the
batch carried, meaningful only for a one-currency import
([ADR 0119](ADR/0119-a-batchs-totals-are-per-currency.md)).

A record may carry **none of the three**. The type requires
`totalIncome` and `totalExpenses`, but `firestore.rules` does not:
`importCreateValid` names six keys with `hasAll` rather than `hasOnly`, and
`importOptionalsValid` requires none of the three — its last clause
validates `totalsByCurrency`'s shape as a list when the field is present,
and says nothing about the legacy pair at all — so a document older than
either field, or one written outside the app, passes the rules and reaches
the component through an unchecked cast. Every in-app writer seeds both, so
this is a shape the rules let through rather than one this app produces. The
history card guards the legacy read at the call site and renders a zero in
the account's own currency, never the word `NaN`
([ADR 0127](ADR/0127-a-figure-the-app-cannot-vouch-for-says-so.md)). Each
line carries its own sign, on a side that holds money only, so a failed
record with no rows reads *$0.00* on both sides rather than *+$0.00* and
*-$0.00* (the audit's row A46 in
[ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)).
See [receipt-import.md](receipt-import.md#failure-surfacing).

The summary step, before the write, sums the selected rows the same way:
an income card and an expense card, a line per currency in the order the
currencies were first seen, and a side with nothing on it one line, a bare
zero in the account's base currency. On both the summary and the history
card each line is signed through `signedFigure`, `+` for income and `-` for
expenses, joined to its figure by a word joiner so a narrow card cannot
break after the sign, and a zero is never signed. The summary's figures
and the history card's totals carry `appFitText="lines"` and scale down
before they would leave their card or box, a side's lines together, so two
currencies in one box read at one size
([ADR 0230](ADR/0230-a-sides-figure-carries-its-sign-joined-and-a-zero-carries-none.md);
[ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).

A record made from two or more images stores `imageCount` beside
`fileName`, which holds the first image's name (`namedByImages`): the camera
capture, a hand-off's several images, a joined result, the wizard's upload of
two or more images and nothing else, and a failed scan of several photos
write it, and the rules hold it to a whole number of two or more. A batch
that mixes images with another kind of file keeps no count on its own
record; when its photos' scan fails, the failed scan's record is made from
the photos alone and does count them. Import History words the
two from `import.imagesRecordName`. A record with no count reads its
`fileName` as stored.

## What a row's grades claim, door by door

A grade says what the door that produced the row can vouch for, and no more
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).
The review card colours the category chip from `categoryConfidence`, and a
row under 0.5 wears the low-confidence dot. The dot is a hidden mark; its
sentence describes the category button and opens as a tooltip under a
pointer or when the keyboard reaches that button. What the dot *says* is chosen by
where the grade came from, never by its value (see *What the chip says of its
grade*, below). The dot on each card is the whole
of it: the `low_confidence` warning that counted those rows for the batch was
read by nothing, and it is gone
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).

| Door | A category the source named | A category nobody named, or nobody could place |
|---|---|---|
| CSV (data hub) | the file's Category cell, matched exactly over the row's own type ([ADR 0150](ADR/0150-the-csv-reads-back-what-it-writes.md)) — ungraded, since there is no review step | the row's own catch-all; the preview says how many rows land there |
| CSV (wizard) | the same exact match, at 1.0, and the row skips the ladder | the ladder: category memory at 0.95, when the remembered category is on the row's own side — one on the other side is no answer, and the row climbs on; the provider's own grade for an answer it placed; 0.3 for a row it left out, an answer it could not place, or one on the other side of the ledger; 0.1 when no model answered at all |
| Receipt photos | 0.8 when the extraction named one on the row's own side, and the row skips the ladder | the ladder, as above — one named on the other side included |
| Statement photos, bank PDF | 0.8 when the extraction named one on the row's own side | the row's own catch-all at 0.3 — one named on the other side included |
| JSON backup | 1.0 when this account holds the id, active, on the row's own side | the row's own catch-all at 0.3 — or the file's id at 0.3, while the account's categories have not loaded |
| Camera, through the strategy service | the reader's own confidence when its answer resolved on the row's own side | the row's own catch-all at 0.3 when it did not — one named on the other side included; 0.1 when no categorizer looked ([ADR 0051](ADR/0051-an-uncategorized-row-is-graded-where-it-is-coerced.md)) |

Every door files a typed row's suggestion under its own side: the categorizer
refuses an answer on the other side at 0.3, category memory's answer for the
row's merchant is passed over when it sits on the other side, a statement, PDF
or camera extraction's category on the other side is filed as unresolved, the
offline queue's drain, which has no review step, writes the row's own catch-all
in place of one, a receipt photo's extraction-named category on the other side
sends the row to the ladder, the CSV and backup doors take a category only on
the row's own side, and every catch-all on these paths is `other_income` for
income and `other_expense` for an expense
([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)).

The check can only read the side of a category the catalogue holds. So a
category an extraction or category memory named is kept when the catalogue does
not hold it, or has not loaded — neither can show it is on the wrong side. The
categorizer's answer and a backup's id are looked up first: one the catalogue
does not hold goes to the row's catch-all at 0.3 — except that the backup door
keeps its file's id, at 0.3, while the catalogue has not loaded.

The card holds the reviewer to the same side
([ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md),
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).
Its category menu lists only the categories that fit the row's type, `'both'`
ones included, while a held category of the other side is still named on the
chip. Flipping a row between income and expense, and every merge, whichever
side its net lands on, runs the row's category through the same grader the
doors use: one the new side cannot hold moves to that side's catch-all,
graded the lower of what the row had and 0.3, the row remembers what moved,
and the move is announced; one that fits both sides, or one the catalogue
does not hold, stays. A flip back restores the remembered category at its
old grade. When the card's catalogue arrives after its rows, every row is
held to its side once, and the card says so if they had already painted.

The two readers that resolve a category before the account's catalogue may
have loaded — the cloud single-photo read and the offline drain — read the
shipped catalogue until then (`categoriesOrDefaults`), so the drain's check
always has a side to read.

The amount, date and type grades belong to the readers rather than the doors,
and [receipt-import.md](receipt-import.md#where-the-amount-comes-from) has
them — the on-device path's cross-check and its type verdict included. Every
receipt reader grades a type, and only where something spoke to it: every
income verdict, on the device or from a cloud model, under the 0.7 bar so that
the card asks; and, on the device, an expense whose total the paper printed
both marked and unmarked, or that the print disputed, a negative printed on a
total the model did not read included. A plain purchase carries no `type`
grade, and a statement's, a PDF's or a backup's type never carries one: each
is read strictly, exactly `income` or an expense, and a flag on every deposit
would be noise. A CSV or JSON row carries none of the three: nobody read it,
so nothing is graded, and `resolveImportDate` skips its plausibility window
for an ungraded date.


### What the chip says of its grade

A grade is one number on one scale whatever stamped it, and most are policy.
Two review-step marks say which, and neither is ever written
([ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md)):

- `categorySource`, beside `categoryConfidence`: what named the category the
  row shows. Set by the site that files the category, written over by a site
  that files another over it (the CSV door's exact match over the
  extraction's name), cleared by one that files a fallback (a flip onto the
  other side's catch-all, which stashes it in `movedCategory` and restores it
  on the flip back), and carried by the spread through a split and a merge's
  target.
- `fieldDoubt`, beside `fieldConfidence`: why an amount or date grade is under
  the bar where the app stamped it and no reader measured it
  ([receipt-import.md](receipt-import.md), *Where the amount comes from*).
  The amount's is one of seven: consolidation's `itemSum` and `totalDisagrees`
  (`AmountBasis`) on a cloud row, and on a row the device's text parser read,
  that parser's `tender`, `aside`, `count`, `discount` and `unmarked`
  (`AmountDemotion`). The date's is `unread`. `fieldDoubtSentence` reads one of
  the parser's five first, then says the scan's general sentence for any other
  device row, and only then reads a cloud reason. A new parser reason does not
  compile until it is in `AmountDemotion` and has a sentence there
  ([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)).
  It is kept per field, and an edit takes its field's reason with the grade:
  `withoutFieldDoubt(doubt, field)`, beside `withoutFieldConfidence`, drops
  one field's reason and gives `undefined` once none is left, never an empty
  object. The card's `commitAmount` drops the amount's, and `dateAnswered`,
  under `updateDate`, `keepDate` and `keepAllDates`, the date's, each writing
  the key as `undefined` when none is left, since `replaceRow`'s spread would
  otherwise keep the old reason; `splitImportRow` and `mergeImportRows` drop
  the amount's and delete the key. A row doubted on both fields keeps the
  reason of the field nobody touched, and the type has no doubt, so its edits
  clear none
  ([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
  The card judges the amount once, as its editor commits, and the same figure
  written another way is no edit. The transaction form, which keeps a scan's
  grades and reasons in signals of its own, judges it at each change of the
  field, so another amount drops the grade and the reason, `12.00` over 12 does
  not, and clearing the field does
  ([ADR 0323](ADR/0323-the-amount-flag-says-what-made-the-parser-doubt-the-total-and-another-amount-typed-drops-the-doubt.md)).

| `categorySource` | Set by | Grade | The dot's name |
|---|---|---|---|
| `memory` | the categorization ladder, for a merchant filed before | 0.95 | *You filed this merchant here before* |
| `reviewer` | a pick on the card | 1.0 | *You picked this category* |
| `backup` | a backup's id the account still holds on the row's side | 1.0 | *This category comes from the backup* |
| `file` | a CSV's Category cell, matched exactly | 1.0 | *This category is the one the file names* |
| `reader` | a category a cloud reader named while it read | 0.8, or the row's own | *Suggested when the receipt or statement was read — check that it fits* |
| `device` | a category named on the device | the row's own, which measures the text | *Suggested by the scan on this device — check that it fits* |
| `reported` | a categorizer answer that carried its own number, from 0 to 1 | that number | by its band: *Suggested by the AI, which was {{percent}}% sure of it*; *Suggested by the AI, which was only {{percent}}% sure — check that it fits*; *The AI was only {{percent}}% sure of this category — check it, or pick another* |
| `model` | a categorizer answer it placed with no number of its own, or one off the 0 to 1 scale | 0.8 | *Suggested by the AI — check that it fits* (`import.categoryFromModel`) |
| none | a floor, a fallback | 0.3, 0.1 or 0 | *Suggested category — check that it fits* at 0.5 and above, *No category could be suggested — please pick one* below |

Only `reported` quotes a percentage: it is the one figure a model reported
about the category itself. Its three sentences name the AI and quote its
number, and claim no confidence of it: in every catalog a word that claims
confidence stands only inside the quote of the AI's own number (*72% sure*,
確信度72%, 信心僅有 72%), and the low band asks the reader to check the
category the chip still shows. `applyCategorizations` marks every answer it
places, `reported` or `model`; an unplaced answer, a missing entry and the
provider's failure fallback stay unmarked. With every builder marking its
rows, *Suggested category* at 0.5 and above is left for a row whose builder
forgot its mark, and `SOURCE_SENTENCE_KEYS`, the one map over the type,
fails the build for a source that has no sentence. The dot's colour, the
needs-review counts and every written field follow the grade as before.

**A confidence off the 0 to 1 scale is no number.** `normalizeConfidence`
does not clamp: a categorizer's 72 gives the row `model`, 0.8 and no
percentage, where it once read *100% sure*. The grades a cloud reader gives a
receipt's own amount and date still go through `readConfidence`, which
clamps; its type's grade is the app's own. Such a grade is quoted only under
0.7, and a date with no grade would skip the check of its year, which runs on
a graded date alone
([ADR 0280](ADR/0280-a-confidence-off-the-scale-is-no-number.md)).

Each door files its rows under its own sources only, and
`ai-import.service.spec.ts`'s "files each door's rows only under its own
lane's sources" holds every door of `AIImportService` to its lane both ways,
no row outside it and the lane reached whole; a pick on the card adds
`reviewer` to any of them:

| Door | Sources its rows can carry |
|---|---|
| CSV | `file`, `memory`, `model`, `reported`, none |
| JSON backup | `backup`, none |
| statement screenshots, a bank PDF | `reader`, none |
| cloud receipt photos | `memory`, `model`, `reader`, `reported`, none |
| a photo read on the device | `device`, none |
| a photo read in the cloud, and the single-image fallback | `reader`, none |
| the camera's conversion | `device`, `reader`, none |

The offline drain files no source. The sentences are pinned per locale by
`category-suggestion.component.spec.ts`'s `` `names the AI in every sentence
of a categorizer's answer, and claims no confidence of it, in ${locale}` ``
and "names each source with its own sentence, whatever the grade", and the
mark by `categorization.utils.spec.ts`'s "marks a placed answer with no number
of its own as the model's"
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).

## Photos

At confirm time, `planReceiptAttachments` (in
`receipt-attachment.utils.ts`) resolves each selected row's photos from its
own `imageMetadata`:

- `mergedFromImages` when consolidation merged the receipt (it hardcodes
  `imageIndex` 0 there), else `imageIndex` — deduped, sorted into photo order,
  bounded to the batch, cut at `MAX_RECEIPTS_PER_TRANSACTION`.
- Rows sharing a receipt (same `receiptId`, or identical source images when
  ungrouped) attach on the **first selected row only**. Two receipts printed
  on one photo both keep it — with one exception: two that the reviewer then
  merges together attach that photo once, on the merged row.
- A row the reviewer split off on the card (`splitFrom` set) is keyed on its
  own id, apart from its original's receipt group, so **every part uploads its
  own copy** of the photo — one storage object per transaction id, and one
  quota slot each. A merged row attaches the union of both sides' sources
  under the target's id
  ([ADR 0106](ADR/0106-the-review-step-splits-a-row-and-merges-two.md)) and
  records the receipt groups it absorbed in `mergedReceiptIds`; the planner
  marks those groups attached before it walks any row, whatever order the
  rows arrive in, so a sibling row left behind on the source receipt attaches
  nothing rather than a second copy of the same photo — a second storage
  object and a second quota slot
  ([ADR 0142](ADR/0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md)).
- The wizard passes the **image subset** of its files — `imageIndex` indexes
  what the extraction ran over, not `selectedFiles`. The camera flow passes
  the `sourceFiles` its capture result handed over via router state, for
  as long as the hand-off is held: once the wizard reads files of its own
  the hand-off is over, and the photos, the name, the size, the
  diagnostics and the door are the run's
  ([ADR 0272](ADR/0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md)).
  What a confirm passes is the review in memory, whatever the history
  entry holds. After a scan joins rows the wizard read itself the entry
  holds that scan alone, after two or more such scans the scans together,
  and after an import that never started the same again; a reload
  restores scans as handed over and never the wizard's own rows. The
  review on the step is untouched by any of it, so a second *Import*
  after one that never started passes every row, with the scans' photos
  ([ADR 0274](ADR/0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md)).

**The order the photos are read in is the upload area's.** The upload area
lists the photos together above every other file, each kind in the order it
came, so a pick of `[a.png, rows.csv, b.png]` reads `[a.png, b.png,
rows.csv]` and a later pick's photos join the photos above an earlier pick's
CSV. It numbers the photos among themselves, and the image subset is the
photos in that order. A photo moves only among the photos: *Move up* and
*Move down*, in its row's menu, swap it with the photo beside it, and at
either end of the photos nothing moves;
its handle drags it to another photo's place. A row that is no photo is no
drag item at all, so it stays below the photos under any drag, and a drop's
indices count the photos alone
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md),
which amends how
[ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)
kept such a row in its place, and
[ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md),
which lists the photos together). While a photo is held, an empty outline dashed
in `--color-primary-text` stands where it will land; the handle, the menu
button and the remove are 40px targets, each with its touch target held to
its box
([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)).
The names, the focus after a move and the
row's layout on a phone are in [accessibility.md](accessibility.md) and
[ui-overflow.md](ui-overflow.md).

**The offline drain is the second door that attaches**, and it attaches
through the same planner: it plans over the rows the reader produced, keyed on
the ids it is about to write, and hands the file to the row the plan names.
The block the planner reads is built by one shared helper, `imageMetadataOf`
in `import-dto.utils.ts` — the wizard stamps it onto the review row as it
converts a reader's output, the drain builds it over the same output at drain
time. It is shared because it is the one place that decides **whether a row
has a source at all**: absent where the reader reported neither an image index
nor a receipt id, and otherwise a block naming the photo the row came off and,
where the cloud path reported one, the receipt it belongs to. A condition like
that drifting between two callers is how one door ends up handing a row
someone else's picture while the other hands it none, so there is only one
of it.

A quota refusal (`RECEIPT_IMAGE_LIMIT_ERROR`) saves the row without its photo
and counts it in `receiptsSkipped` on the history record — never in
`errorCount`, whose rows the wizard re-offers for a second confirm. An upload
failure (`RECEIPT_ATTACH_FAILED`) saves the row without its photos too, and
counts it in `receiptsFailed`: the transaction is the record, and the photo
the evidence attached to it. Import History shows each count on a tile of its
own, *Photos not attached* and *Photos not uploaded*
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)).

## What the review step corrects

The review card is the editor for the row, not a preview of it. Every value a
source *read* has a control that changes it in place, and every value the
import *offered* has a control that removes it — that split is the rule, and
it is what step 6 below asks you to decide for a new field. The two suggested
fields now carry both halves: a tag and a location can be taken off *and*
added to or corrected, because the reviewer can know a tag the account's
vocabulary has not learned yet, and can read the receipt's own address better
than the reader did.

Three things follow from a correction, and they are not the same three for
every field: what grade or mark the answer clears, whether duplicate detection
runs again, and whether anything is remembered past the wizard.

| Field | Control | What a correction clears | Detection re-runs | Remembered |
|---|---|---|---|---|
| Date | the date button, and the question chip's change button beside **Keep**, open a modal picker seeded on the row's own day, and both say so with `aria-haspopup="dialog"`; **Keep** accepts the date as read | `dateAssumed`, `dateImplausible`, `fieldConfidence.date` and the date's `fieldDoubt` reason; sets `dateReviewed` | yes | no |
| Amount | inline editor — Enter or blur commits, Escape cancels. The figure is rounded to the currency's minor unit before it is compared or written (¥179 for 179.33 on a JPY row), and one that rounds to nothing is refused: the editor is held open, marked invalid, and says the minimum the row's currency can hold. The doors already round what they read to the same unit, so this is the same rule applied to a figure the reviewer typed rather than a different one ([ADR 0117](ADR/0117-every-doors-figure-is-whole-in-its-currency.md)). The trigger shows the signed figure, `-` for an expense and `+` for income, and its name holds it as shown: *Edit amount (currently -$5.50)* (`signedAmount`, through the house's `signedAmountText`) | `fieldConfidence.amount` and the amount's `fieldDoubt` reason | yes | no |
| Type | the income/expense toggle; a type the reader doubted swaps the toggle's icon for the verification flag, and its sentence leads the button's name | `fieldConfidence.type`, filing the type the reader flagged as `typeFlaggedAs`, so the batch can count it; a category the new side cannot hold moves to that side's catch-all at no more than 0.3 and is kept as `movedCategory`, which a flip back restores at its old grade; either move is announced | yes | no |
| Description | inline editor, same commit rules; an emptied field is a cancel | nothing | yes | it becomes the key the category is remembered under |
| Currency | the chip's menu, and the header's **Currency for selected** for the whole selection; each ends with **Other currency…**, a dialog that takes a three-letter code the curated list does not carry, refuses one that is not a currency or that no loaded rate can convert, and applies the answer the way a listed pick is applied | `currencyFellBack` and the standing `currencySuggestion`; the amount is re-rounded to the new currency's minor unit, and one that rounds to nothing leaves the row unfilled — there is no editor to hold open — and raises *1 amount rounds to nothing in …*, the notice the bulk switch raises with its own count | only when the re-rounding moved the amount, on the rule every amount edit follows | no |
| Category | the suggestion chip's menu, which lists the row's own side | `movedCategory`, so a flip back no longer brings back a category the reviewer has since replaced — the confidence dot follows the pick and reads as the reviewer's own | no | yes, per merchant, at confirm — whichever side the row is on, so a confirmed refund replaces the category that merchant's purchases were remembered under |
| Notes | a **Notes** button on a row with no note opens a textarea through the card's one editing machine — a row edits one field at a time, notes included — and it files on the way out, on blur; a filed note's box is already on the card, so only a row with none shows the button | nothing | no | no |
| Tags | a remove control on each chip, and **Add tag** over the account's own vocabulary — a native datalist, so what is typed is filed whether or not it is on the list | the tag | no | yes, kept and removed both, per merchant |
| Location / country | one chip with three controls: the name is an inline editor, the country a menu over the bundled table with **No country** on it, and the removal clears both | a picked country clears `receiptCountry` and writes `location.country`; the removal clears `location` and `receiptCountry` together | no | no |
| Row (added by hand) | **Add a row** under the list appends a blank row with its description editor open; Continue and Import wait until it has an amount and a description | nothing — it is born with no grade and no mark to clear | not on arrival while blank (a blank row has nothing to compare; a filled row that appears is checked, as the split row below is), but on every edit to a detection input — date, amount, type or description — so a filled row has been checked | no |
| Row (split) | **Split** in the extras opens an inline amount field; Enter takes that amount into a new row directly under the original, which keeps the purchase's identity — description, date and its marks, currency, type, category, location, tags, photo — and drops notes, the rule link and the verdict, and opens with its description editor focused. The figure taken and the remainder are each rounded to the row's own currency, and the refusal is judged on the rounded remainder; the trigger is hidden altogether on a row worth less than two minor units, since no figure would clear the floor on both halves | `fieldConfidence.amount` and the amount's `fieldDoubt` reason on both halves; the type's grade, `movedCategory` and `typeFlaggedAs` ride onto both, since a split does not touch the type, so each half counts as flagged | yes — the original by its amount, the part on arrival; the two are never each other's within-batch twins | no |
| Row (merged) | **Merge…** lists the other rows in the same currency that have an amount, a description and no standing verdict; the target keeps its id, the amounts net with the type following the sign, tags and photos union, notes join, and the source leaves the batch with everything keyed on its id | `fieldConfidence.amount` and the amount's `fieldDoubt` reason on the survivor, whose verdict is written clear, and `fieldConfidence.type`, `movedCategory` and `typeFlaggedAs` too when the two rows sat on opposite sides, since the net then decides the type, so the survivor counts as neither flagged nor flipped; on one side the target's ride through, and the source's never do. Whichever side the net lands on, the survivor's category is held to it as a flip holds it, announced | yes, the target — the row that merged away owes none | no |
| Row (removed) | **Remove** in the extras takes the row off the batch, on any row — in one press for a row as it arrived, and after *Remove this row?* for one carrying work made on the card (`editedOnCard`, a split part, or a merge survivor); focus lands on the neighbour's Remove or Add a row | everything keyed on its id — the card's editing state, the wizard's overrule, stamp and verdict, and its entry in the receipt-row set | not for the removed row — nothing left to check — but yes for a survivor whose within-batch verdict named it, since that verdict is now about a row that has gone | no |
| Recurring rule | the offer's checkbox | sets or restores `recurringId` and `isRecurring` | no | no |
| Duplicate verdict | the badge's close button, named and tooltipped *Not a duplicate — import {description}* | `isDuplicate` and `duplicateOf`, reselects the row, and marks it overruled for the rest of the batch | it *is* the overrule | no |

Three mechanics are worth knowing before you add a control here. Every
single-row edit goes through `replaceRow`, which writes a **new row identity**
rather than mutating the `@Input()` object, and the bulk switches, a split and
a merge rebuild the list the same way — a component reading the old object
would otherwise go on displaying it, which is exactly how the category chip
once cached the model's first guess for the life of the card. Anything that settles
the country clears the mark as well as the slot — the chip's remove, and a
country picked from its menu alike: leaving `receiptCountry` behind would let
the mapper's own fallback rebuild the country the reviewer just dismissed or
overruled. And **a control that takes itself off the card names its landing**,
with a landing its own editor can replace naming that editor next: a removal
whose button unmounts with the chip drops focus at the document root
otherwise, and the add trigger it would land on renders only in the `@else` of
its own editor. Editors take their landings from the card's one `EDITORS`
table; a control that is not an editor names its own beside the write
([ADR 0107](ADR/0107-the-review-card-has-one-editing-machine.md)).

A control the card stamps once per row also **names its row**, in a sentence
that holds the words it shows, whole: *Add tag to {description}*, *Add
location to {description}*, *Notes for {description}* (the Notes field's own
label, reused), *Split {description} into two rows*, *Merge {description}
into another row* and *Remove {description}* in en. Two cards' buttons then
read apart, and a voice user can still say the words a button shows. Add
tag, Add location and Notes fill the slot through `announceDescription(row)`,
so an untitled row reads its stand-in; on such a row Split and Remove are
named by the words they show, and Merge is not offered. In en Merge shows
**Merge…**, as ja shows *結合…* and tc *合併…*: its name holds *Merge*, and
the ellipsis says only that a menu follows. tc's Split is named
*將「{description}」分割成兩列*, which holds the *分割* it shows, in the
將… order of Merge's *將「{description}」合併到其他列*. The label
gate's sixth rule fails a control stamped once per item whose whole name, its
own text included, is one key with no parameters, and the card's spec holds
each name to its control's shown words in en, ja and tc
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md),
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

The decisions are
[ADR 0099](ADR/0099-the-review-step-edits-what-it-shows.md) for the editors,
[ADR 0100](ADR/0100-a-receipt-dated-before-today-is-a-question-the-reviewer-answers.md)
for the date question and the gate it puts on Continue and Import,
[ADR 0101](ADR/0101-a-corrected-row-is-checked-for-duplicates-again.md) for the
re-check,
[ADR 0102](ADR/0102-the-review-card-adds-a-tag-and-edits-a-location.md) for the
tag field and the location chip, and
[ADR 0103](ADR/0103-the-review-step-adds-a-row-and-the-wizard-is-sealed-while-it-writes.md)
for the hand-added row and the gate it joins,
[ADR 0106](ADR/0106-the-review-step-splits-a-row-and-merges-two.md) for the
split and the merge,
[ADR 0107](ADR/0107-the-review-card-has-one-editing-machine.md) for the one
editing machine and the landings,
[ADR 0108](ADR/0108-the-review-step-removes-a-row.md) for **Remove**,
[ADR 0109](ADR/0109-a-hand-typed-amount-is-whole-in-its-currency.md) for
rounding a hand-typed figure to its currency,
[ADR 0162](ADR/0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md)
for the type's flag and the category a flip or a merge re-files, and
[ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)
for the category a flip back restores, the merge's re-file on either side,
the catalogue's arrival and the type flags the batch counts.

## Suggestions, and what removing one means

Three things on a row are offered rather than taken from a file, and all three
land in the review card's extras area with a remove control. The rules behind
them are in
[ADR 0063](ADR/0063-an-import-suggests-only-what-the-account-already-knows.md);
this is what they do.

| Suggestion | Where it comes from | What has to be true | What is checked |
|---|---|---|---|
| `location` | the branch or address the document itself prints, asked for by the shared prompt fragment and by the on-device schema | a reader that asks — all five receipt prompts and the on-device model | `readPrintedLocation`: a string, non-empty, whitespace collapsed, ≤120 characters, and not the merchant name |
| `tags` | the account's own vocabulary — the tags on the last six months of transactions plus the tags memory holds | memory answers with the RAG level off; the model rung needs the level on, a non-empty vocabulary and a cloud provider | every tag must be in the vocabulary (in the adapter and again in `TagSuggestionService`), and a tag the merchant has had removed before is dropped |
| `recurringMatch` | the account's active recurring rules, read once per batch through `listAll()` | at least one active rule | active, same type, the detector's name ladder, and the detector's amount tolerance when the currencies agree or the row's currency fell back |

**Removing one means it is not written.** There is no rejected state anywhere:
the mapper spreads `location` only when truthy, `tags` only when non-empty and
`recurringId` only when truthy, so an emptied slot is already exactly "nobody
answered". A rule link is offered *unchecked* — accepting it sets `recurringId`
and `isRecurring: true`, declining restores whatever the source said about
`isRecurring`.

**Only tags are remembered.** At confirm, `TagMemoryService.rememberAll`
records per merchant what was kept and what was taken off a suggestion; the
next import of that merchant answers from memory before it asks anything, and
never re-offers a tag that was refused. A tag both kept and removed for one
merchant in one batch records neither. A removed location and a declined link
are forgotten as soon as the wizard closes.

## When you add a field

1. Give the row shapes the optional slot, same name in all three, absent by
   default — no producer invents a value.
2. Fill it in the producer that learned it, with a conditional spread.
3. If the CSV export writes it, give `parseCSV` a probe on the optional
   contract (out of the row-length guard, double-guarded, validated) and add
   it to the round-trip spec that exports every optional field and re-imports
   the bytes.
4. Do **not** touch the confirm step or `parseImportedData` — if you had to,
   the mapper stopped being the chokepoint.
5. Update the matrix above and `csv-format.md`'s tables.
6. Give it a control on the review card, and which control depends on where
   the value came from. A value a source **read** gets an editor that changes
   it in place — a chip that opens a picker or a menu, or an inline trigger
   that swaps for an input — and, if the value is graded, the edit clears its
   `fieldConfidence` entry through `withoutFieldConfidence`, and its
   `fieldDoubt` reason, if it has one, through `withoutFieldDoubt`. A control
   whose name is built in TypeScript, as the amount button's is (*Edit amount
   (currently -$5.50)*, `import.editAmount` filled with the signed figure the
   button shows), is read by no gate: give it a case in the card's spec that
   holds the name to the words the control shows with `holdsShownWords`, in
   en, ja and tc
   ([ADR 0199](ADR/0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md)). A value the import
   **suggested** gets a remove control in the card's extras area, and an
   editor of its own as well wherever the reviewer can know the value better
   than the source did — which is both suggested fields today — and you decide
   whether a removal is remembered: tags are, and nothing else is.
   Either way the change goes through `replaceRow`, never onto the `@Input()`
   object, and you add a row to *What the review step corrects* above saying
   whether detection re-runs on it. The handler spreads `EDITED_ON_CARD`
   itself, the mark and a cleared `importFailure` — `replaceRow` does not,
   because selection and a duplicate overrule come through it too — and
   returns before it writes when the pick is the value the row already has, so Remove asks before throwing the edit away and
   a choice that changed nothing asks nothing. Decide too what a split part keeps of the
   field and what a merge does with two of it: `splitImportRow` and
   `mergeImportRows` in `import-review.utils.ts` name every field they drop,
   union or take from one side, and a field they do not name rides the
   spread — onto both halves of a split from the original, and onto the
   survivor of a merge from the target alone, the source's value lost.
7. Decide what a row **nobody read** carries for it. `blankImportRow` in
   `import-review.utils.ts` builds the row **Add a row** appends, and it is the
   one producer with no source to learn a value from: absent is the default
   there, and a value has to earn its place. A new optional that the card or
   the write assumes is present needs a line here, or a hand-added row is the
   one shape that breaks it.
