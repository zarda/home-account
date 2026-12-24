# 280. A confidence off the scale is no number

**Status:** Accepted · **Date:** 2026-12-25 · **Issues:** #621

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md),
[../prompts.md](../prompts.md), [../testing.md](../testing.md) and
[../e2e.md](../e2e.md).

The categorizer's prompt asks for a confidence from 0 to 1. A model that
answered 72 was clamped to 1, and the review card said the AI *was 100%
sure* of a category it had graded lower. Now a figure below 0 or above 1 is
read as no number at all: the row keeps its category, is marked as the
model's suggestion with no figure of its own, and the card's sentence
quotes no percent. A receipt's amount and date keep their clamp, for a
reason given below. The finding is a criterion of #621, a row of tracker
#622.

Closes two gaps of
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md):
an off-scale number that read as certainty, and the four emulator
categorizer fakes that answered 0.9 with no mark.

Applies 0206's own rule for an answer with no number, `model`, and
[0045](0045-a-confidence-grade-names-its-source.md)'s, that a grade names
its source.

## Context

`applyCategorizations`, in `categorization.utils.ts`, turns every
provider's categories into review rows. A placed answer that carried a
number is marked `reported`, and the review card quotes that number. One
that carried none is marked `model`, graded 0.8 by default, and reads
*Suggested by the AI — check that it fits*.

`normalizeConfidence` decided what a number was, and clamped what it took:
72 and 1.7 became 1, marked `reported`. The card then read *Suggested by
the AI, which was 100% sure of it*. 0206 listed it and left the choice
open: clamp, rescale, or read it as no number.

## Decision

### Outside 0 to 1 there is no number

`normalizeConfidence(value, fallback)` returns the value when it is from 0
to 1, both ends included, and the fallback otherwise. A numeric string is
read as its number, and a negative zero as 0. So `applyCategorizations`
marks an off-scale answer `model`, at 0.8, exactly as it marks an answer
with no number.

| The answer's confidence | Before | Now |
|---|---|---|
| 0.72 | 0.72, `reported` | the same |
| 0 or 1 | that number, `reported` | the same |
| 72, `'72'` or 1.7 | 1, `reported` | 0.8, `model` |
| -0.2 | 0, `reported` | 0.8, `model` |
| none | 0.8, `model` | the same |

The contract is in this one function, so it holds for every provider. The
prompt's words do not change.

### Rescaling was rejected

A 72 is most likely 72 of 100, and dividing by 100 would keep its meaning.
But a 1.7 may be out of 2, 5 or 10, and nothing in the answer says which
scale the model chose. The card quotes the figure as the model's own, so a
wrong guess would put a number in its mouth.

### A receipt's fields keep their clamp

`readConfidence`, in `receipt-extraction.utils.ts`, reads the grade a cloud
reader gives an amount or a date, and still clamps to 0 to 1. Two things
differ there.

- A field's grade is quoted only when it is under 0.7
  (`VERIFY_FIELD_THRESHOLD`), so a figure clamped to 1 is never read out as
  *100% sure*.
- `resolveImportDate` checks that a date is plausible, not more than a day
  ahead nor ten years back, only on a graded date: a row from a CSV has no
  grade and may be old. Reading a 72 as no grade would switch that check
  off. The offline queue's drain runs through it too, and writes its rows
  with no review.

So the two readings of a confidence part here on purpose.

### Where it is held

- `categorization.utils.spec.ts`: *keeps a value from 0 to 1 and falls back
  for one outside it*; *reads a percent, as a number or as a string, as no
  number*; *keeps both ends of the scale and what lies between them*;
  *marks a placed answer graded off the 0 to 1 scale as the model's, and
  one at either end of it as reported*. *marks an answer that carried its
  own number as reported* had pinned the clamp for 1.7 and now holds it to
  `model`.
- *reads a confidence off the 0 to 1 scale as no number*, with 72 and 1.7,
  in `gemini.service.spec.ts`, `openai.service.spec.ts`,
  `claude.service.spec.ts` and `cloud-llm-provider.base.spec.ts`.
  OpenRouter's spec holds its transport and has no harness for a
  categorization, so the base class's case stands for it.
