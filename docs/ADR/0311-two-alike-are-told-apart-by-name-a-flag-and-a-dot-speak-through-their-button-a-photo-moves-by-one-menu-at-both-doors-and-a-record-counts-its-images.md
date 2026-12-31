# 311. Two alike are told apart by name, a flag and a dot speak through their button, a photo moves by one menu at both doors, and a record counts its images

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621, #680, #664, #704

Reference documentation lives in
[../accessibility.md](../accessibility.md), [../household.md](../household.md),
[../import-fields.md](../import-fields.md), [../i18n.md](../i18n.md),
[../locale-formatting.md](../locale-formatting.md),
[../ui-overflow.md](../ui-overflow.md), [../data.md](../data.md) and
[../testing.md](../testing.md).

Sixteen lines the whole-app audit and three follow-up lists left on the
import's doors, the household's names and two shared helpers. Two members
who gave no name, and two invites from households of one name, read alike;
each is told apart now. The review card's split field and notes box were
named in words their hints did not show. The amount's flag was a focusable
image beside its button, and the category's dot an image no key reached;
each is a hidden mark whose sentence its button says and opens. The upload
area's files were no list, a photo's name was read twice, and its hint
named only dragging. The camera dialog kept two arrow buttons a tile after
the upload area moved to a row menu. A record made from several images was
named in English. A `## ` line inside a code fence was a heading. A row's
sign could part from its figure, and a side's two currency lines read at
two sizes. These are lines of #621, #680, #664 and #704, which stay open
for the rest of what they list, and rows of tracker #622.

Closes three gaps of
[0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
two members who gave no name read alike, two invites from households of one
name read alike, and the import card's split field and notes box were not
held to their placeholders.

Closes five gaps of
[0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md):
the amount's verification flag was a focusable image whose trigger did not
hold its sentence, a photo's name was read twice, the badge's number was
read as a bare digit, the multi-image hint named only dragging, and the
dropzone's cases measured at 303px.

Closes two gaps of
[0261](0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md):
the camera dialog's tiles kept their arrow buttons, and the hint named only
dragging.

Closes two gaps of
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md):
the dot was a span with a tooltip and no tab stop, and no emulator case
retyped an amount on a row with its reason.

Closes two gaps of
[0230](0230-a-sides-figure-carries-its-sign-joined-and-a-zero-carries-none.md):
the list rows kept an unjoined sign, and two lines in one box could differ
in size.

Closes two gaps of
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md):
an import record's heading could read in English, and a `## ` line between
code fences was a heading.

Narrows one more of 0200's: the file list is a list and a pick says how
many files it listed; a pick that refuses some files still shows its alert
in the render that moves focus. Narrows one of
[0288](0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)'s:
the category dot's sentence opens for the keyboard; the wizard's seal still
does not.

Supersedes one choice that
[0146](0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md)
made and
[0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)
and 0288 kept: the review card's amount flag as a named image with a tab
stop of its own. At rest it is a hidden mark inside the amount button. The
transaction form's amount and date flags are as those records leave them,
and so is the card's flag beside an open amount field. Takes up what 0199
set aside, the inviter in *Accept* and *Decline*. Keeps 0288's directive
and its rejection of a focusable flag, 0261's menu and its focus rule, and
0230's `signedFigure`.

## Context

- **Names.** `memberDisplayName` gives a member with no name the catalog's
  word, so two of them shared every name the members list builds: the chip,
  *Remove a member*, the confirmation, the line under a failed purge. A
  member carries no address. An invite carries its inviter's sign-in name,
  and *Accept* and *Decline* slotted the household's name alone.
- **The split field and the notes box.** en named the split field *Amount to
  split off {{description}}* over a hint that reads *Split amount*, and no
  language's name for the notes box held *Items, details, or notes…*. A
  placeholder is no shown words to the gate's eleventh rule, so neither
  failed.
- **The amount's flag.** 0146 made it a named image, 0185 gave it
  `tabindex="0"`, and 0288 left it so while it moved the date, currency and
  type flags inside their controls. It was a 16 by 16 tab stop 4px before
  the amount button, and the button's name said nothing of the doubt.
- **The dot.** A 10px `role="img"` with a tooltip, in no control, with no
  tab stop. A screen reader met it apart from the category it grades, and a
  reader who came by Tab was never shown its sentence. #704 asked for it
  and for the wizard's seal.
