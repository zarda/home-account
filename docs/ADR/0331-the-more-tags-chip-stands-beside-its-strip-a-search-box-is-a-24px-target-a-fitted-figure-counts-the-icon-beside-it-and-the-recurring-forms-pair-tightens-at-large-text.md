# 331. The +N tag chip stands beside its strip, a search box is a 24px target, a fitted figure counts the icon beside it, and the recurring form's pair tightens at large text

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716, #645, #673

Reference documentation lives in [../layout.md](../layout.md),
[../ui-overflow.md](../ui-overflow.md),
[../accessibility.md](../accessibility.md) and
[the audit harness's README](../ui-audit/tools/README.md).

Four small things stood in each other's room. The chip that says how many tags
a row hides was laid over the end of its maps link on a phone. The box one
types a search into was 21px tall inside a pill of 40. A flagged amount in the
import review stood past its cell by the width of the flag. And the recurring
form's *Expense* / *Income* pair needed more than its row on a 320px phone at
large text. Each is fixed where it is laid out, and two of the audit's readings and
one spec were corrected with them.

Amends
[0012](0012-a-strip-scrolls-rather-than-growing-the-row.md):
the `+N` chip is no longer pinned inside the strip. It stands beside it.

Amends
[0017](0017-the-row-stacks-and-actions-ride-behind-a-swipe.md):
the menu's 44px is a margin of the line that holds the strip and the chip,
not of the strip.

Closes a gap of
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
the table's sort headers are read by the cell that takes the press.

Closes a gap of
[0317](0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md):
`capture-overflow.mjs` measures as P1 does.

Narrows a gap of
[0320](0320-the-windows-cap-counts-the-rows-the-list-shows-the-date-header-never-reads-none-and-a-rows-maps-link-is-a-24px-target.md):
the tag chip no longer covers the maps link.

Amends
[0213](0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md),
which left the recurring form's group alone because nothing had been read
failing there. Extends the narrow rule
[0266](0266-an-unsized-glyph-takes-its-size-from-the-root.md)
gave the contribute dialog and the transaction form to that sixth group.

Keeps 0012's scroller, 0273's 24px strip and 0320's 24px link and its row's
height.

## Context

- **The chip and the link (#716).** 0012 pinned the `+N` chip to the strip's
  right edge, `position: sticky`, so that it stays in sight. Whatever scrolls
  under it is covered: at 375px, at rest, it lay over some 30px of the maps
  link, and a press there reached the chip.
- **The search box (#716).** P3 listed `.search-input` at 21px at 1440. The
  pill round it is 40px tall and a press anywhere on it goes to the box, but
  the box was under WCAG's 24 by itself.
- **The sort headers (#716).** P3 listed the Date header's inner container at
  20px. The header cell round it is 40px tall and takes the press, as 0273
  had read with a real click.
- **The flagged amount (#716).** `appFitText` measured a value against its
  parent's whole width. In the import review a low-confidence amount shares
  its cell with a flag, so a long one was fitted to a room it did not have and
  stood up to 20px past the cell.
- **The recurring form's pair (#645).** Its row at 320px is 249.6px at *Extra
  large*, and the pair in English needs 294.5px there.
- **A spec that held in one face (#673).** *keeps a four-digit amount beside
  the description* laid its row at a fixed width and failed in Verdana.

## Decision

### The chip beside the strip

Line two of the row is a flex line, `.row-strip`, that holds the strip that
scrolls and, after it, the `+N` chip, 6px off. The strip gives up width and
the chip does not. So the chip is in sight wherever the strip is scrolled,
which is what 0012 pinned it for, and it stands over nothing. A maps link too
long for the strip is cut at the strip's own edge, and all of it that shows
takes a press. Where every chip fits, the `+N` follows the last tag.

The room for the menu is the line's margin, so the chip ends short of the
button as the pinned one did.

### Targets

`.search-input` is 24px tall or more (`min-block-size`). The pill is still
40px. The box that names a saved search needed nothing, and has a case of its
own now.

P3 and P4 read a sort header's container by its header cell, as they read a
row's button by its row (0276), after a press anywhere on the cell was seen to
sort. The note on it says *its header cell takes the press*.

### A fitted figure counts the icon beside it

`appFitText` takes off its parent's width every `mat-icon` that is a sibling
of the value on the value's line: its box, its margins, and a flex parent's
gap. An icon on another line, placed out of the flow or not drawn takes
nothing. Text beside the value is not counted.

### The recurring form's pair

The group takes the narrow rule of `_toggle-row.scss` under
`@container recurring-type (max-width: calc(10rem + 88px))`, 248, 272 and
296px at the three text sizes. The full group in English needs 247.5, 270.5
and 294.5px: its words and glyphs grow with the root and its padding does not,
so a bound in `rem` alone fits no two sizes.

### The readings

`capture-overflow.mjs` evaluates the file of probe P1 in place of its copy of
the measure, so a row's drawer is left out there as it is in P1. The
four-digit case lays its row at the phone's width or, in a face whose figure is
too wide for that, at the narrowest that holds the figure beside the
description's floor, and runs in the app's own face, in Verdana and in Arial.

### Where it is held

| What | Spec |
|---|---|
| The chip clear of the link | `transaction-row.component.spec.ts`, *beside the +N chip of a row with more tags than it shows, at 375px*, a short place and a long one at text sizes 1 and 1.3 |
| The chip in sight | `overflow-guard.spec.ts`, *keeps the +N tag indicator, which is what says tags were hidden* |
| The search boxes | `transaction-filters.component.spec.ts`, *stands the search box itself 24px tall or more, and its pill no taller for it* and *stands the save-search box 24px tall or more* |
| The sort headers | `audit-probes.spec.ts`, four cases |
| The icon beside a figure | `fit-text.directive.spec.ts`, *appFitText, beside an icon*; `transaction-preview-table.overflow.spec.ts`, *ends a flagged amount of … digits inside its cell, the flag beside it counted* |
| The recurring pair | `recurring-form-dialog.component.spec.ts`: the nine rows a 320px, a 360px and a 375px phone leave it over three text sizes, in English, Japanese and Traditional Chinese |

`direction:check` counts six physical sides in the row's stylesheet where it
counted seven: the pin's `right` went with it.

## What was rejected

- **Room at the end of the strip for the pinned chip.** The strip's last item
  would clear the chip only when scrolled to its end; at rest the link would
  still be under it.
- **Taking off whatever stands beside a fitted value, text included.** Text
  can wrap or be fitted itself. A budget's spent and its limit share a line
  that way, and each would have been shrunk with room to spare.
- **New rules in the preview table for its flagged amounts.** Its stylesheet
  is within 0.1 kB of its budget (0314), and any other value beside an icon
  would have kept the fault.
- **Styling the sort header's container to 24px.** The cell already takes the
  press, and the probe was what read it wrongly.
- **A bound for each language on the recurring pair.** One rule for three
  languages costs two of them their glyphs in rows where they would fit, and
  nothing else.

## Consequences

- On a row with more tags than it shows, the strip is narrower by the chip and
  its gap, and a long place name is cut sooner.
- No value beside an icon needs its own room set aside by hand.
- Nothing in a row's strip is sticky now, and the swipe directive's case for a
  pinned chip under a moving row is gone with it.

## Known gaps

- **An icon that appears beside a value already fitted is not seen** until the
  value's text or its parent's width changes.
- **Japanese and Traditional Chinese lose the recurring pair's glyphs** in the
  five narrow rows, though they need 221.5px at the most and would fit.
- **Read in the app's own face in part, and on no phone.**
  [Journey 263](../e2e.md#263-the-transaction-row-an-amount-and-a-toggle-at-phone-width)
  reads the chip, the search boxes, the flagged amounts and the recurring
  pair at a phone's width, in a browser whose window stayed out of view. A
  finger's tap and a strip scrolled by a finger are unread, and the probes
  were not run again over the pages after the change.