- `gemini.service.spec.ts`: *passes a model-reported confidence from 0 to 1
  through, and gives 0.8 to one off that scale*, which replaces the case
  0206 quotes as pinning the clamp.
- `category-suggestion.component.spec.ts`: *says the AI suggested the
  category, with no percent, for a grade the answer did not carry, in
  ${locale}*, for the three languages.
- The fields' clamp: *clamps a model that answered outside the range*, in
  `receipt-extraction.utils.spec.ts`, untouched, and *a date the model
  graded 72 is still a graded date, so a year out of the window lands on
  today, marked implausible*, in `import-dto.utils.spec.ts`.
- On the emulators, `import-wizard.smoke.spec.ts`: *grades a categorizer's
  answer of 72 as the model's suggestion, with no percent on the card, and
  stores its category without where it came from*.
- Journey 216 of [e2e.md](../e2e.md).

The plan had the emulator case show the stored row and its import record
carrying `model`. They never do: `categorySource` and `categoryConfidence`
are marks of the review step, written nowhere, as 0206 says. The case reads
`model` on the review row and on the card, and proves on the server that
neither document holds either mark.

### The emulator's fakes answer through the real mapper

The four categorizer fakes in `import-wizard.smoke.spec.ts` returned rows
graded 0.9 with no source, a shape the app never makes. They now answer
through `applyCategorizations` over the loaded catalogue, by the helper
`answerThroughTheMapper`, and each case reads its row as `reported` at 0.9.

The change showed that one of the four was never asked. An earlier case in
the file had taught category memory the same merchant, and memory answered
first. That case now deletes the memory entry, as it already did the
merchant's tags, and reads the same alone or in order.

## Consequences

- The review card says *100% sure* only where the model itself answered 1,
  or a figure that rounds to 100%.
- An answer above the scale shows the same green dot as before, with the
  sentence for an answer that gave no number. One below it, which used to
  be graded 0, is graded 0.8 with them.
- The three languages gain no string.

## What the browser runs found

Journey 216, read on 2026-12-25 on the emulators as the seeded account. The
app's window was off screen for the run, so it was not read in view: what
is read is the model, the DOM and a screenshot. The categorizer was a
stand-in, a provider armed in the page that answers from a queue, so the
readings are diagnostic-grade. The real wizard sent it one request, with
the categorizer's own prompt.

A four-row CSV was read, and the one answer graded its rows four ways:

| The answer | Grade and source | The card's sentence |
|---|---|---|
| 72 | 0.8, `model` | *Suggested by the AI — check that it fits* |
| 1.7 | 0.8, `model` | the same |
| 0.72 | 0.72, `reported` | *Suggested by the AI, which was only 72% sure — check that it fits* |
| no number | 0.8, `model` | *Suggested by the AI — check that it fits* |

In Japanese and Chinese the same three rows carried no percent and the same
one read 72%. Nothing was imported.

A second reading the same day, on the tree at `6c8a5fd9`, queued the
same four answers and read the same: three rows at 0.8 marked `model`,
the bazaar at 0.72 marked `reported`, the same sentences in the three
languages and no *100%* in the wizard. Not in view either.

## Known gaps

- **A low grade on another scale loses its doubt.** A model that means 5 of
  100 gets the default 0.8 and its green dot. The sentence asks the reader
  to check the category and quotes nothing, which is all that can be said
  of a figure whose scale is unknown.
- **A figure from 0 to 1 on another scale is taken at its word.** A 1 that
  meant 1 of 100 reads as 100% sure. Nothing in the answer tells them
  apart.
- **A receipt field graded 72 is still taken as certain**, so its amount or
  date is not flagged for its grade. That is the clamp kept above.
- **OpenRouter's own spec has no categorization case**; the base class's
  stands for it.
- **No real provider's answer was read.** Whether any model the app offers
  answers off the scale is not known from this work.