- **The upload area.** Rows were `div`s. A thumbnail's `alt` and the text
  beside it both said the file's name, in the zone and in the wizard's
  preview grid. The badge's digit was read before them. The hint said to
  drag.
- **The camera dialog.** 0261 named its tiles as out of scope: two 40px
  arrows and a remove a tile.
- **A record's name.** Three writers composed it in English: the camera
  capture (*3 images*), the import service and the joined result (*3 images
  (first.jpg, ...)*). Import History heads each card with it.
- **`markdownToHtml`** ran its heading, bold and list rules over every line.
- **`signedAmountText`** wrote `-` and the figure with nothing between, and
  `appFitText` fitted each host alone.

## Decision

### A nameless member carries a number, where two or more stand in one list

`namelessOrdinals(members)` (`person-name.utils.ts`) numbers the members who
gave no name by their order in the list it is handed, and numbers none when
only one is nameless. `memberDisplayName(name, t, form, listNumber?)` writes
`household.unnamedMemberNumbered` or `unnamedMemberInlineNumbered` with it:
*A member (1)*, *a member (2)*; メンバー（1）; 成員（1）. The members list
passes each row's ordinal to its chip, its *Remove*, its confirmation and
its purge line, and a removal keeps the ordinal the row had when it was
pressed, so the notice names the member the button named.

The number is a place in the list as this device read it. It is stored
nowhere.

### *Accept* and *Decline* name the inviter

Where the invite carries a name, `household.setup.acceptNamedFrom` and
`declineNamedFrom` slot the household and the inviter's given name: *Accept
the invite to Trip fund from Sam*. An invite with no inviter name keeps
`acceptNamed` and `declineNamed`. Each name still holds the word its button
shows, in en, ja and tc.

### The split field and the notes box are named in their hints' words

en's `import.splitAmountLabel` is *Split amount off {{description}}*. The
notes box takes a key of its own, `import.notesBoxLabel`: *Items, details,
or notes for {{description}}*, with ja and tc to match their hints. The
*Notes* button that opens the box keeps `import.notesLabel`, the word it
shows.

### The amount's flag stands inside the amount button

At rest the flag is a `mat-icon` with `aria-hidden="true"` and its tooltip,
inside `button.inline-edit`, which carries `appOpenFlagTooltip`. The
button's name is the flag's sentence and then its own words, through
`joinSentences`: *Double-check this amount — …. Edit amount (currently
-$15.00)*. A row loses one tab stop. The sentence opens when the keyboard
reaches the button, as 0288 has it for the other three.

While the amount field is open there is no button to hold the flag, so the
flag beside the field stays 0185's: named, with its own tab stop.

`icon-labels:check`'s self-test gains the shape as two fixtures.

### The dot's sentence is the category button's description

The dot is `aria-hidden="true"`, with no role and no name. A visually
hidden copy of its sentence describes the category button
(`aria-describedby`), so the button reads *Food & Dining*, then *Suggested
from your history*. The wrapper that holds the dot and the button carries
`appOpenFlagTooltip`: a focus that draws an indicator on the button opens
the dot's tooltip, Escape closes it, and so does focus leaving, the open
menu included.

A description, where the flags are a name: every row has a dot, and a name
that led with its sentence would put the same words before each row's
category.

### The upload area's files are a list

`.file-list` is `role="list"`, named `import.fileListLabel` (*Files to
import*), and each row a `listitem`. A pick that lists files announces
`import.filesListed` politely, with the count the list now holds. A
thumbnail's `alt` is empty in the zone and in the wizard's preview grid,
since the name stands beside it, and the badge is hidden, since every
button of the row says the number. `import.multiImageHint` names the menu's
*Move up* and *Move down* beside dragging. Once files are listed the
file-types hint is no longer drawn, so a hidden copy of it describes *Add
more files*.

### The camera dialog's tiles move by the same menu

A tile of two or more photos has one 40px menu button,
`receiptImages.moveImageMenu` (*Move image 2*), holding *Move up* and *Move
down*, each disabled at its end. A lone photo has none. Focus follows the
moved photo's menu button only when the render dropped it
(`focusWhenRendered`, `onlyIfDropped`), and the repeats of a held key are
dropped, both as 0261 chose for the upload area. `moveImageUp` and
`moveImageDown` leave the catalogs. The tile's badge is hidden, and
`import.photoSequenceHint` names the menu.

### A record of several images keeps their count

