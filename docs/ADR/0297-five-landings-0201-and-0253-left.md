# 297. Five landings 0201 and 0253 left

**Status:** Accepted · **Date:** 2026-12-27 · **Issues:** #675, #621

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../page-states.md](../page-states.md),
[../period-totals.md](../period-totals.md),
[../dashboard.md](../dashboard.md),
[../receipt-import.md](../receipt-import.md) and
[../e2e.md](../e2e.md).

Five places still dropped keyboard focus, or took it from where the reader
had put it. *Retry* on Monthly Comparison's figures for last year could land
on the tab's label though the table beside it scrolled. A recap link pulled
focus back from wherever the reader had gone while the recap loaded. The
camera dialog's remove moved focus after a tap that had held none.
*Calculate totals* dropped focus to the page, and when the calculation
failed it said nothing. A *Retry* above or below the transaction rows
dropped focus too. Each now does what the app's other hand-offs do: it reads
where focus stands before the change, and moves it only if the change
dropped it or left it where the action began. The totals' landing has a role
and a name, and the transaction list's own *Retry* is described by the error
beside it.

Closes four gaps of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
the three hand-offs it read and left, which it lists as one (*Calculate
totals* that only announced, the recap's landing with no `onlyIfDropped`,
and the totals' landing with no role or name); the camera dialog's remove;
an edge row's *Retry* that dropped focus to the page; and the list's own
*Retry*, not described by the error beside it.

Closes a gap of
[0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md):
the camera dialog's remove that handed focus on after any press, and the
JSDoc that said the upload area's did the same. It is the gap 0201 restates.

Closes a gap of
[0253](0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md):
focus after the comparison's *Retry* that could land on the tab's label
when the returning column is what makes the table scroll. The order of
landings 0253 chose stands.

Applies 0201's one focus helper, `focusWhenRendered`, to all five. Its
table of hand-offs gives the recap no options; the recap now passes
`onlyIfDropped` and `from`.

Extends
[0244](0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)'s
`appScrollRegion`, which can now be asked to measure at once. What makes a
region, and what wakes the directive by itself, are as they were.

Keeps the rule of
[0219](0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)
that a `?recap=` link makes no claim on its arrival: the page's heading
takes focus first, and the recap takes it from the heading once it shows.

## Context

`focusWhenRendered`, in `src/app/shared/utils/focus-when-rendered.ts`,
focuses the first of its selectors found once the next render has settled.
With `onlyIfDropped` it moves focus only when it was left on the document,
or inside the element passed as `from`. Four of the five places already
called it, and the edge rows' *Retry* did not.

- **The comparison.** `ReportsComponent.focusAfterPriorYearRetry` looks for
  *Retry* again, then for the table's container where it is a tab stop
  (`tabindex="0"`), then for the Monthly tab's label. The container is a
  tab stop only while the table overflows it, which `ScrollRegionDirective`
  measures. The answer brings back the column *Spending vs last year*
  (`reports.yoyChange`). Where that column was what made the table scroll,
  the hand-off ran in the render the column returned in, and the directive
  measured only on a size report, which comes later. The container was not
  yet a tab stop, and focus passed it by.
- **The recap.** `DashboardComponent.focusRecap` waited for the recap's
  load and then moved focus wherever it was. A reader who had gone on to
  another control was pulled back to the recap.
- **The camera dialog.** `CameraCaptureComponent.removeImage` handed focus
  to the next photo's remove after every press. A tap on WebKit, or a click
  in Safari, presses a button without focusing it, so a reader who had held
  no focus was given some.
- **The totals.** The slot in the page header and the phone's line are both
  `tabindex="-1"`, and neither had a role or a name of its own.
  *Calculate totals* leaves as its sweep starts and took focus with it.
  `PeriodTotalsService.calculate()` answered true only for a sweep that
  ended ready, so one that failed was not announced. *Retry* did land on
  the totals, once its recount had settled; until then focus was on the
  page, and after a second failure it was on the unnamed totals and not on
  the *Retry* drawn in them.
- **The transaction list.** An edge row is the line above or below the rows
  that says a page of them could not be loaded. Its *Retry* gives way to a
  spinner as the page starts to load, and focus fell to the page. In place
  of the rows stands the first load's *Retry*, named *Retry loading
  transactions* (`transactions.retryList`), whose error is a sentence
  beside it that nothing tied to the button.

## Decision

### The comparison's table is measured in the render its column returns in

`ScrollRegionDirective` gains a public `remeasure()`, which measures at
once by the rule of every other measurement.
`MonthlyComparisonComponent.remeasureTable()` calls it on the *Monthly
Details* table and does nothing while no table is drawn.
`focusAfterPriorYearRetry` registers that call in an `afterNextRender` of
its own, ahead of the hand-off. Hooks of one phase run in the order they
were registered, so the container is a region, or is not, before anything
looks for one. A page already left registers neither.

The landings and their order are 0253's: *Retry* if the read failed again,
else the table where it scrolls, else the tab's label. A reader who lands on
the table lands on a region named *Monthly Details*, which the arrow keys
scroll.

The directive still measures by itself on size reports and on a change of
its host's children. It is not made to watch the table's columns: a
mutation is reported after the render's hooks have run, so watching deeper
would still be too late for this hand-off.

### The recap takes focus only from where the link found it

`followLink` reads where focus stands as the link is followed, before the
load, through `heldOnPage()`: the focused element if it is inside the
dashboard, else nothing. `focusRecap(week, held)` then lands with
`onlyIfDropped`, `from:` that element, or `from:` the page's heading where
focus stood nowhere on the page. So the recap takes focus:

- from the document, where nothing holds it;
- from the page's heading, which an arrival focuses while the recap loads;
- from the control focus stood on, when a link is followed on a dashboard
  already open and the reader has not moved since.

Anywhere else the reader has put it during the load, it stays. The reading
is taken before the load because only then can focus the reader has moved be
told from focus left alone.

### The camera dialog's remove hands on focus its photos held

`removeImage` reads, before the list changes, whether focus stands in the
photos (`.image-grid`). If it does not, nothing moves. If it does, focus
goes with `onlyIfDropped` to the landings it had: the remove of the photo
that takes the place, else of the photo before it, else *Take Photo*. The
upload area's `removeFile` works the same way (0200).

What is read is the photos and not the dialog. 0200 noted that a
`mat-dialog-container` can hold focus itself, so a tap may leave focus
there; it is outside the photos, and it is not dropped. The dropped-focus
guard also covers a photo's arrow that held focus through a press on
another photo's remove: the arrow is still drawn, and focus stays on it.
The method's JSDoc now says what it does.

### The totals are a group named *Period totals*

The slot and the phone's line are each `role="group"`, named by
`transactions.totalsLabel`:

| Language | Name |
|---|---|
| en | *Period totals* |
| ja | 「期間の合計」 |
| tc | 「期間總計」 |

The name holds whatever the group shows: the figures, the placeholder,
*Totals unavailable* or *Calculate totals*. The phone's line was a `<p>`
that held buttons, and is now a `<div>` with the same class.

### Focus stands on the totals through a calculation, and goes to *Retry* when it fails

*Calculate totals* and *Retry* share one path, `followTotals`:

1. It reads whether focus stands in the totals, before the sweep opens and
   the pressed button leaves.
2. If it did, focus goes to the group and stands there while the sweep is
   out.
3. Once the sweep settles, the line is announced, a failed one included.
4. If it settled unavailable, focus goes from the group to the *Retry* now
   drawn. Otherwise it stays on the group. Focus the reader has moved
   elsewhere stays there.

A sweep that something newer superseded, or a page left before the sweep
settles, says and moves nothing more. If the width changed while the sweep
was out and the other placement is now drawn, focus dropped by that change
goes to it.

For step 3, `PeriodTotalsService.calculate()` now resolves true once its
sweep has settled, ready or unavailable, and was not superseded.
`retry()` already answered so.

**A press that held no focus in the totals moves none.** For *Calculate
totals* that is as it was. For *Retry* it is a change: in a browser that
does not focus a clicked button, a click on the totals' *Retry* used to land
focus on the totals and no longer does. The settled line is announced
either way.

### An edge row's *Retry* leaves focus on the row beside it

When *Retry* above or below the rows held focus, `onRetry` hands it to the
row beside that edge: the first row for the edge above, the last for the
edge below. On that row it lands on the menu button or, on the phone view
while rows are being chosen and there is no menu button, on the checkbox.
The row is the nearest thing that stays drawn while the page is out. What
follows depends on the page:

- **It fails again.** Focus goes back to that *Retry*, from the row or from
  the document.
- **It lands.** Focus stays on the row, and the follow ends. A page the
  list starts by itself after it, and that fails, moves nothing.
- **The press opens no fetch.** Focus stays on the row and nothing is
  followed.
- **No row is listed.** The landings are those of the list's own *Retry*:
  the first row to be listed, else the empty state's button, else *Retry*
  again.

The press is followed in the `edgeRetried` signal, an `EdgeRetry` that keeps
the edge, the row and the window's rows as they were at the press. Every
page that lands publishes a new array, even one that adds no row, so a new
array is the sign that the retried page is in.

A delete comes first. While one is being followed (0201) an edge row's
*Retry* is not, and a delete confirmed while the page is out ends the
follow, so the later action decides where focus goes.

### The list's own *Retry* is described by its error

The sentence in place of the rows, *Couldn't load transactions*, carries an
id that is unique to its list, and the *Retry* or *Reload page* beside it
points there with `aria-describedby`. *Retry* keeps its name. An edge row's
button holds the sentence in its own words and needs no description.

### Where it is held

- **The comparison.** `src/app/failed-reads.spec.ts`: *hands focus to
  Monthly Details' table, a region named by its title, where the column its
  Retry brings back is what makes the table scroll*. With the measuring hook
  taken out, this case alone failed, with focus on the tab's label. The
  other landings are held beside it: *opens that read alone on its Retry,
  brings the column back and hands focus to the Monthly tab's label in a
  page the table fits*, and *hands focus back to its Retry when the retried
  read fails again*. `scroll-region.directive.spec.ts`: *measures at once
  when asked to: a host come to overflow is given the three at once, and one
  come to fit has them taken, with no report waited for*.
- **The recap.** `dashboard.component.spec.ts`, under *from where focus
  stood when the link was followed*: *lands on the recap from the page
  heading, which an arrival focuses while the recap loads*; *lands on the
  recap from the page itself*; *lands on the recap from the control focus
  stood on when a link was followed on an open dashboard*; *leaves focus the
  reader moved from the heading after the link was followed*; *leaves focus
  the reader moved off the control it stood on as the link was followed*.
  Only the last two failed before the change.
- **The camera dialog.** `camera-capture.component.spec.ts`, under *after a
  press that held no focus in the photos, as a tap on WebKit*: *leaves focus
  on the page itself when ${title} is removed*, for three photos, and
  *leaves focus standing on the dialog's container*. Beside them, *leaves
  focus on another photo's arrow, which held it through the press and was
  not dropped*. The three landings of a remove that held focus were held
  already.
- **The totals.** `period-totals.service.spec.ts`: *resolves calculate()
  true when its sweep fails, settling unavailable* and *resolves calculate()
  false when a reset supersedes its sweep, whatever the newer one settles
  to*. `transactions.component.spec.ts`, under *focus through a calculation
  of the totals (${placement})*, for the desktop's slot and the phone's
  line: *is a group named by the catalog whatever it shows, in ${locale}*,
  and for each of the two buttons *keeps focus on the group while the sweep
  is out and after it lands*, *announces a sweep that fails and moves focus
  from the group to Retry*, *leaves focus moved elsewhere while the sweep
  was out, landed or failed*, *moves no focus at any point for a press that
  held none in the totals*, *stays on the group and says nothing when
  something newer superseded the sweep*, *lands in the other placement when
  the width changed while the sweep was out* and *moves and announces
  nothing once the page is left mid-sweep*.
- **The edge rows.** `transaction-list.component.spec.ts`, under *an edge
  row's Retry*: *keeps focus on the ${place} row's menu button while the
  ${edge} page is out, on the ${view} view*; *gives focus back to Retry each
  time the ${edge} page fails again*; *leaves focus on the row once the
  ${edge} page lands, and through a later failure there*; *lands on the
  ${place} row's checkbox while rows are being chosen on a phone, and
  returns from it*; *leaves focus on the row after a press that opens no
  fetch, and through a later failure there*; *moves no focus for a press
  that did not hold it, then or when the page fails again*; three cases that
  open *with no row listed*; and two for a delete, *leaves focus to a delete
  already being followed, whose row's neighbour it reaches* and *leaves
  focus where a delete confirmed while the page was out put it, when the
  page fails again*.
- **The list's description.** The same file: *describes the list's ${shown}
  by the sentence that says the load failed*, for *Retry* and *Reload page*,
  and *gives the sentence of each list on the page an id of its own*.
- **The catalogs.** `npm run i18n:check` reads that
  `transactions.totalsLabel` resolves in the three languages.

Nothing on the emulators holds this, and no case there was changed for it.
`failed-reads.smoke.spec.ts` still presses the comparison's *Retry* and reads
the figures it brings back (*says the comparison with last year could not be
loaded when its first read fails, beside the months it has, and compares after
a Retry*), but not where focus lands. No emulator case follows a recap link,
removes a photo in the camera dialog, presses *Calculate totals* or retries an
edge row. The unit cases above hold the five.

## What was rejected

- **Holding the comparison's hand-off back until the directive reports.**
  Focus would stand on the page for longer, and how long would rest on when
  an observer runs. Measuring in the same render needs no wait.
- **Measuring from the reports page, or making the container a tab stop
  whatever its size.** The first is a second copy of the directive's rule.
  The second is a stop that scrolls nothing, which 0244 refuses.
- **Taking focus for the recap from the heading alone.** A link followed on
  a dashboard already open finds focus on whatever control the reader last
  used, and the recap would then never take it.
- **Reading the whole camera dialog for held focus.** The dialog's container
  can hold focus after a tap, and that is no sign the reader was on a photo.
- **Leaving focus on the page while a sweep or an edge page is out**, and
  handing it on only at the end. The reader's next Tab would start from the
  top of the document for as long as the read takes.
- **Handing a failed edge page's focus back by the edge's name alone**,
  with no memory of the press. A page the list starts by itself can fail at
  the same edge, and focus would jump from a row to a *Retry* the reader had
  not pressed.
- **Describing the edge rows' buttons too.** Each says *Couldn't load
  transactions* in its own text, and would be read twice.

## Consequences

- A reader on the keyboard who presses any of these controls has a place to
  go on from. For the totals and the edge rows with a row listed, that holds
  while the read is out as well as after it.
- Focus that a reader has moved during a load stays where they put it, on
  the recap's link too.
- A failed *Calculate totals* is announced, *Totals unavailable*, where it
  said nothing.
- **A totals *Retry* pressed without holding focus no longer lands on the
  totals.** The reader is left where they were, and still hears the settled
  line.
- Screen reader users meet the totals as a group with a name, in both
  placements.
- `calculate()` answering true no longer means the totals are ready. A
  caller reads `status` for that, as it does after `retry()`. The page is
  its one caller.
- A component that hands focus to a scroll region in the render that makes
  it one has to ask for the measurement first. Nothing enforces it.
- `landingsOf` is the one list of where focus can stand on a transaction
  row. The list's own *Retry*, an edge row's and a row that comes back from
  a delete all read it.

## What the browser runs found

Journeys 233 and 234, read on 2026-12-27 on the emulators as the seeded
account, in English. The app's window was off screen for the run, so
nothing was read in view: what is read is `document.activeElement`, each
landing's role, name and `tabindex`, boxes, and the live region.

**The comparison's *Retry*** (journey 233). The read of the year before was
refused on arrival by a stand-in on
`FirestoreService.subscribeToCollection`, then held and let through:
diagnostic-grade. The *Retry* was a real Enter. At 680 by 768 the table
without the returning column measured 544px in a container of 544px: five
columns, no `tabindex`, no role. Let through, *Spending vs last year* came
back, the table measured 566px, past its container by 22px, the container
was a region named *Monthly Details* with `tabindex="0"`, and focus was on
it with the app's outline. A window that reports no frames fires no size
observer, so the region's attributes came from the measurement made ahead
of the hand-off alone. At 1024 and at 920, where the table fits with the
column, focus was on the *Monthly* tab's label, as before. While the read
was out focus was on the page, the limit
[0294](0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)
names for a *Retry* outside the dashboard.

**A `?recap=` link** (journey 233). `WeeklyRecapService.load` was held by a
stand-in, and the link followed on the open dashboard by the page's own
router: both diagnostic-grade.

| Focus when the link was followed | While the recap loaded | After |
|---|---|---|
| a full load of the link | | the recap, a region named *Weekly recap* |
| *View All* on Recent Transactions | a real Tab, to *More actions for Recent Transactions* | still there |
| *View All*, left alone | | the recap |
| nowhere, the body | | the recap |
| the page's `h1`, the link naming another week | | the `h1` still |

**The camera's remove** (journey 233). The pane has no camera and no file
chooser, so three photos were placed in the dialog's own list:
diagnostic-grade. By real Enter, the second remove of three handed focus to
the remove of the photo that took its place, the next to the remove of the
photo before, and the last to *Take Photo*. A click dispatched from the
page, which stands for a browser that does not focus a tapped button, took
the photo and left focus where it was, on the dialog's *Close* and then on
the dialog's own container.

**The totals** (journey 234). The cap was reached by a stand-in answering
the count, and the sweep's pages were held or failed by one on `getPage`:
both diagnostic-grade.

| Step | What was read |
|---|---|
| over the cap, at 1024 | the slot is a group named *Period totals*, `tabindex="-1"`, holding *Calculate totals* |
| a real Enter on *Calculate totals*, the sweep held | focus on the group, outline solid 2px |
| the sweep let through | the figures, said politely; focus on the group still |
| every try of the sweep failed | *Totals unavailable*, said politely; focus on *Retry*, named *Retry loading totals* |
| a real Enter on *Retry*, held, then failed | the group, then *Retry* again |
| at 375 | the phone's line is the same group |

**An edge row** (journey 234), over a list of 150 rows with 75 of them
listed, the page after row 75 refused by the stand-in. A real Enter on the row's *Retry* with the page
held put focus on the last row's menu button, *More actions for CVS
pharmacy*; a page that failed again put it back on *Retry*; a page that
landed, 100 rows, left it on that row. The list's own *Retry* was named
*Retry loading transactions* and described by *Couldn't load transactions*.

Not read: the phone view's checkbox landing, an edge above the rows and a
list with no row, which `transaction-list.component.spec.ts` holds; a real
tap in WebKit; a drag in the camera dialog; Japanese and Traditional
Chinese.

## Things that only became apparent while building

- **A joined selector answers in document order, not in the order it is
  written.** To give focus back to *Retry*, the list first looked for the
  row's landing with one selector that named the menu button and the
  checkbox. On a desktop, a row being chosen holds its checkbox ahead of its
  menu button. The selector found the checkbox while focus stood on the menu
  button, and focus stayed on the row. The landings are now tried one by
  one, in the order the press used. *gives focus back to Retry when the
  ${edge} page fails again on a desktop, where a row being chosen holds a
  checkbox ahead of its menu button* holds it.
- **The end of a fetch is not the end of the retried page.** The list can
  start the next page before it is drawn again, so the fetch still reads as
  out though the retried page is in. A failure of that next page pulled
  focus off the row. The window's array tells the two apart: *leaves focus
  on the row when the retried page landed and the page after it, begun
  before the list was drawn again, fails*.
- **The comparison's case could not fix a width.** At a set page width,
  whether the table fits without the column and scrolls with it rests on the
  typeface. The case now measures the table while the read stands failed and
  leaves it 4px of room, and it held with Arial and with Verdana forced. To
  do that it takes the table's 500px `min-width` off, since that would
  absorb part of the returning column.
- **A returning column wakes only the size observer.** The directive also
  watches for nodes, but only the host's own children, and the column is
  deeper than that.
- **A same-page recap link meets no heading.** `PageArrivalService` focuses
  a heading only when the titled route changes. A link followed on an open
  dashboard leaves focus on whatever held it, which is why that element is
  read.
- **A destroyed page can still hold focus under test.** The test bed keeps
  the page's host attached, so a case that expected focus on the document
  after the page was left failed. It now reads that focus did not move and
  that `focus()` was never called.

## Known gaps

- **Focus outside the dashboard when a recap link is followed is not
  taken.** Focus on the shell's navigation, on a dashboard already open,
  counts as standing nowhere on the page. The recap then takes focus only
  from the heading or the document, so a reader who has not moved from the
  navigation stays there. No case holds it.
- **The page's heading is read two ways.** Where focus stood on a control
  as the link was followed and the reader then moves it to the heading
  during the load, it stays on the heading. Where focus stood nowhere, the
  heading counts as the arrival's, and a reader who went there by
  themselves is taken to the recap. No case holds either.
- **The comparison's case is not at a width the app gives.** It takes the
  table's 500px minimum off. In the app the table starts to scroll with the
  column where its container is wider than 500px and narrower than the table
  with the column. On a phone the column is never drawn, and the case is
  skipped in a window that narrow.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  a second case keeps the 500px minimum, in a container the column alone
  takes the table past.*
- **After the comparison's *Retry*, focus stands on the page while the read
  is out**, as it does after the *Retry* of pages other than the dashboard.
  An edge row's *Retry* with no row listed does the same.
- **No case changes the width during a sweep that then fails.** The case
  that changes it lands the sweep.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  a case fails the sweep after the width changed, for both asks and both
  placements.*
- **An edge page retried on a client that has shut down is read from the
  code.** Focus should go back to the *Reload page*, or on a device the
  sentence, drawn in *Retry*'s place. No case under *an edge row's Retry*
  stages it.
- **The list's cases run over a stand-in for the window's service.** That
  the real `retry()` clears the error and marks the edge as loading within
  the press, which the follow rests on, is read from
  `TransactionWindowService` and not from a case.
  *Closed by
  [0308](0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md):
  two cases read it on the real service, within the press.*
- **The camera's cases stand a plain element round the component** for the
  dialog's container, not Material's own.
- **Where VoiceOver's place goes after a double-tap on a photo's remove is
  unread**, as 0200 says of the upload area's. A press that held no focus
  now gets no landing in the camera dialog either.
- **None of this was heard.** No screen reader was run, so how the group's
  name, the settled line and *Retry* follow one another is not known. No
  device was used.
