# 225. A filter date's refusal waits out every entry

**Status:** Accepted, implemented · **Date:** 2026-12-09 · **Issues:** #615

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../locale-formatting.md](../locale-formatting.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

The transaction filters' *From* and *To* say why typed text is refused,
*Enter a valid date.*, and mark the field invalid only once the field is
left, on every entry and not the first alone. While the reader is typing,
the reason is empty, `aria-invalid` is `"false"` and no error outline is
drawn, however often the field was left before. A reader who comes back to
a field that still holds refused text keeps the reason until a key changes
the text. The finding is draft F52 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Amends
[0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md),
*The filter dates are described*: the reason no longer follows `touched`
and a parse error alone.

## Context

0191 gave each filter date a description of its own, off the screen and
polite, that reads `datepicker.dateInvalid` while the field is touched and
holds a parse error. Its Decision says the text appears when the outline
does, once the reader has left the field, and it rejected reading the
description while the reader types, since every first keystroke of a date
is text that is no date.

That held for a first entry only. Read on 2026-11-28 against the emulators,
on `/transactions` at 1024px in Japanese, on the filters' *開始*, which
earlier Tabs had left: emptied, with focus in the field, its description
was empty and `aria-invalid` `"false"`. One key, `A`, with focus still in
the field: the description read *正しい日付を入力してください。*,
`aria-invalid` was `"true"` and the form field carried
`mat-form-field-invalid`. `0`, as a date such as 05/03/2026 begins, read
the same.

`touched` turns true at the first blur and stays true. The reason's `@if`
asked `touched` and the parse error, and Material's own error state, which
draws the outline and sets `aria-invalid`, follows `touched` too, so from
the second entry on all three turned at the first keystroke and the polite
region spoke while the reader was still typing.

#615 offered a matcher that also asks that the field not hold focus.

## Decision

### Typing, not focus, holds the refusal back

`TransactionFiltersComponent` keeps a signal for each field, `startEditing`
and `endEditing`, set by the input's own `input` event and cleared on
`blur`. Coming back to a field sets nothing.

Each field has an `ErrorStateMatcher`, `startRefused` and `endRefused`,
bound by `[errorStateMatcher]`: the field shows as refused when its control
is invalid and touched and its text is not being typed. The reason's `@if`
asks the same matcher, and that the error is `matDatepickerParse`, so the
outline, `aria-invalid` and the description turn together, as 0191 has
them.

| The field | Reason | `aria-invalid` | Outline |
|---|---|---|---|
| typed into for the first time, not yet left | empty | `"false"` | none |
| left holding text that is no date | *Enter a valid date.*, said politely | `"true"` | error |
| typed into again | empty | `"false"` | none |
| left again holding text that is no date | the reason, said again | `"true"` | error |
| come back to while it holds refused text, before any key | the reason, kept | `"true"` | error |
| given a day from the calendar | empty | `"false"` | none |

The owner chose *while typing* over *while focused*. A matcher that asked
only that the field not hold focus would also empty the reason when a
reader Tabs back to a field that still holds bad text, the moment they need
it.

### What clears the hold

`blur` clears it. A day picked from the calendar while refused text is
being typed makes the field valid, and the hold ends at the next blur, so
the next refused entry is said when it is left. A change of language or of
date format revalidates the field
([0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md));
one made while refused text is being typed again leaves no reason, and a
refusal typed after it is said in the new language.

### Where it is held

`transaction-filters.component.spec.ts`, under *text that is no date*, the
describe *on every entry, not the first alone*, through the real template:

- for From and for To, in en, ja and tc: *refused once and left: a new
  keystroke says nothing and marks nothing, and leaving again says why*;
  *come back to while it still holds the refused text: keeps the reason and
  the outline before any key*; and *refused: a day picked from the calendar
  takes the reason and the outline away*;
- *a day picked while refused text is still being typed leaves nothing held
  back for the next entry*;
- *a language switch while From's refused text is being typed again leaves
  no reason and none held back*.

The cases of 0191 and 0206 beside them still hold a first entry.

- **On the emulators.** `app.smoke.spec.ts`: a second entry into *From*
  reads no reason before its blur.
- **In a browser.** Journey 156 in [../e2e.md](../e2e.md).

## What was rejected

- **Hiding the refusal while the field holds focus.** #615's own example.
  A reader who Tabs back to a refused field would find the reason gone and
  the field marked valid while it still holds the text that was refused.
- **Changing the reason's `@if` alone.** The outline and `aria-invalid` are
  Material's error state and would still have turned at the first key.

## Consequences

- A reader correcting a filter date hears nothing until they leave the
  field, on every entry.
- From and To no longer use Material's default error state. A third date
  in the filters needs its own signal and matcher, or it refuses at the
  first keystroke of a second entry.
- The reason is said again each time a refused field is left, since the
  description empties while the text is typed and fills on the blur.

## Departures from the issue and the plan

- **Typing, where the issue's example said focus.** The owner's decision,
  above.
- **Two cases more than the plan's.** A day picked, and a language
  switched, while refused text is being typed: each is held to leave no
  hold behind for the next entry.

## What the browser runs found

Two readings on 2026-12-09 against the emulators (journey 156 in
[../e2e.md](../e2e.md)), on *From* in English and on *To* in Japanese at
375px: the reason came at the first blur, stayed when the field was
focused again, went at the first key of the second entry with
`aria-invalid` back to `false`, and came back at the next blur. No defect
was met.

## Known gaps

- **The hold is set by the `input` event alone.** Text that reaches a
  touched field without one is refused at once.
- **The other date fields were not read.** The dates of the app's forms
  keep Material's default error state, which follows `touched`; whether a
  second entry there is refused at its first keystroke was not driven.
- **Nothing was heard on a screen reader.** The specs read the
  description's text, `aria-invalid` and the outline's class, not what is
  spoken when the polite region fills.