`namedByImages(files)` (`import-history.model.ts`) names a result by its
first image and adds `imageCount` when there are two or more. The camera
capture, `importFromMultipleImages` and `joinImportResults` use it, the
wizard hands the count to `confirmImport`, the capture's or its own upload's
when that is two or more images and nothing else, and `createPendingImport`
stores it. A failed scan's record (`ReceiptAttemptService`) is named the
same way. `firestore.rules` holds `imageCount` to a whole number of two or more.
Import History's `recordName(item)` words count and name from
`import.imagesRecordName`: *3 images (first.jpg and others)*, 画像3枚
（first.jpg ほか）, 3 張圖片（first.jpg 等）, on the `h2` and in the names of
*View transaction* and *Delete*.

A record stored before the count reads the name it was stored under. No
count can be read back out of an English sentence with certainty, and a
record is not rewritten to rename it.

### A line between code fences is code

`markdownToHtml` reads a fence of three or more backticks or tildes, with
any language after it. The lines up to the fence that closes it are kept as
written in one `<pre class="markdown-code"><code>`, escaped, so a `## `
there is no heading in the card's outline and a tag there builds no
element. A fence nothing closes runs to the end. A fence written on a
list item's own line opens one too, after any marker CommonMark has (`-`,
`*`, `+`, or a number and a `.` or `)`) and whatever white space follows
it. A run of backticks with
another backtick later on its line opens none, as CommonMark has it: a line
that starts with inline code in triple backticks is prose, and the lines
after it are not code. Both cards wrap the block inside their own width.

### A row's sign is joined, and a group of lines is fitted together

`signedAmountText` writes U+2060 between the sign and the figure, as
`signedFigure` does.

`appFitText` takes a group's name. Targets registered under one parent that
name the same group are measured whenever one of them is, and each is given
the ratio of the line that overflows most, so they shrink, and at the floor
wrap, together. The import summary's and Import History's currency lines
name `lines`. A bare `appFitText` is fitted alone, as before. When a line
of a group is destroyed, the lines that stay are measured again, so a group
whose longest line went grows back.

### Where it is held

- **Names.** `person-name.utils.spec.ts`, `member-chip.component.spec.ts`,
  `household-members.component.spec.ts` and
  `household-setup.component.spec.ts` read each name through the real
  catalogs in en, ja and tc.
- **The card.** `transaction-preview-table.component.spec.ts`: the split
  field's and the notes box's names, the amount button's name with and
  without a flag, the flag opened by the keyboard, and 0187's count, now
  eight tooltips on hidden marks and four reached.
  `category-suggestion.component.spec.ts`, *the dot's sentence, for a
  reader who comes by keyboard*.
- **The upload area and the camera.** `file-dropzone.component.spec.ts` and
  `import-wizard.component.spec.ts` for the list, the announcement, the
  empty `alt`s and the hint; `camera-capture.component.spec.ts`, *focus
  after a photo moves or goes*, and the touch-span cases with two buttons a
  tile.
- **The record.** `import-history.model.ts` through
  `join-import-results.spec.ts`, `ai-import.service.spec.ts`,
  `import-history.service.spec.ts`, the wizard's and the camera's specs;
  `import-history.component.spec.ts` for the heading in three languages and
  for a record stored before; `firestore-rules.smoke.spec.ts` for the rule.
- **The helpers.** `markdown.utils.spec.ts`, `transaction.model.spec.ts`,
  and `fit-text.directive.spec.ts`, *lines that name one group under one
  parent*, with a case each in the wizard's and Import History's specs
  that runs only the shorter line's pass.
- **On the emulators.** `import-wizard.smoke.spec.ts`, *takes the reason
  off a doubted amount the reviewer retypes…*: the flag read from the
  button's name, the retype, the two new field names, and a record of two
  photos stored through the rules by a name and a count. The other cases
  read the flag and the dot where they now stand.
- **The dropzone's widths.** Its phone cases lay the list out at 335px, and
  the control boxes are still held at 303px as a floor.
- **The date picker's Escape case**, which failed about one run in six.
  `MatDatepicker.close()` returns at once while its content is animating,
  so an Escape pressed inside the 150 ms arrival is prevented by the
  picker's key filter and closes nothing. The case pressed as soon as the
  picker held the focus. It waits for the arrival to end.

## What was rejected

- **A tab stop on the dot,** #704's first option. It adds a stop a row to a
  card that just lost one, for a sentence the button can say.
- **Putting the dot inside the category button.** The button would grow by
  the dot and its gap on a row measured to the pixel, for no gain over the
  wrapper.
