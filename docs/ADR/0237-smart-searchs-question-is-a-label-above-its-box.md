# 237. Smart Search's question is a label above its box

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #590

Reference documentation lives in [../smart-search.md](../smart-search.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

Smart Search's question, *Ask about your transactions*, now stands above
its box as a `<label for>` that wraps, and it is the box's accessible name
in en, ja and tc. The box has no placeholder. The examples line under the
box is the box's description, through a literal `aria-describedby`. So in
the dialog a 320px window gives, at text sizes 1 and 1.3, the question
reads whole, on one line where it fits and on two where it does not, and
the box is no longer named by words it cut. The finding is draft
[F27](../ui-audit/ledger-2026-11.md#f27-field-prompts-are-cut-on-a-phone-and-smart-searchs-box-is-named-only-by-its-placeholder)
of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
read as row A63, and a row of tracker #622.

Applies [0010](0010-nothing-truncates.md): the question wraps and nothing
is cut. Follows
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
which gave the transaction filters' save box a label of its own and took
its placeholder away, and
[0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md),
which describes a field through Material's own `aria-describedby` input.

Keeps the amount rows of
[0211](0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md):
the issue's other half, the budget and goal forms' amount labels, was
answered there before this record, and no code here touches those forms.

## Context

#590 reported two things on a 320px-wide phone, read on 2026-11-21 on the
emulators, in light, by measuring each label's and each placeholder's width
against its field and with a screenshot (the audit's row A63).

### The amount labels, which 0211 had already answered

The budget form and the goal form kept the amount (`flex-1 min-w-0`) and
*Currency* (`w-28`) on one `flex gap-4` row at every width. At text size 1
in English the budget form's amount field was 120px wide and its resting
label showed 96px of *Budget Amount*, ending in an ellipsis. At 1.3 the
goal form's amount field was 67px wide and showed 59px of *Target amount*'s
146px, and 59px of *目標金額*'s 95px in ja and tc.

The browser run of PR #635 met the same cut (journey 139 in
[../e2e.md](../e2e.md)), and `71da013a`, *fix(budgets): stack the amount
over the currency where its label would be cut*, answered it. 0211 records
it under *Two fields in one row of a dialog*: the row takes
`stacking($basis)` from `src/theme/_amount-row.scss`, its first field
`flex: 1 1 calc(9.5rem + 32px)`, so wherever the amount would have less
than that it takes the whole line and the currency stands under it. In a
320px window that is every text size. It is held in en, ja and tc by:

- `budget-form.component.spec.ts`, describe *the amount and the currency
  (real template)*: *stacks the currency under the amount in a 312 px
  dialog at text size 1, each label whole, in en* and its eleven siblings,
  at 312 and 320px and at text sizes 1 and 1.3;
- `goal-form.component.spec.ts`, describe *its amount and currency row, as
  the dialog gives it at a phone and at a desktop*: *stacks the currency
  under the amount in a 320 px dialog at text size 1, each label whole, in
  en* and its five siblings, at text sizes 1 and 1.3.

Each holds the currency's top at or under the amount's bottom, the amount
as wide as its row, and each label's words, the catalog's, inside the
label's box.

Journey 139 read the two forms in a browser at 320px in English at text
sizes 1 and 1.3 and in ja and tc at 1.3. ja and tc at text size 1 have been
read by the specs alone.

### Smart Search's box was named by a placeholder that the box cut

`ai-search-dialog.component.html`'s input bound `aiSearch.placeholder` as
its `placeholder` and had no `mat-label`, no `aria-label` and no
`aria-labelledby`.

- **The placeholder was the box's only name.** Where nothing else names a
  text box, axe and Chromium take its placeholder
  ([0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
  Before the change the naming case below read the box's name as
  `'Ask about your transactions…'`, the placeholder's words with their
  ellipsis.
- **The box cut it.** At text size 1 in English the box had 127px of text
  beside *Search* for a prompt of 201px, and read *Ask about your tra*. At
  1.3 the prompt was 182px in a box of 123px in ja and 141px in 123px in
  tc. A placeholder is one line, and a box shows as much of it as fits.

Three things moved between that reading and this record, and none of them
answered it. 0211 made the dialog the window's width on a phone, 16px more
than the 304px it had at 320px when the issue was read. The catalogs took
one ellipsis character for three dots
([0216](0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md)),
and tc took *你* for *您*
([0233](0233-one-word-for-one-thing-in-tc-and-ja.md)). So the words retired
here are *Ask about your transactions…*, *取引について質問…* and
*詢問你的交易…*. The placeholder was not measured again in the wider
dialog. By the issue's own figures it lacked 74px in English at text size 1
and 59px in Japanese at 1.3, against the 16px the dialog gained.

The field shares its row with *Search*, which grows with the text while
the window does not. The row is as the change found it. Read in Karma with
Verdana pinned, by logging that was not kept: *Search*, the field, and the
box inside the field, which is the field less Material's 32px of side
padding. They were read in a 240px body; in a 272px body, the body of a
320px window's dialog, each field and each box is 32px wider.

| Language, text size | *Search* | Field and box, 272px body | Field and box, 240px body |
|---|---|---|---|
| en, 1 | 97.03px | 166.97 and 134.97px | 134.97 and 102.97px |
| en, 1.3 | 111.7px | 152.3 and 120.3px | 120.3 and 88.3px |
| ja and tc, 1 | 76.2px | 187.8 and 155.8px | 155.8 and 123.8px |
| ja and tc, 1.3 | 84.64px | 179.36 and 147.36px | 147.36 and 115.36px |

The field is 56px tall at text size 1 and 63.2px at 1.3.

### Why no case saw it

No spec pinned the placeholder, none read the box's name, and none laid the
dialog out at a phone's width. An axe pass has nothing to say about a text
box that a placeholder names.

## Decision

### The question is a label above the field

In `ai-search-dialog.component.html` the first child of
`mat-dialog-content`, above `.search-row`, is:

```html
<label class="search-label" for="ai-search-question">{{ 'aiSearch.questionLabel' | translate }}</label>
```

On the input, two literal attributes stand where
`[placeholder]="'aiSearch.placeholder' | translate"` stood:

```html
id="ai-search-question"
aria-describedby="ai-search-hint"
```

and the examples line carries the id the second one names:

```html
<p class="hint" id="ai-search-hint">{{ 'aiSearch.examplesHint' | translate }}</p>
```

`matInput`, `cdkFocusInitial`, `[(ngModel)]`, `[disabled]` and
`(keydown.enter)` are as they were. In
`ai-search-dialog.component.scss`:

```scss
.search-label {
  display: block;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-secondary);
}
```

- **It is a block of the body's width, and nothing in the rule can cut
  it.** It sets no `white-space`, no `overflow` and no `text-overflow`, so
  its words wrap where a line ends and the label grows by a line.
- **Its size is in the type scale.** `--text-sm` is 0.875rem: 14px at text
  size 1 and 18.2px at 1.3.
- **It looks like the labels Settings already has.** The size, the weight
  and the colour are those of the Accessibility section's `.row-label`.
- **`.search-row` is untouched.** Its `margin-top: 4px` is now the gap
  between the label and the field.

### The label names the box, and the examples line describes it

- **The name.** A `<label for>` is a text box's name before any
  placeholder. Its words are `aiSearch.questionLabel`, new in the three
  catalogs: en *Ask about your transactions*, ja *取引について質問*, tc
  *詢問你的交易*, the placeholder's words less their ellipsis.
- **No placeholder.** `aiSearch.placeholder` leaves the three catalogs. Its
  one caller was this input.
- **The description.** The examples line, `aiSearch.examplesHint`, stood
  under the row already, as a paragraph nothing tied to the box. Its words
  are unchanged, and the box now points at it.
- **Both ids are literal**, `ai-search-question` and `ai-search-hint`, as a
  literal `aria-describedby` needs. The Accessibility section's three
  switches carry theirs the same way. The seventh rule of
  `icon-labels:check`
  ([0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md))
  reads a literal `for` and a literal `aria-describedby` and fails one that
  names no literal `id` in its own template; it passes both.

**How Material treats the literal `aria-describedby`**, read in the source
of 22.2.7:

- `MatInput` takes `aria-describedby` as an input of its own,
  `userAriaDescribedBy`, and has no host binding for the attribute. Its
  `describedByIds` reads the ids on the element, and its
  `setDescribedByIds` sets the attribute, or removes it when the list is
  empty. A literal attribute is therefore both written to the element by
  Angular and handed to that input as a string.
- `MatFormField._syncDescribedByIds` builds the list it writes: the ids of
  `userAriaDescribedBy` first, then the field's hint ids or its error ids,
  then every id already on the element that the field did not write the
  last time. It hands the list to `setDescribedByIds`. It runs when the
  field's content is ready, when the control's `stateChanges` carry a new
  error state or a new `userAriaDescribedBy`, and when the field's hints or
  errors change.
- So the hint's id is the first id Material writes, each time it writes.
  Read in the rendered template, the box carried
  `aria-describedby="ai-search-hint"` after the first render, after focus
  and after it was disabled and enabled again, and its tag carried no
  `placeholder`.

### The amount rows take no code

0211's rule answers the issue's first criterion, and the eighteen cases
named above stand as they were. This record adds no code and no case to the
budget form or the goal form. The browser run read both forms' labels
again at 320px, at text sizes 1 and 1.3, in en, ja and tc, as journey 167
of [../e2e.md](../e2e.md): each whole and inside its field (*What the
browser runs found*).

### Where it is held

The nineteen new unit cases are in
`src/app/shared/components/ai-search-dialog/ai-search-dialog.component.spec.ts`:
eighteen in the describe *the question above the box (real template)* and
one in *colours*. The eighteen render the dialog's real template in the
words of the three real catalogs, through `catalogTranslator`. The one
in *colours* reads the dialog the file's outer setup built, whose stub
translator answers a key with the key, so the label it reads holds
`aiSearch.questionLabel` and not a catalog's words.

- **The name and the description, in each language** (three). *names the
  search box by the label above it, with no placeholder, and describes it
  by the examples line, in en*, and the same *in ja* and *in tc*. Each
  holds that the catalog's `aiSearch.questionLabel` is the words pinned in
  the spec; that the label's text is those words and its `for` is the
  box's id; that `accessibleName` of the box is those words; that the box
  has no `placeholder` attribute; that its `aria-describedby` is set and
  is the examples line's id; that `accessibleDescription` of the box is
  the catalog's `aiSearch.examplesHint`; and that the attribute is still
  that id after `isLoading` has disabled the box and given it back. The
  ids are compared with each other, and the case spells neither. Before
  the change each failed with, in en,
  `the box's name: Expected 'Ask about your transactions…' to be 'Ask about your transactions'.`,
  `a placeholder on the box: Expected true to be false.` and
  `the box's description: Expected '' to be 'Try: "how much did I spend on groceries last month" or "transactions over $50 in March"'.`
  among others.
- **Whole above the field, at two widths and two text sizes** (twelve).
  *stands the question whole above the field in a 272px body at text size
  1, in en* and its eleven siblings: a 272px and a 240px body, text sizes
  1 and 1.3, en, ja and tc. 272px is the body of a 320px window's dialog:
  the window's width, which a dialog takes on a phone (0211), less
  Material's 24px of padding on each side. 240px is 32px narrower, which
  is narrower than a scrollbar in the body leaves it. The host is set to
  the body's width, Verdana is pinned with `pinToggleFace`
  ([testing.md](../testing.md#karma-serves-no-fonts)), and 1.3 is set
  through `atExtraLarge`. Each holds relations and no figure of the face:
  the body is as wide as the reading; the label's box is inside the body
  on three sides, and its bottom is at or above the field's top; the label
  has a box of its own, which its words do not overrun (`scrollWidth` no
  more than `clientWidth`); the body does not scroll sideways; and in en
  no word is split across lines (`brokenWords`). No line count and no
  width of the words is asserted. Before the change each failed with
  `en in a 272px body at 1: the label above the box: Expected null not to be null.`
  and its like.
- **A second line, and still whole** (three). *wraps the question to a
  second line in a body too narrow for one, and cuts nothing, in en*, and
  the same *in ja* and *in tc*. From 272px at text size 1.3 the body
  narrows 8px at a time until `textLines` counts a second line. The case
  holds that it did, and the holds above then apply at that width. This
  is what a placeholder and a floating label cannot do.
- **Its colour** (one). In *colours*, *paints the question above the box
  at AA or better on the dialog, in both themes*: the painted colour
  against the painted background, at 4.5:1 or more, in light and in dark.
- **The cases that land on the box are unedited.** The four under *focus
  after a preview delete, through the real rows* find the box by
  `input[matInput]`, which stands.

The file ran 71 of 71 after the change, where it had held 52, and 88 of 88
with `translation-keys.spec.ts`.

**On the emulators.** `src/app/dialog-sizes.smoke.spec.ts`, *names Smart
Search's box by the label above it, with no placeholder, in a 320px pane
opened from the header*. On `/data` in the real shell the case presses the
header's Smart Search button and reads the dialog the app opens, in the
English catalog's words: the pane 320px wide, the label's words the
catalog's and its `for` the box's id, no placeholder, the box's accessible
name the label's words, and the label inside the pane, not cut, above the
field. With `for` taken off the label it failed with
`the box the label is for: Expected '' to be 'ai-search-question'.` and
`the box's name: Expected '' to be 'Ask about your transactions'.`

**What was read.** In Karma on one Mac, with Verdana pinned, by logging
that was not kept; no case asserts a figure below. The cases stand the
template outside Material's dialog container, so the label is on the
page's line height of 1.5 there. Its weight is 500. The label's top is the
body's top, and the field starts 4px under the label's bottom in every
row.

| Language, text size | Its words on one line | In a 272px body | In a 240px body |
|---|---|---|---|
| en, 1 | 196.94px | one line, 21px | one line, 21px |
| en, 1.3 | 255.88px | one line, 27.3px, with 16px to spare | two lines, 54.59px |
| ja, 1 | 112px | one line, 21px | one line, 21px |
| ja, 1.3 | 145.53px | one line, 27.3px | one line, 27.3px |
| tc, 1 | 84px | one line, 21px | one line, 21px |
| tc, 1.3 | 109.14px | one line, 27.3px | one line, 27.3px |

The three wrap cases stopped at 248px in en, 144px in ja and 104px in tc,
each then on two lines, 54.59px. The colours case read
`rgb(55, 65, 81)` on `rgb(251, 248, 255)` in light, 9.80:1, and
`rgb(229, 231, 235)` on `rgb(18, 19, 25)` in dark, 14.97:1.

**In Material's own container, diagnostic-grade.** A probe that was not
kept opened the dialog through `MatDialog` under `provideAppDialogs()`
with `dialogSize('roomy')` in Karma's 756px window, where its pane is
520px, and then set the pane to 320px and to 288px wide by hand, not by a
window of that width.

- The body is padded 24px a side: 272px inside in a 320px pane and 240px in
  a 288px one.
- The label is 14px on a 20px line at text size 1 and 18.2px on a 26px
  line at 1.3, the dialog's own line height, at weight 500 and
  `rgb(55, 65, 81)`, with no margin. It starts at the body's top, and the
  field starts 4px under it.
- In a 320px pane en, ja and tc each took one line, 20px tall at text size
  1 and 26px at 1.3, the label 272px wide and its `scrollWidth` equal to
  its `clientWidth`.
- In a 288px pane all three took one line at text size 1, and ja and tc
  one line at 1.3. en took two lines there, 52px. In that reading the body
  also carried an 8px scrollbar and the label was 232px wide, since the
  taller dialog no longer fitted Karma's 413px frame.
- The box held focus as the dialog opened and carried
  `aria-describedby="ai-search-hint"`.

## What was rejected

- **A floating `mat-label`.** Material lays a field's label on one line and
  cuts it with an ellipsis (`.mdc-floating-label` is `white-space: nowrap`,
  `overflow: hidden`, `text-overflow: ellipsis`), which is what 0211 met
  on *Budget Amount*. At rest it stands in the box at the input's own text
  size, where the placeholder stood and was cut. Floated it is drawn at
  three quarters of that size and is still one line. In the pinned face,
  in English at text size 1.3, the question on one line is 255.88px in the
  label's smaller 18.2px, and the field it would float over is 152.3px in
  a 272px body.
- **A shorter placeholder.** A placeholder is one line at any length, so
  shorter words only move the width and the text size at which the box
  cuts them, in three languages. It also goes once the box holds a
  question, so the words that say what the box is for are gone while the
  reader is writing in it. And it names a box only where nothing else
  does: the issue asks for a name that is not the placeholder.
- **A bound `[attr.aria-describedby]`.** It makes Angular a second writer
  of an attribute Material's field also writes. Each of Angular's writes
  replaces the whole attribute, the field's own hint or error ids with it,
  until the field next syncs. The plan's reason was the stronger one, that
  Material's input removes a bound attribute, and it did not reproduce. A
  probe that was not kept stood three inputs in outline fields with no
  hint and no error, the literal, `[attr.aria-describedby]="id()"` and
  `[aria-describedby]="id()"`. All three kept their id through the first
  render, a second pass, a disable and enable, focus, a change of the
  bound id, which both bound forms followed, and a field built late: the
  field's sync keeps an id it finds on the element and did not write. This
  field has no `mat-hint` and no `mat-error`, so nothing of the field's
  would have been lost today. The reason that stands is the narrower one:
  through the input the attribute has one writer, and the field merges the
  id with its own on the day a hint or an error joins it. 0191 took the
  input for the filter dates on the same ground, in the words that the
  attribute bound directly "would be overwritten". `[aria-describedby]`
  bound to a member goes through the same input as the literal; the id is
  a constant, and a literal is what the gate reads.
- **An `aria-label`.** It names the box and shows nothing. 0196 named the
  transaction filters' search box that way and kept its placeholder. Here
  the placeholder is the part the box cuts, so an `aria-label` would have
  left the cut words on the screen, or no words at all once they were
  taken away.

## Consequences

- **The box is named by the question in each language**, without the
  ellipsis: *Ask about your transactions*, *取引について質問*,
  *詢問你的交易*. Its name was the placeholder's words.
- **The box has a description**, the examples line. `cdkFocusInitial` still
  puts focus on the box as the dialog opens, so the box takes focus with
  its name and its description.
- **An empty box shows nothing inside it.** The question stands above it
  and the examples under it, whether or not the box holds a question.
- **The question is never cut.** Where a line of it does not fit the body
  it takes a second line, and the field moves down by that line.
- **The dialog is taller by the label**: by 20px at text size 1 and 26px at
  1.3 where the question takes one line, as the probe read it in
  Material's container.
- **The row is as it was.** The field still shares its line with *Search*.
- **One key in and one out** in each catalog: `aiSearch.questionLabel` for
  `aiSearch.placeholder`.
- **The budget and goal forms are as 0211 left them.**

## Departures from the issue and the plan

- **The placeholder is not kept as a hint.** The issue proposed a label
  and the placeholder kept beside it. Its words are the label's, the box
  would still cut them, and the examples line already under the box is the
  hint.
- **No code for the amount rows.** The issue asked for the amount and the
  currency to stack. They already did, by `71da013a`.
- **The phone's body is 272px, not 240px.** The plan called a 320px
  window's dialog body 240px. `styles.scss` gives every dialog size
  `100vw` under 600px, Material pads the body 24px a side, and this
  dialog's `mat-dialog-content` carries no padding of its own, so the body
  is 272px; 240px is the body of a 288px pane. The layout cases run at
  both, so there are twelve where the plan had six.
- **`brokenWords`, not a copy of `linesPerWord`.** The plan took the
  per-word reading from the recurring list's spec, where the helper is
  local. `brokenWords`, exported from `core/services/testing/toggle-row.ts`,
  takes the same reading: a word whose boxes do not share a line. It is
  asked in en alone. It reads a run with no space in it as one word, so a
  ja or tc question on two lines would be listed whole; those two are held
  inside the body, above the field and not cut.
- **Three wrap cases the plan did not list.** In the pinned face only en at
  1.3 in a 240px body takes a second line, and in the runner's face the
  fixed widths may wrap nowhere or elsewhere. So a case narrows its own
  body until the label wraps and holds it whole there, in each language.
- **The ids are literal.** 0196's save box takes its id from a counter, so
  that each panel's label names its own box. A literal `aria-describedby`
  cannot name a counted id, so both ids here are written out.
- **The dialog is built again for each language.** The spec's `openIn`
  destroys the dialog the outer setup built and builds one in the
  language's words. The translate pipe keeps the words it first read from
  a stub that has no locale signal, and two dialogs on the page would
  share the ids.
- **The reason for the literal is narrower than the plan's.** *What was
  rejected* gives it.

## What the browser runs found

Two readings on 2026-12-14 in the desktop browser pane against the
emulators ([journey 167](../e2e.md#167-prompts-read-whole)), at 320 by
640, in en, ja and tc at text sizes 1 and 1.3, the language and the size
written to the profile document and the page reloaded. The first was
read with the pane in view; the second, of the final code tree,
`ce4690c5`, with it out of view. They agree.

**Smart Search.** The question is a `label` whose `for` is
`ai-search-question`, on one line with no word split, inside the
dialog's body, at x 24 to 296 at text size 1 and 24 to 288 at 1.3, above
the field and not cut, its font 14px at 1 and 18.2px at 1.3. The box has
no `placeholder`; its name is the label's words, *Ask about your
transactions*, *取引について質問* and *詢問你的交易*; and its
`aria-describedby` is `ai-search-hint`, the examples line, in each
language.

**The budget form and the goal form.** *Create Budget* and *Create
Goal*, each pane 320px wide: every floating label is whole and inside
its field, in each language at each size. The amount stands over the
currency, 264 and 112px wide at 1 and 250 and 146px at 1.3. In en at 1,
where the budget form has six labels and the goal form five, *Budget
Amount* is 119.8px in its 264px field, *Currency* 53.1px in 112px and
*Target amount* 112.9px in 264px; in en at 1.3, *Budget Amount* is
155.4px in 250px, *Target amount* 146.4px and *Start Date (Optional)*
197.8px; in ja at 1.3, *予算額* is 73.3px in 250px.

No defect was met. The label stood on one line in every reading, so the
wrapped label the cases hold was not seen in a browser. Not read: high
contrast; a screen reader; and WebKit.

## Known gaps

- **What the specs do not read, and the browser run did.** No spec reads
  the dialog in a real 320px window, in the app's own face, or with its
  real line breaks; in the dialog the app opens, the emulator case reads
  the box's name, and no spec its description. The budget and goal
  forms' amount labels in ja and tc at text size 1 had been read by
  specs alone. Journey 167 of [../e2e.md](../e2e.md) read all of it at
  320 by 640, in en, ja and tc at both text sizes, twice (*What the
  browser runs found*).
- **The cases stand the template outside Material's container.** The host
  is given the body's width, so the container's padding and its line
  height are in no case. In the container the label takes the body's line
  height, which the probe read, and the body's letter-spacing, which
  Material's stylesheet gives and nothing measured: the width of the
  label's words on one line was read in the spec's rendering alone. What
  the container gives was read once, by a probe that was not kept, in a
  pane sized by hand.
- **The emulator case reads the name, in one language at one text
  size.** It opens Smart Search from the header in English at text size 1
  and reads the label and the box's name. The examples line as the box's
  description, text size 1.3, ja and tc are not in it. Its pane is 320px
  by the overlay container's `--dialog-width-roomy` and
  `--dialog-max-width`; Karma's window stays 756 by 413.
- **Two Smart Search dialogs open at once would share the two ids**, and a
  label finds its box by that id. Nothing in
  `SmartSearchOpenerService.open()` refuses a second. It cannot happen
  today: the dialog is modal, both of its doors, the header's button and
  the saved answers' empty state, stand behind its backdrop, and no
  shortcut opens it.
- **High contrast was not read for the label.** `--text-secondary` is one
  of the tokens both high-contrast palettes move, to `#1f2937` in light
  and `#f3f4f6` in dark, and the colours case reads light and dark alone.
- **No screen reader has listened.** The name and the description are read
  from the accessibility tree axe builds. How a reader speaks the examples
  line, and how often, each time the box takes focus, was not heard.
  Journey 167 read the box's name and its `aria-describedby` in the
  page, in three languages, and listened to nothing.
- **English at 1.3 fits one line of a 272px body by 16px in the pinned
  face**, and by 8px once the body has given 8px to a scrollbar. A face a
  little wider puts it on two lines, which the wrap cases hold whole. No
  case says which it is on a phone. In the app's own face journey 167
  read it on one line, in a body from x 24 to 288.
- **The runner's face has not read these cases.** They assert relations
  and no line count; the first run on the Linux runner is the reading of
  it.
- **The placeholder in the dialog 0211 widened was never measured.** That
  it was still cut there rests on the issue's figures and the 16px the
  dialog gained, not on a reading.
