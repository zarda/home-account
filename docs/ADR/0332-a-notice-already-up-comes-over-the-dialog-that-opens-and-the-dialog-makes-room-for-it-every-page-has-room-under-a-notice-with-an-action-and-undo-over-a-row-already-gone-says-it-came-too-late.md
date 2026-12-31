# 332. A notice already up comes over the dialog that opens, and the dialog makes room for it; every page has room under a notice with an action; and Undo over a row already gone says it came too late

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716, #621

Reference documentation lives in
[../page-states.md](../page-states.md#a-notice-that-stands-over-a-page-or-a-dialog),
[../accessibility.md](../accessibility.md#nothing-focused-stays-under-the-undo-notice),
[../receipt-quota.md](../receipt-quota.md) and [../auth.md](../auth.md).

A notice raised while a dialog was open stood clear of its buttons, and one
already up when a dialog opened was buried under it, Undo and all. It now
comes over the dialog, 8px above its action row, and the dialog makes room
under it. With it go four small things about what a notice says or covers: off
the phone the Undo notice covered the end of a full page, Undo over a row that
was already gone said it was restored, the receipt limit dialog said the limit
was reached with some photos still left, and two walks looked for the same
scroller.

Takes up two things
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)
had set aside under *What was rejected*: room at the end of a page off the
phone, and one shared scroller walk. Its note of this date says how; the rest
of that record stands.

Narrows a gap of
[0236](0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md):
a notice already up when a dialog opens is no longer left under it.

Closes a gap of
[0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
a row the finish found already gone told the page nothing.

Keeps 0236's 8px over the action row and 0312's words for an Undo that comes
too late. Keeps the landed mark of
[0278](0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md),
and extends to the row found gone what it says of a delete that landed with
its budget owed.

## Context

- **Buried (#716).** An Undo's window stands still while a dialog is open, so
  its notice stays as long as the dialog does. Opened over it, the dialog hid
  the notice for all of that time.
- **Room off the phone (#621).** 0201 padded the page only where the bottom
  bar shows, and worked out from geometry that 32px were covered elsewhere. It
  is measured now, with a row the page's full width in the real shell in
  windows 768px and 1440px wide: 32px of the last row, in both.
- **The late Undo (#716).** The finish of a kept delete hands the page the
  outcome of a delete it makes. Where the row had gone before it began, it
  made none, handed over nothing, and *Undo* said *restored* over a row that
  does not exist.
- **The limit dialog (#716).** Its first sentence had been put right for the
  case of some images left, and its title still read *Receipt image limit
  reached*.
- **Two walks (#621).** The list's walk to its scroller and the notice's
  differed in one condition, whether the scroller must have more to show.

## Decision

### The notice comes over the dialog

`NotificationService` keeps the notice raised last and, once a dialog that
opened has rendered, looks at it again. If the dialog has an action row and a
`mat-dialog-content`, the notice's overlay is hidden and shown again in one
task, which stacks it last, and it is lifted as one raised over the dialog is.
Nothing is painted between, its entrance does not play again, and it is not
announced again.

Under a dialog with no `mat-dialog-actions`, as the palette is, it stays where
it was: it would cover the dialog's end with nothing to stand clear of. The
same holds for a row with no `mat-dialog-content`, which has no box to give the
room below. A notice raised over that second kind is lifted all the same.

The first notice of a session, raised in the same task that opened a dialog,
is lifted once the dialog is drawn.

### The dialog makes room

While a notice is lifted, the dialog's content box has the notice's height and
16px more padding at its end, and as much `scroll-padding-bottom`. The dialog
grows toward its cap and past it scrolls, so its last field can be read clear
of the notice, and a control there that takes focus is scrolled clear by the
browser. One that held focus as the notice came is scrolled clear by the
service. The notice's place is read again as the dialog changes size, and the
room goes with the notice or with the dialog.

### A press on the notice leaves focus in the dialog

*Undo*, *View* and *Close* leave with their notice, and focus dropped to the
document would be behind the dialog. Before the page hears the press, focus
goes back to the control in the dialog that held it, else to the first control
there Tab reaches, else to the dialog. It holds for a mouse, and for a press
with no pointer, as a screen reader makes one. While a dialog is open the
transaction list offers a restored row neither focus nor a scroll.

### Every page has room under a notice with an action

The rule that pads the end of the shell's scroller by the notice's height and
8px holds with the bottom bar or without it. The page settles back as the
notice goes.

### Undo over a row already gone

The finish tells the page of a row it found gone as it tells it of one it
deleted. *Undo* says *Couldn't restore …: it was already deleted*. Where the
clearing up after it fails, the record keeps its landed mark and the budget
stays owed, as 0278 has it. A record that came marked landed still tells the
page nothing: its row is not read, and one may stand again under its id.

### The limit dialog, and one walk

With some images left and fewer than were offered, the title reads *Not enough
room for these receipt images*.

`scrollerOf(element, { withMoreToShow })` in `src/app/shared/utils/` is the
one walk. The notice asks for an ancestor with more to show; the list, which
adopts its scroller before its rows fill it, does not.

### Where it is held

| What | Spec |
|---|---|
| Over the dialog, and under one it cannot clear | `notification.service.spec.ts`, *already up when the dialog opens* |
| Focus after a press | the same file, *its button pressed over the dialog*; `transaction-list.component.spec.ts`, *with a dialog open over the list* |
| The room in the dialog | the same file, *the dialog's last control, above the action row* and *the room it gave the dialog's content* |
| The room in the page | `main-layout.component.spec.ts`, *leaves the last row of a full … page clear of a notice with an action*, at the two widths |
| The late Undo | `pending-delete-resume.spec.ts`; there too, a row found already gone whose budget step a client that shut down refuses, once the window ends and once Undo is pressed: *marks landed, never kept as a delete to make* |
| The title | `receipt-limit-dialog.component.spec.ts` |
| The walk | `scroller-of.spec.ts` |

## What was rejected

- **Leaving the notice buried and holding its window.** The window is held
  already. The reader who opened the dialog has lost the button for as long as
  it is open.
- **Raising the notice anew over the dialog.** It would be announced twice.
- **Room only in a content box that scrolls already.** It was so at first. In
  a dialog that did not scroll, the last field stood under the notice with no
  way to bring it out.
- **Lifting over the end of a dialog with no action row.** It would cover the
  end of a list with nothing there to stand clear of.
- **One walk with no option.** The list needs its scroller before there is
  more to show, and the notice must pass over a box that has nothing to
  scroll.

## Consequences

- An Undo raised just before a dialog opens can be pressed by a pointer while
  the dialog is open. Tab stays inside the dialog, and Ctrl or Cmd+Z stands
  down as before.
- A dialog that wants its buttons kept clear puts them in
  `mat-dialog-actions` and its body in `mat-dialog-content`.
- A tall dialog is taller, or scrolls sooner, while a notice stands over it.

## Known gaps

- **A dialog whose buttons stand outside `mat-dialog-actions` is not
  handled.** A notice already up stays beneath it, and one raised over it
  covers its end.
- **Only the notice raised last is followed.** Material shows one at a time.
- **A screen reader's cursor can reach the notice from the dialog.** Material
  hides the page behind a dialog and not the other overlays, and its dialogs
  render `aria-modal="false"`. No screen reader was driven over one.
- **The page's room was measured under a stand-in row**, the page's full width
  in the real shell, not under a list's own last row.
  *Closed by
  [0338](0338-a-notice-is-placed-against-a-dialog-as-it-will-stand-once-opened-the-room-under-it-outranks-the-dialogs-own-padding-the-setup-choice-keeps-its-colour-beside-the-side-navigation-and-a-change-that-rounds-to-nothing-reads-no-change.md),
  with no change: a full list's last row was read in a browser and ends above
  the notice, 24px at 1440, 23.9px at 768 and 16.2px at 375.*
- **Not read in a browser or on a device.** The stacking, the room and the
  focus are held in Karma's window. *Narrowed by 0338: journey 264 read them
  in a browser, from the page's own boxes in a pane out of view. No window in
  view and no device has.*
- **The finish in another tab still tells this page nothing**, as 0312 says.

*2026-12-31:* three things were put right once a browser had read this
([0338](0338-a-notice-is-placed-against-a-dialog-as-it-will-stand-once-opened-the-room-under-it-outranks-the-dialogs-own-padding-the-setup-choice-keeps-its-colour-beside-the-side-navigation-and-a-change-that-rounds-to-nothing-reads-no-change.md)).
The notice was placed by the action row as Material draws it in the dialog's
first frame, at four fifths of its size, and nothing placed it again: at 1440px
it stood over *Add Transaction*. The row is now read as it will stand once the
dialog has opened, which is where the 8px is measured to. The room in the
dialog is written with priority over the padding of the dialog's own sheet,
which the transaction form sets with `!important`, so that form gains it too.
And each look is taken with the transitions of the notice and of the content
off: with motion reduced the notice's old margin was read back, and a lifted
notice fell onto the row as the window changed height.
The gap on a browser is narrowed: the stacking, the room and the focus were
read in one, in a window that stayed out of view, and on no device.