- **Leading the category button's name with the dot's sentence,** as the
  flags lead theirs. A flag is an exception on a row; the dot is on every
  row.
- **Telling nameless members apart by their role or their join date.** Two
  members can share both, and neither is on the row.
- **Storing a member's number.** It would outlive the list it counts.
- **Rewriting stored records' names,** or reading a count out of *3 images
  (first.jpg, ...)* by pattern. A file can be named *3 images*, and a
  migration for a heading's language is more than the heading is worth.
- **Storing the heading's sentence in the record's language.** The reader's
  language can change after the import.
- **Keeping the amount's flag focusable beside its button.** 0288 rejected
  a focusable flag for the type toggle; the same reason holds on a button.
- **One size for every figure on a card.** The group is a side's lines
  under one parent. Income and expense stand in separate boxes and are
  judged apart.
- **Rendering fenced code through the sanitiser.** Escaping the block is
  enough, and it leaves the trust decision where it was.

## Departures

- **0199 listed the inviter under *What was rejected*.** Its words are that
  the wave *did not take it up*, and its own Known gaps name the inviter as
  what would close the gap. This record reads that as deferred and takes it
  up.
- **Add more files is described by the file types,** which #621 did not
  list as a line; it is the second half of the hint's bullet in 0200.
- **`appFitText` gained an input.** The lists named the gap, not the shape.
- **The rules gained a line** for `imageCount`. The collection's field set
  is open, so clients on the rules before it can already write the field.
- **Two lines' identities were inferred.** #621's E20 and E24 are read here
  as the dropzone's 303px cases and the emulator retype case; no table
  that numbers them was found.

## Known gaps

- **The members list alone numbers nameless members.** The overview's
  chips, the plans' contribution rows and a shared row's chip still read *A
  member* for each.
  *Narrowed by
  [0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md):
  the overview's member lines and the plans' contribution rows carry the
  members list's number too. A shared row's chip still reads
  `household.unnamedMember` alone.*
- **The number moves when the list's order does.** A nameless member who
  leaves renumbers those after them.
- **A removed member's kept number can meet another's new one.** A removal
  keeps the number its row had when it was pressed, and the members who
  stay are numbered again without it. While the purge runs or stands
  failed, the removed member's *Try again* can so carry the number a
  remaining nameless member now reads, and where two removals stand failed
  two *Try again* buttons can read the same name.
- **An invite whose inviter gave no name** reads as before, and two such
  from households of one name still read alike.
- **The flag beside an open amount field is still a tab stop** of its own,
  16 by 16.
- **A pick that refuses some files still shows its alert in the render that
  moves focus to *Add more files*.**
- **A count announced after the list changes is one sentence, and it
  carries the list's total.** Two picks in a row therefore say different
  words. The words repeat only when a pick follows a remove that brings the
  total back to the last count said, or where the area takes one file and
  each pick replaces it; a screen reader may not repeat them then. The
  count is passed to the announcer as a state (`'replace'`), so a count
  still waiting gives way to the next.
- **Records stored before the count read in English** under ja and tc, and
  so does a review handed over by a build before this one and confirmed
  after it.
- **A batch that mixes photos with another kind of file is named by its
  first file alone,** with no count on its own record. The record of its
  photos' failed scan is made from the photos alone and does count them
  (`ReceiptAttemptService`). An upload of two or more images and nothing
  else keeps its count as the camera's does, and so does a failed scan of
  several photos.
- **Inline code is not read.** A `#` between single backticks was never a
  heading, since it does not start its line; `**` between them is still
  bold.
- **A group's lines are assumed to share a stylesheet size.** Lines of
  different sizes would scale from their own by one ratio.
- **An Escape inside the date picker's arrival closes nothing** for a
  reader either. It is Material's, and a second press closes it.
- **The wizard's seal still shows its sentence to no keyboard reader**
  (#704's other half).
- **Not read in a browser, and not heard on a screen reader.** The dot's
  description after the button's name, the list's count, the camera's menu
  on a phone, and the group's one size in Traditional Chinese at 1024px are
  held by specs alone. *2026-12-29:* journey 249 read the first two that
  day, at 1440 by 900 in a hidden pane, with the camera door's *Move*
  buttons in a desktop browser and the group's one size at 375 and at 320
  in English. Still unread: the camera's menu on a phone, the group in
  Traditional Chinese at 1024px, and every one of them on a screen
  reader.
