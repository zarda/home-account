# Overflow: what the app does when content does not fit

The rule is that **nothing truncates**. Text reflows onto more lines; a value
that has to stay on one line scales down to a 12px floor and only then wraps; a
strip of discrete chips scrolls. No ellipsis, nothing clipped away, no control
pushed out of reach.

Why it is that rule rather than an ellipsis, and what was rejected on the way,
is in [ADR 0010](ADR/0010-nothing-truncates.md). Why a strip may scroll instead
of reflowing is in [ADR 0012](ADR/0012-a-strip-scrolls-rather-than-growing-the-row.md),
and why a Material tab strip is one of those strips — along with what a walk of
every route at the account's own font scale found — is in
[ADR 0140](ADR/0140-the-tab-strips-scroll-natively-and-a-layout-holds-at-the-scale-and-the-width-that-broke-it.md).
How the shell lays a page, a dialog and a toggle row out in the first place
is [layout.md](layout.md). This document is the part you need when adding a
screen.

## The seven invariants

Each is written so it can be checked, because a rule nobody can check is a rule
that quietly stops being true.

---

### G1 — Every flex or grid item holding user data declares its minimum

`min-width: auto` is the default, and it floors an item at its own min-content
size — a promise the container may not be able to keep. The item then refuses
to shrink and pushes its neighbour out of the box instead, which in this app is
usually a button.

Say which one it is: an item that may shrink to nothing and reflow declares
`min-width: 0`, and one that keeps its content refuses to shrink and takes a
cap instead.

```scss
.details { flex: 1; min-width: 0; }
.amount  { flex-shrink: 0; max-width: 50%; }
```

**Check:** every `flex: 1` / `flex: 1 1 …` block contains a `min-width` or a
`max-width`.

**Corollary.** In any row with an unshrinkable trailing control, the sum of
everything that will not yield — fixed widths, gaps, caps — must be under the
narrowest container the row ships in. Write the arithmetic down, here or in
the component class's JSDoc.

The Data page's rows broke it at 320px: the icon, the label, the count and
the chevron side by side left a row's description a column of about 60px, a
word or two a line (*Every / income / and / expense / you have /
recorded*). Below a 480px list (`container: kind-list / inline-size`) the row
is a grid: the label and the description take its middle whole, the count
comes under them, and the icon and the chevron stand beside all three, with
`.kind-content` at `display: contents` so that the row still reads in the
DOM's order. The threshold is in px, since one in `rem` would grow with the
very font size it answers. At a 320px page the description is 128px wide,
on three lines
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).

The transaction row's arithmetic, at the 375px viewport it is tightest on:
343px of card less 16px of row padding leaves 327; the 32px tile and its 8px
gap claim 40 and never yield, so 287 belongs to the text stack; on its first
line a projected menu reserves a 44px corner, leaving 243 shared by the
description (`flex: 1 1 0` against a 112px floor) and the amount
(`appFitText`). Its height is the text stack's too: 8 + head (~24) + 2 + strip
(~20) + 2 + meta (~17) + 8 ≈ 81px on an ordinary row, which
`overflow-guard.spec.ts` bounds at 88; the 40×40 menu is pinned outside the
flow and adds none.

The desktop transaction table does the same sum across its columns. Each date
stays on one line (`white-space: nowrap` on `.date-text`), so the automatic
table layout widens the 90px date column to the whole date: a CJK date such as
10月11日 can break between any two characters, so it kept a small min-content
and ran onto a second line once the font scale grew it past the 66px the box
leaves. At Extra large (1.3), in the app's face, that date is about 78px, a
102px column, and an English weekday already takes the column to about 115px
(Wednesday is about 91px of text); the columns that do not yield then come to
about 443px (499 with the select column), and the description keeps the rest
of the 704px floor. The served app measured the two columns at 102px and
114px
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).

**Scale.** That arithmetic is in px, so the floor it produces has to be in px
too. A floor in `rem` grows with the account's own font scale — the very
thing it exists to resist — so at Extra-large (1.3) a `7rem` description floor
consumed a 243px budget that had not moved, and the four-digit amount beside
it wrapped. Mixing the two units is the defect; either budget and floor are
both scale-relative, or neither is. A size that holds text beside chrome
drawn in px is the one place both units meet in one value, each term in the
unit of what it measures: the household plan dialog's currency field is
`calc(60px + 5rem)` wide, Material's 60px arrow reserve and the room its
floated label needs, and each field of the budget dialog's period row has a
basis of `calc(9.5rem + 56px)`, the start date's label, and its 16px inset
and 40px calendar button.

**In a wrapping row, write `flex: 1 1 0`, not `flex: 1 1 auto`.** Declaring the
minimum is not enough on its own, and this is the part that is easy to get
wrong because the rule above looks satisfied.

Flex collects items into lines using each item's *hypothetical main size* —
its basis clamped by min and max — and it does that **before** any growing or
shrinking is considered. `flex-basis: auto` resolves to the item's content
size, so a column holding a long description is measured at the full width of
that description, the line breaks early, and the item to its *left* is pushed
onto a line of its own. Shrinking later cannot undo a line break already made.

The first rule below is measured at its max-content and breaks the line; the
second is measured at 112px, and then grows into the rest.

```scss
.details { flex: 1 1 auto; min-width: 112px; }
.details { flex: 1 1 0;    min-width: 112px; }
```

The floor is what the zero basis is clamped up to, so it is still the only
number line-collection sees. `transaction-row.component.scss` shipped the first
of these and put its category tile alone on a line whenever a description ran
long.

A definite basis is not `auto` either, and it can be the number that decides
where the line breaks. The budget dialog's period and start date share a row
while each half holds its `1 1 calc(9.5rem + 56px)`: two of them and the 1rem
gap are 432px at the default text size, the 480px dialog's row exactly, so
they wrap in any narrower dialog and from Large (1.15) up, wherever it opens.
It replaced a viewport rule that stacked them below 600px, which a text size
never moved: in a 1024px window at Extra large the start date's label ran
31.6px under its calendar button in en (the second browser run). With
`min-width: 0`, a field alone on its line still shrinks to the row, as
household setup's `.name-field` (`1 1 16rem`) does.

**A `max-width` cap and a zero basis do different jobs, and a growing item may
need both.** The zero basis decides where the line breaks; `max-width` binds
only during the *grow* phase, after the lines are already collected. An item
with `flex-grow: 1` and a zero basis will otherwise expand into all the free
space a wide row has — the period selector's toggle group reached 836px on a
900px row — so where an item should take up slack on a narrow row but never
exceed its own content on a wide one, cap it with `max-width: max-content`.

**A `mat-button-toggle-group`'s own segments need the same declaration, and
a label that cannot shrink further needs somewhere else to go.** Material
renders each `mat-button-toggle` at its own min-content width by default, so
a group with a fixed number of labelled options does not share its row
evenly — the widest label's segment crowds out the others, or the whole
group overflows its container. `mat-button-toggle { flex: 1; min-width: 0 }`
fixes the distribution the ordinary way, on the two Settings groups whose
options should stand equal: the theme toggle (`profile-settings.component.scss`)
and the accessibility settings' font-size toggle
(`accessibility-settings.component.scss`).

Equal distribution alone still fails once the account's own font scale
makes a label wider than an even share can hold — three segments cannot
each shrink a checkmark and a whole word past a point where the word stops
being legible. Both groups answer this with a container query of their own
(`container: … / inline-size` on the row, not the viewport, because a
component does not know how wide its own container will be at the point it
renders): below 420px, the option's label wraps onto a second line instead
of overflowing. In the accessibility settings the container is
`.font-scale-row`, since that row's own width decides whether three
labelled options fit, as `.theme-section` holds the theme toggle's; the
section's other rows hold switches and take no container context. Hiding
the checkmark's wrapper does not release the inline space Material reserves
for it on the checked segment, so both
groups also zero that segment's `padding-inline-start`
(`accessibility-settings.component.scss`, `profile-settings.component.scss`);
without it the selected option carries an empty strip its siblings do not.
`overflow-wrap: anywhere` is part of the same rule for the one label with no
space to wrap on at all.

Every other group that can stand in a row under 420px takes the shared rule
instead, `narrow` in `src/theme/_toggle-row.scss`, included in the
component's own stylesheet under a container query on its row
(`@container <name> (max-width: 420px)`). It gives up width in a fixed order:
each segment's words pad 8px a side and the segment sizes by them
(`flex: 1 1 auto`) over a 40px floor; then the icons and the selection tick
go, with the start padding Material keeps for the tick; then the words wrap,
at spaces and then anywhere. The checked segment's words go to weight 600,
since the tick is gone. Reports' *Expense* / *Income* pair, the Forecast
horizon, the goal form's kind and the category manager's pair take it. The
two Settings groups keep their own copy: their segments are equal
(`flex: 1`) where the mixin's size by their words, and moving them onto it
broke three of their overflow cases. How to adopt it is in
[layout.md](layout.md#a-toggle-group-in-a-narrow-row)
([ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)).

**An icon keeps its glyph's box, and never shrinks below it.** A `mat-icon`
glyph is exactly 1em square, so `styles.scss`'s `mat-icon.mat-icon` sizes the
box 1em by 1em, outranking the 24px `.mat-icon` rule Material injects: a box in
px beside a font size in rem clips the glyph at its bottom right whenever the
root font size is not 16px, and a style that wants a decorated box larger than
the glyph (a badge tile) centres the glyph in it with flex rather than sizing
the icon's own box past its glyph. The same rule sets `flex-shrink: 0`, because
Material gives `mat-icon` `overflow: hidden`, which collapses a flex item's
automatic minimum to zero: beside text in a tight row the icon shrank and,
clipped rather than scaled, thinned to a sliver, as the locale and the viewport
decided.

The glyph's own size follows the text as well. A glyph that stands beside
words takes the step of the type scale that is its size (`var(--text-lg)` for
18px, `1.375rem` for 22px, which the scale has no step for) and never a size
in px, which stays put while the words beside it grow; a component that sets
the size sets `width: 1em` and `height: 1em` with it, since its own px box
would outrank the global rule. A box sized in px for the glyph it holds grows
with it: the bottom bar's pill is `1.625rem` tall and the box of the import
review's remove, change and country buttons `1.25rem`, each 2px clear of its
glyph above and below at the default text size and 2.6px at Extra large. A
glyph no rule sizes keeps the icon font's 24px, and `npm run font-size:check`
fails a font size in px anywhere under `src`
([accessibility.md](accessibility.md#font-size-is-a-variable-not-a-class),
[ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)).

---

### G2 — `1fr` is never written bare, and `minmax(0, 1fr)` is not always the fix

`repeat(N, 1fr)` means `repeat(N, minmax(auto, 1fr))`, and that `auto` floors
each track at its min-content size. Same defect as G1, one layout mode over.

Which fix depends on what is in the track:

| Track holds | Use |
|---|---|
| text — form fields, cards, stat tiles | `repeat(N, minmax(0, 1fr))` |
| a fixed-size child — icon buttons, swatches | `repeat(auto-fill, minmax(<child>, 1fr))` |

Getting that backwards makes things worse, and the app has a worked example.
`.icons-grid` in the category dialog is five 44px buttons: min-content is
5×44 + 4×8 = 252px, and the dialog was 288px wide on a 320px screen before its
own padding, while dialogs kept a 16px gutter on a phone; it is the window's
320px now ([layout.md](layout.md#dialogs)). `minmax(0, 1fr)` gave 41.6px
tracks there and clipped every button.
`auto-fill` drops a column instead, and the button keeps its touch target.

**`auto-fill` stops dropping at one column, so a floor wider than the
narrowest container overflows it.** The goals grid's
`repeat(auto-fill, minmax(300px, 1fr))` kept one 300px column in the 248px
the Goals tab leaves on a 320px phone: each card ended at x 332 of 320,
*Delete* off the page and *Contribute* cut. Its track is
`minmax(min(100%, 300px), 1fr)` now, a column of 300px or the grid's whole
width where that is less. `min()` reads the grid's own width, so the floor
gives way in any container, and a spec can show it at a 248px host, which a
viewport query could not, since Karma's window is 756px
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
At 320px the grid is 248px in 248 and the cards end at x 280. The recurring
and budget grids fit 320px through their own media rules.

**And `minmax()` cannot be the max of another `minmax()`.**
`repeat(3, minmax(0, minmax(0, 1fr)))` is not a stricter version of the fix,
it is invalid grammar: the browser drops the whole declaration at parse time
and the cascade falls back to whatever came before it — usually the mobile
single-column default. Nothing errors, nothing logs, and the page simply
renders one column on the widths the rule existed for. Eleven of these shipped
at once, written by the commit that first applied the rule above, and six
pages had been single-column on tablet and desktop ever since. Two of them
were base rules with nothing underneath, so those grids declared no columns at
all.

**Check:**

```bash
npm run grid:check
```

`scripts/check-grid-tracks.mjs` scans `src/**/*.scss` for **both** halves of the
rule, masked for comments, with a `--self-test` proving it hits the nested form
(and the nested form under a `@media` line), hits a bare `1fr` written as a
single track, inside a `repeat()`, beside a fixed column and beside a floored
one, and misses `repeat(3, minmax(0, 1fr))`, `repeat(auto-fill, minmax(100px,
1fr))`, `var(--frame-width)`, and either shape inside a comment. Its comment
mask steps over an unquoted `url(…)`, blanking the address, so a `//` inside
one opens no comment and hides nothing after it on its line, as the opacity
gate's always has; the line a hit reports still shows the address. Its
self-test holds 34 cases. CI runs it between the truncation check and the
direction check
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md#the-gates-that-read-stylesheets-step-over-an-unquoted-url-and-the-four-that-read-typescript-do-not)).

The bare-`1fr` half strips every balanced `minmax(…)` out of the value and then
looks for a surviving `fr`, rather than running the shell grep this rule shipped
with:

```bash
grep -rn "grid-template-columns" src --include='*.scss' | grep "1fr" | grep -v "minmax("
```

That grep judges a whole line, so `minmax(0, 2fr) 1fr` — a repaired track beside
an unrepaired one, which is how a half-done sweep leaves a file — reads as clean
to it. It comes back empty today either way.

---

### G3 — Nothing truncates

No `text-overflow: ellipsis`. Text wraps, with `overflow-wrap: anywhere` where
the content may contain an unbreakable run such as a pasted URL. A value that
must not break carries `appFitText` and scales to 12px — `--text-xs`, the floor
the type scale already declares — and wraps only past that. A label that does
not fit even there, such as the bottom bar's ダッシュボード, takes a shorter
word rather than a wrap ([below](#using-appfittext)).

**`anywhere`, not `break-word`.** Only `anywhere` reduces an element's
min-content size. `break-word` leaves the element still refusing to shrink,
still pushing its neighbours out, and looking like a fix.

**A select's chosen value wraps too.** Material's select trigger keeps its
value on one line and ellipsizes it, which G3 forbids, so a select whose
option can outgrow its field takes that back. The accessibility settings'
*Time to undo a delete* (`.undo-window-field`) is the whole row's width up
to 320px, and its value sets `white-space: normal` and
`overflow-wrap: anywhere` on `.mat-mdc-select-value` and
`.mat-mdc-select-value-text`, so no length is cut at the largest text size
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).

**A notice breaks a long word and stays inside the window.** Material's
snack bar shrinks into its pane only while its words can break. A
description that is one long word, a URL, could not: in a 320px window the
notice ran from 8 to 328px and its *Undo* stood off the screen. Three rules
in `styles.scss` hold every notice. Its label takes
`overflow-wrap: anywhere`. Its container is capped at the window less
Material's two 8px margins, `max-width: calc(100vw - 16px)`. And off
Material's handset layout the surface's 344px floor gives way to that cap
in a window under 360px, `min-width: min(344px, calc(100vw - 16px))`, where
a short notice ran past the edge too. In a spec's pinned face the long
URL's notice stands at 8 to 312px in a 320px window, on four lines where it
took three, with *Undo* at 240 to 304px; a short notice is one line at 8 to
312px, as it was. Material stops a label at half the window's height and
scrolls it from there, and no case reads a notice that long
([layout.md](layout.md#the-notice-above-the-bar),
[ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)).
In the app's own face a browser read the long URL's notice at 8 to 312px
on five lines, with *Undo* at 240 to 304px, and on six lines at Extra
large ([journey 166](e2e.md#166-a-long-notice)).

**A confirm's message breaks a long word too.** The shared confirm
dialog's message is a paragraph of the class `confirm-message`, which
`confirm-dialog.component.scss` gives `overflow-wrap: anywhere`. A
message that quotes a description that is one long word, a URL, could not
break it: in a 320px window the transaction list's *Delete Transaction*
confirm held content 300px wide in the 272px shown and scrolled sideways,
which also made a scroll region of a message that fitted downward. With
the rule the content is 272px in 272px. Four cases in
`confirm-dialog.component.spec.ts` hold it, in a 288 and a 320px pane.
The dialog's title has no such rule, and three callers put a name in it
([accessibility.md](accessibility.md#a-region-that-scrolls-takes-focus-a-name-and-its-keys),
[ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md#what-the-browser-runs-found)).

**A Japanese heading or label evens its lines.** Japanese puts no space
between words, so by default a line breaks between any two kana or kanji and can leave one
character alone: at 320px and text size 1.3, *インポート履* / *歴*. One rule in
`styles.scss` sets `text-wrap-style: balance` on `h1`, `h2`, `h3`,
`.mat-mdc-dialog-title`, `.mat-mdc-menu-item-text`, `.mdc-button__label`
and `.mdc-tab__text-label` under `:lang(ja)`, which `<html lang>` carries,
so en and zh-Hant keep the default wrap. It is the longhand on purpose: the
shorthand `text-wrap: balance` also sets `text-wrap-mode: wrap`, which
switched off a `white-space: nowrap` the element set or inherited (every
Material tab label, About's raised buttons) in Japanese only. With the
longhand an element's own `nowrap` stands in all three languages. It holds no character alone on a
line and nothing outside its box; it does not promise a break between
phrases (*インポ* / *ート履歴* is a balanced pair). `word-break: auto-phrase`
was measured and rejected: Chromium reads *インポート履歴* as one phrase,
which then runs out of its box, or is cut at the line's end by `anywhere`.
The rule sits on the element that lays out the lines, not on an inline span
inside it. It has been read in Chromium only, not in WebKit
([ADR 0232](ADR/0232-a-japanese-heading-or-label-leaves-no-character-alone-on-a-line.md)).

**The one shape where `break-word` is the right answer: a *sentence* whose box
is already free to shrink.** `anywhere` breaks greedily between characters, so
every line ends mid-word — unreadable for prose, which is what the currency
offer chip's label is (`.currency-offer .extra-text` in
`transaction-preview-table.component.scss`). Where the box can already shrink
on its own — `min-width: 0` on every level between the text and its container —
the min-content argument above does not apply, and `break-word` is what keeps
word boundaries while still breaking the one word too long to fit a line.
`normal` is the trap in that shape: the box shrinks, the long word does not
break, and the ink paints straight through the shrunk box and out of the card.
That overflow is invisible wherever the word happens to fit, so it surfaces on
whichever machine has the wider font fallback rather than on the one that
shipped it. A spec can pin the wider face itself: see *Karma serves no fonts*
in `docs/testing.md`.

The currency offer's label is the worked example. With `normal` (until
`05a235d2`) its box shrank to the room the strip left it while its ink ran
past the card's edge, which a box measure (`getBoundingClientRect`,
`scrollWidth`) cannot see: on the machine it was written on the card read a
`scrollWidth` of 257 in a `clientWidth` of 256, inside a box assertion's
1px tolerance, and only CI's fallback face, about 9px wider, turned it red.
The review card's overflow spec holds it apart from the face, in
*overflow guard: the currency offer label's ink, not just its box*: the
label is a single unbreakable token, which `normal` overflows by hundreds of
pixels under any metrics, and the case reads the painted text through
`Range.getClientRects()`, not any element's box.

**Four corollaries worth knowing, because between them they made five rules in
this app dead code for a long time:**

- `text-overflow` has no effect on a flex or grid container. A rule that sets
  both `display: flex` and `text-overflow` does nothing.
- Nor does it apply to a plain **inline** box, and neither do `overflow` or
  `max-width`. A `<span>` is inline unless something blockified it — being a
  flex item does, being projected into a Material button's own
  `.mdc-button__label` does not. Give it `display: inline-block` first.
- A bare text node inside a flex container is an *anonymous flex item*. No
  selector reaches it, and `min-width: 0` on the parent does not apply to it.
  If you need to style the text, wrap it in an element.
- A Material button projects every `mat-icon` in its content through its
  **leading** slot, ahead of `.mdc-button__label`, unless that icon carries
  `iconPositionEnd`. The order the template writes them in does not decide
  it, and no margin moves it: Material's own leading- and trailing-icon rules
  are (0,3,0) and beat a component stylesheet's (0,2,0), so a margin written
  for the position the icon is not in is dead twice over. The category chip's
  caret carried one until
  [ADR 0122](ADR/0122-the-chips-caret-trails-the-name-and-drops-at-phone-width.md).

**A dead truncation is not a harmless one.** It is a claim, in the stylesheet,
that the case is handled, and a reviewer reads it as one. `.category-name` in
`category-suggestion.component.scss` carried `overflow`, `text-overflow` and a
120px `max-width` on an inline box, so none of the four declarations did
anything and the chip quietly sized itself to its label — about 170px past the
row holding it. Nobody looked, because the stylesheet said it was capped.

**And a live one hides in the opposite way.** `insight-transaction-list`
truncated for real, on a plain span in a block context, and survived the first
sweep *because* it worked: a rule that clips is easy to spot in a screenshot,
and a rule that truncates cleanly reads as a decision somebody made.

**Check:**

```bash
npm run truncation:check
```

`scripts/check-truncation.mjs`, which is the grep this section used to ask you
to run by hand, masked for comments (`<!-- -->` in a template, `//` and `/* */`
elsewhere, JSDoc included) so a reason that names a deleted rule does not trip
it. In a `.scss` or `.css` file the mask steps over an unquoted `url(…)`, as
the grid gate's does; in a `.ts` file it does not, since there the rule would
read `new URL(` as a url and swallow its template literal (ADR 0205). Its
self-test holds 56 cases. It also reads
Tailwind's `truncate` and `text-ellipsis` (and the older `overflow-ellipsis`),
as an `@apply` token and as a class in a template or a component's host
`class`, `[class.truncate]` included: each is `text-overflow: ellipsis` under
another name, and the declaration grep alone read past two of them on the
dashboard's budget card. It reads the source rather than the rendered page, so
it catches the site added next month as well as the ones found so far — which
no fixed set of component tests can. It does not parse expressions, so the
utility spelled inside one — an `[ngClass]` key, a quoted token in an
interpolation — is out of its reach. Nor can it see whether the replacement
works; `shared/truncation-guard.spec.ts` measures that. CI runs it on every
push and pull request, between the composite-index check and the unit tests.

---

### G4 — Nothing is clipped that cannot be reached another way

Every `overflow: hidden` is paired with either a scroll affordance or a visible
indicator, and no interactive element sits in the clipped region.

- `overflow-x: hidden` does not prevent overflow, it destroys the evidence.
- **It also does more than you asked.** When one axis is not `visible`, the
  other computes from `visible` to `auto` — so `overflow-x: hidden` silently
  makes the box a *vertical* scroll container.
- Never hide a scrollbar. It is the only thing telling the reader there is more
  off the edge.
- An overflow indicator (`+3`, a fade) gets `flex-shrink: 0`. It has to outlive
  the things it counts, or a visible truncation becomes a silent one.

**A clip may cut a separator, and nothing else.** The phone's period totals
on Transactions wrap between their parts, and a dot of its own was a part
the wrap could put first on a line: at 320px the second line read *· Net
Balance*. Each part now leads with its dot, a 0.5em box and the 8px gap
after it, which the parts' start margin takes back, so the dot of whichever
part starts a line stands outside the line's box, and the line's
`clip-path: inset(-24px -6px)` cuts it there. The clip stands 6px out at
either end, room for the focus outline (2px out, 3px wide under high
contrast) of an action that starts or ends a line and none for the dot, and
24px out above and below, past the 20px at most that the actions' 40px tap
overhang reaches. `overflow-x: clip` with a margin would not do: Chrome
applies `overflow-clip-margin` only where both axes clip, and a WebView that
knows no `clip` value, as iOS 15's does, would show every dot
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
Whether an iOS 15 WebView runs the app at all is open: the native targets
say 15.6, but the bundle the iOS build ships holds class static blocks,
which WebKit parses from 16.4, and with no browser list the build targets
Safari 17 and up. No iOS 15 run is made until #559 settles the floor, and
the same holds for every other iOS 15 reason on this page
([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md#nothing-runs-on-ios-15-until-the-floor-is-decided)).

**A control is not reachable if its target is under 40px, and the ink is not
the target.** Where the glyph can grow, grow it — the budget card's menu
button went from `w-7` to `w-10`. Where it cannot, because the row or the
table cell it sits in is built around a 32px (or an 18px) glyph, the hit box
overhangs the ink instead, in the form
[ADR 0110](ADR/0110-the-probe-measures-the-card-at-phone-width-and-in-both-directions.md)
settled on:

```scss
.note-button {
  position: relative;
  &::after {
    content: '';
    position: absolute;
    top: min(0px, calc((100% - 40px) / 2));
    bottom: min(0px, calc((100% - 40px) / 2));
    inset-inline: min(0px, calc((100% - 40px) / 2));
  }
}
```

`min(0px, …)` is what makes it safe to apply without measuring: a control
already 40px or wider gets an overhang of zero rather than a negative inset
that would shrink its target. The insets are logical, so two adjacent
overhangs do not land on top of each other under `dir="rtl"` — see
[rtl.md](rtl.md) for the pair whose physical spelling would have.

An overhang is placed by its insets, never by a `transform`: a transform moves
the box at paint time, which `getComputedStyle`'s `top` and `bottom` never
show, and the probes rebuild each hit box from exactly those insets, since a
pseudo-element has no rect of its own to measure.

Two things to know before adding one. Material's `mat-icon-button` already
ships a 48px `.mat-mdc-button-touch-target` span of its own, so an overhang
on one of those is belt-and-braces rather than the fix. A plain `<button>`
wrapped around a bare `mat-icon` has no target at all, and measures the
icon's own em box — which is where this earns its keep.

**40px is the floor, and it stays 40px**: no control moves to 44px
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)).
24px is the minimum under which nothing goes. Some targets are not the
control's own box, and a probe reads them as they are drawn:

- **A chip's removal on the review card** is a 28 × 20px box whose target is
  its `::after`, `inset: -10px -6px`: 40 × 40. The overhang takes 10px over
  and under the box but only 6px sideways, the most there is room for:
  further, it would reach past `.card-extras`'s 6px column gap into the next
  chip, or back into the control before it. So the box itself is 28px wide
  round its 16px glyph, where it was 20, and a chip with a removal is 8px
  wider, not taller.
  Hit-test the `::after` box; the button's own rect reads 28 × 20
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
- **The location chip's two glyph-only controls** reach 40 × 40 the same
  way. The country button holds a country name where it has one, so it
  takes the width that needs, with the removal's 28px as the floor of its
  glyph-only shape (`min-inline-size: 28px`): 28 + 6 + 6 makes 40. Its 8px
  trailing margin keeps its hit area and the removal's apart: each
  overhangs 6px, so the chip's 4px gap alone would leave them overlapping by
  8, and with the margin they meet exactly, the budget every other pair on
  the chip keeps. The nameless place trigger, an `edit` glyph alone, floors
  at 33px (`.country-chip .place-name`) and centres its glyph, and its
  `::after` reaches 9px back and stops 2px in: 33 + 9 − 2 makes 40. Each
  had read under the floor from the stylesheet, 32 and 21 wide
  ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).
- **The upload area's row menu** is one 40 × 40 button a photo, holding
  *Move up* and *Move down*, with its touch target held to its box
  (`--mat-icon-button-touch-target-size: 40px` on `.move-menu-btn`), as the
  remove beside it is. It took the place of two 28px arrows stacked flush,
  each held to its own 28px because Material's 48px span reached 10px over
  the other
  ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)),
  which kept them under the floor. The drag handle beside it is a 40 × 40
  box round its glyph
  ([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)).

The UX audit of 18 November 2026 measured the screens that ADRs 0192 to 0196
touch against the floor, and each target it found under it, or overlapping
another, now holds it:

| Control | Found | Now |
|---|---|---|
| The dashboard's two *View All* links | 68 × 21 | 68 × 40 (`min-height: 40px` on `.view-all-link`), clear of the card menu's touch span ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)) |
| The header's shortcuts-hint dismiss | 32 × 32 | 40 × 40 ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)) |
| The filter panel's *Clear all* | 94 × 33 | 94 × 40, its words centred and its focus outline inside the panel's clip ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)) |
| The review card's *Notes* | 74 × 36 | 74 × 40 ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)) |
| The review card's chip removals | a 40px-tall, 32px-wide hit area | 40 × 40, as above ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)) |
| The upload area's drag handle | 26 × 26 | 40 × 40 ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)) |
| The upload area's two arrows | each 48px touch span reaching 10px over the other arrow | each its own 28px ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)), and since then one 40 × 40 menu button in their place, as above ([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)) |
| The goal card's *Edit* and *Delete* | 40px each and touching, their 48px touch spans overlapping by 8px | 8px apart, the two 4px edges of the spans, so a press meant for *Edit* never reaches *Delete* ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)) |

The browser run of 19 November read three more boxes under the floor and
left them as they are: the transaction list's desktop row menu
(`.action-btn`) and the transaction form's two `.suggestion-dismiss`
buttons, 32 × 32, and the period chip's clear, 24 × 24. Each reading is of
the box, not of the target. `.action-btn` carries the overhang above to
40px, as the note and receipt buttons in the same table row do, and the
transaction list's cases in the table below hold it there. All three are
`mat-icon-button`s, which at the theme's density 0 keep Material's 48px
touch span round the box, since no rule in their stylesheets holds it in
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).
Each is now hit-tested where it stands, in its real template, by
`expectTapsWithin` (`core/services/testing/hit-target.ts`), which brings the
button to the window's middle and probes nine points with
`elementFromPoint`, its centre, half the given width out on each axis (20px
for the 40px floor) and the square's corners: *takes a tap 20px from the
centre of each 32px suggestion dismiss, both offers shown*, where the span
reaches 8px past each side; *the chip's
clear, a 24px box, takes a tap 20px from its centre each way, in a phone
page's 16px gutter*, where it reaches 12px past each side and over the
label's last 10px, accepted; and *takes a tap 20px from the row actions
trigger's centre each way, its box 32, in the page's 24px gutter*, where the
overhang ends exactly 20px out and the span carries the right and lower
points. With `--mat-icon-button-touch-target-display: none` set inline on
each button, all three fail
([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md#the-small-targets-are-hit-tested-where-they-stand)).

**Material's touch target reaches past its button.** That 48px span is
centred on a 40px icon button, 4px past it on every side, and it counts
toward its container's overflow. An icon button flush with the end of a
scroll container scrolls it 4px sideways, and its span reaches over the
neighbour at its start and into the rows above and below. The filter
panel's search suggestions, with a remove at the end of every row, read a
`scrollWidth` of 690 in a 686px panel at a 1024px pane and drew a scrollbar
under their last row (the second browser run).
`--mat-icon-button-touch-target-size: 40px` on the button holds the span to
the button's own box, as it already did on the household plans and
overview, and now does on the suggestions' removes: the third browser run
read the panel's `scrollWidth` as 686 in 686 at a 1024px pane and 309 in
309 at 375px, each remove's touch target 40px square on its button and
inside its row. No other scroll container that holds an icon button has
been checked for it.

**Material clips a floated select label to keep its arrow's room.** An
outlined select's notch, the gap in the top border its floated label sits in,
is capped at the field's width less 60px, the room a resting label leaves for
the arrow. Material 22.1.4 lifts that cap to less 24px only under
`.mdc-text-field--label-floating`, a class its form field no longer sets, so
in the transaction filters' selects, 108px wide at a 1024px pane while the
grid held six fixed tracks, a floated *Category* read
*Categor*: cut mid-word, with no ellipsis and no way to read the rest. One
global rule in `styles.scss` gives the notch Material's floated cap under
`.mdc-notched-outline--notched`, the class the outline does set. A floated
label sits on the top border, above the arrow, so it cannot overlap it, and a
resting one keeps its room
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).
The same grid's compact fields take their 40px height from Material's own
tokens on the form field, `--mat-form-field-container-height` and
`--mat-form-field-container-vertical-padding`, never from paddings forced onto
the infix: the label sits in the notched outline, a sibling of the infix, so
an infix override left an empty field's resting label 9px below its box's
centre.

**A Material button's label can wrap, and its box cannot grow.** Material
gives every text-label button (text, filled, elevated, outlined, tonal) a
fixed 40px height. Squeezed by a narrow row, the button shrinks, the label
wraps, and its extra lines paint above and below the pill, over whatever sits
next to it: on `/data` at 375px, *履歴を見る* took three lines in a 99px button.
One global rule in `styles.scss` puts `min-height: fit-content`, 4px of block
padding and a unitless `line-height: 1.5` on `.mdc-button`, the class Material
sets on the text-label appearances only, so icon buttons and FABs keep their
own sizing. The box grows to its content, block padding and border, so it
holds a wrapped label, and it keeps the height Material or a component set
wherever that sum is smaller. For one line the sum is the taller of the
label's line and its icon, the 8px of padding and the outline, and the
line-height is what makes that line the label's own. A text button with an
icon keeps no block padding, since Material's own (0,2,0) rule for it sets
none, and it draws no outline, so its sum is the line alone. Material's
button inherits its line-height, and an expansion panel's content sets
1.5rem, a length that follows the account's font scale rather than the
label: inherited, it would make a one-line outlined button in a panel 41.2px
at Extra-large (1.3), and the duplicate warning's 34px buttons taller from
1.15. With the unitless 1.5, a one-line label at Material's 0.875rem or
smaller keeps Material's 40px at every font scale (37.3px for an outlined
button at 1.3), and so does a 1rem label in a button with no outline
(39.2px), as long as no icon is taller than the label's line; an outlined
button with a 1rem label reaches 41.2px at 1.3. A height a component sets
holds only while the sum fits it: the duplicate warning's 34px does with its
0.75rem label (33.4px at 1.3), and a 0.875rem label there would grow it from
1.15. A block padding a component sets is part of the sum as well. A button
meant to keep its fixed height keeps its line, block padding and border
within it, which is why the About page's donate button and the camera's
*Take photo* now pad only their inline sides: their 12px and 16px above and
below would have made them 48px and 56px. So is a block-level child in the
label. Material displays a `mat-spinner` as a block, so one in the label
stacks above the text, and the budget dialog's *Save* grew to 49px while it
saved, 55.3px at 1.3, and the import wizard's *Import* to 51.2px at 1.3
while it imported. Each now lays its spinner on the label's line from its
component's stylesheet, whose encapsulated rule outranks Material's in
either load order; the utility class *Save*'s spinner carried lost to
Material's rule in the app, which lands after `styles.scss`, and won only in
Karma. A button sized to its content
(`block-size: auto` or `height: auto`, as the household cards' buttons and
`/data`'s export buttons are) keeps its block padding, because that padding
is part of the height it means to have. The room between a wrapped label's
ink and the edge is the line's half-leading, which already keeps the ink
inside the box, plus the 4px of padding and the outline where there is one.
The half-leading follows the face: about 1.5px in the app's PT Sans, 2px in
Verdana, which Karma's probes pin, and 2.5px in DejaVu Sans, which they
fall back to on CI. The rule sits at (0,1,1), above Material's own
(0,1,0) button rules and below any component's (0,2,0), because the two
reach the page in opposite orders: Karma's page loads `styles.scss` after
the components' styles, the app loads it before. At a
component's own specificity it beat a household button's own padding in Karma,
where the app would have let the button keep it. The rule is the net. The rows
the browser run found squeezing (the Smart Import card's actions, a provider
card's and the Offline Queue card's) also wrap now, so a label that fits its
row on one line keeps it and the button moves to a line of its own. Each
button keeps `flex: 0 1 auto`, so lines are collected at content width (G1)
and only a label wider than the row on its own reaches the net. The goal
card's foot was one more such row: at 320px it squeezed *View Transactions*
onto two lines and pushed *Contribute* past the card. Its
`.mat-mdc-card-actions` wraps now, with an 8px gap, so each button keeps its
label on one line and takes a line of its own, still at the end, where the
two do not fit side by side
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).

**An expansion header grows with its words, open or closed.** Material
fixes a panel header's height twice, 48px closed and 64px open, centres
what the header holds, and the panel is `overflow: hidden`: a name taller
than its header is cut by the same amount above and below. In Reports'
category breakdown a name wraps beside its share, so its header takes
`height: auto` in both states, over the breakdown's own floor closed
(`min-height: 48px`, 56px from 768px) and Material's own figure open
(`min-height: var(--mat-expansion-header-expanded-state-height, 64px)`). A
row whose name keeps one line is 48px closed and 64px open, as Material
has it, and 56px closed from 768px. A row whose name wraps is the height
its lines need in both states, so a row that opens is never shorter than
it was closed: in a 232px tab at text size 1.3, in a spec's pinned face, a
two-line name's header is 78.4px either way, where the open one stood at
64px with the count 1px into the share bar, and a five-line name's is
172px, where 46px of it was cut at each end. The open rule holds by its
weight, (0,4,0) against Material's (0,2,0), not by its place in the page.
The header's height does not ease: a one-line row steps from 48 to 64px at
once. *Pattern history* on the Spending Patterns tab has the same shape
under 640px of its own panel, a container query, and keeps Material's two
heights from 640px, where its title is held to one line. Settings'
sections and the import's duplicate warning set no height on their
headers and keep Material's two
([ADR 0239](ADR/0239-an-expansion-header-grows-with-its-words-open-or-closed.md)).

**Check:** no `scrollbar-width: none` or `::-webkit-scrollbar { display: none }`
on a scrolling element.

**Check, specific to this app:** no `overflow-x: auto` on any **ancestor** of
`app-transaction-list`. `scrollerOf` (`src/app/shared/utils/scroller-of.ts`)
walks up for the first vertically scrolling ancestor, and the list adopts it
as the sliding window's paging root; the rule
above means an `overflow-x` up there becomes one, and paging stops with no
error. `transaction-overflow.smoke.spec.ts` asserts the root is still
`.main-container`.

A page fetched at either edge keeps the rows on screen where they stood
(`runAnchored`): the first row in view is measured before the fetch and
after the render, and the root is scrolled by the drift. The drift is
measured in the list's content, the row's place on screen plus the root's
`scrollTop`, so a scroll made while the page was out, the reader's or the
smooth scroll to a row *View* named, is not read as drift and undone, and
an appended page that trims nothing writes no scroll position. Where the
root stood is read once the page is in and before it renders, so the pull
the browser makes when a trimming page leaves the content shorter is not
read as the reader's scroll
([ADR 0310](ADR/0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md)).
A write of the scroll position ends a smooth scroll under way, so the list
holds the row it is scrolling to (`holdLanding`) until the reader moves the
root by a wheel, a touch, a press or a key, another row is named, or ten
seconds pass, and an anchor's write inside that hold asks for the scroll
again (`resumeLanding`): the row *View* named ends in the middle of the
root though a page was prepended under the scroll.

---

### G5 — Screen-sized boxes use `dvh` and inset by `--safe-*`

iOS resolves `vh` against the *largest* viewport — the one with Safari's
toolbars collapsed — so a `vh`-sized box is taller than what is on screen
whenever they are showing. The `vh` line stays first as the fallback where
`dvh` is unsupported, and the `dvh` line after it wins wherever it parses.

```scss
min-height: 100vh;
min-height: 100dvh;
```

Every full-bleed or `position: fixed` box pads by `max(<gutter>, var(--safe-…))`
on each edge it touches. **The larger, never the sum** — a gutter already wider
than the inset costs nothing, and adding them indents the content twice. Exactly
one element owns each inset.

Read the **variables**, never `env(safe-area-inset-*)` directly. That
indirection is what makes the behaviour testable: `env()` cannot be overridden
from a stylesheet, a custom property can, and these insets are 0px on every
machine CI runs on. `safe-area.spec.ts` depends on it.

On iOS the web view adds no inset of its own: `capacitor.config.ts` sets
`ios.contentInset: 'never'`. With `'automatic'` WKWebView also kept the
home-indicator inset out of the page while `env()` still reported it, so the
bottom nav's container painted its 34 pt above 34 pt the web view had already
taken, and the bar floated a blank band above the screen's edge. Karma has no
notch, so `safe-area.spec.ts` pins the setting itself; the geometry was read on
the iPhone 17 simulator.

The Home Screen app is the one place the page is floored at `lvh`, not `dvh`.
Launched from its icon (`viewport-fit=cover`, `black-translucent`), iOS lays the
page out a status bar short of the screen — 812 of an iPhone 17 Pro's 874 pt —
and `100%`, `dvh` and `svh` all resolve to that. The viewport a
`position: fixed; bottom: 0` box is pinned to was no taller than the page, so
the bottom nav floated 62 pt above the edge until a pull on the page let iOS
grow the viewport, and dropped back whenever a keyboard that had scrolled the
page closed. With no toolbar to collapse, `lvh` is the whole screen there, and
`min-height: 100lvh` on `html` and `body` gives iOS room for the full viewport
from launch. The rule sits under `@media (display-mode: standalone)`: in a Safari
tab `lvh` is the toolbar-collapsed height, taller than what is on screen while
the toolbar shows, and the page would scroll under it. `safe-area.spec.ts` pins
both the rule and its scope; the geometry was measured on the iPhone 17 Pro
simulator (iOS 26.2) — at launch, after a pull, and after a keyboard raised from
a field low enough that iOS scrolled the page.

**A dialog's content absorbs the squeeze, never its chrome.** `styles.scss`
caps every dialog panel at the smaller of `90vh` and `100dvh` less both safe
insets and 24px, and lifts Material's flat `65vh` cap off
`mat-dialog-content`, a cap that knows nothing of the title row and the actions
that share the dialog with it: at a short viewport that cap and the chrome came
to more than the screen, and the actions row fell off it, so the content takes
the height left and scrolls inside it. The content's `max-height: none` is
`!important` because Material injects its component style into `<head>` after
`styles.scss`, where an equally specific rule loses on source order.

**With a keyboard up, a dialog is laid in what shows above it.** WebKit on
iOS does not resize the layout viewport for the keyboard: it shrinks the
visual viewport and pans it to bring a focused field into view, and a
`position: fixed` box, laid against the layout viewport, goes up with the
pan. In Mobile Safari the recurring rule's dialog went about 180pt up as
focus moved to *Amount*, its title and close button off the screen.
`VisualViewportService` (`core/services/visual-viewport.service.ts`,
started with the app) writes `--visual-top` and `--visual-height` on the
root from `visualViewport.offsetTop` and `height`, only while the visible
box is shorter than the layout viewport by more than 1px or panned in it,
and the page is not pinch-zoomed; otherwise it takes both away. The
wrapper that centres a dialog,
`.cdk-global-overlay-wrapper:has(> .mat-mdc-dialog-panel)`, takes
`top: var(--visual-top, 0)` and `height: var(--visual-height, 100%)`, pads
its top by `min(var(--safe-top), var(--visual-height, 0px))`, which is 0
until a height is written, and the pane's cap reads the visible height:

```scss
max-height: max(
  min(120px, calc(var(--visual-height, 100dvh) - var(--safe-top))),
  min(90vh, calc(var(--visual-height, calc(100dvh - var(--safe-bottom))) - var(--safe-top) - 24px))
);
```

The second line is the cap: 90vh, or the visible height less the top inset
and 24px. `--safe-bottom` stands inside the fallback, so it is taken off
only while no height is written; a written height is what a keyboard
left, and the keyboard covers the home indicator's strip, about 34pt that
the cap gave away before. The first line is a floor. In a visible box
shorter than the top inset and 24px the cap came to nothing or less, and
`max()` keeps the pane at 120px, or at the box less the top inset where
the box is shorter than that. With neither property set the cap computes
as it did, so a dialog with no keyboard up is where it was. A rule that
reads either property must give a fallback. No keyboard plugin is added,
and a notice, a menu and a bottom sheet do not follow the visual viewport.
The service writes a property only when its figure has moved since its
last write, and takes the two away only while they are there: a pan sends
a scroll event a frame, and a write to the root's style asks for a style
pass whether it changed anything or not
([ADR 0314](ADR/0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)). Held by
`visual-viewport.service.spec.ts`, the two rule cases in
`safe-area.spec.ts` and `shared/dialog-visual-viewport.spec.ts`, which
opens a real dialog under the app's stylesheet; read in Mobile Safari and
in the native build on the simulator (device journeys D5 and D6 in
[e2e.md](e2e.md#device-journeys);
[ADR 0263](ADR/0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md)).

**A content box that scrolls is reached by the keyboard too.** axe's
`scrollable-region-focusable` asks that a box that scrolls take focus or hold
something that does. A form's content holds its fields. A confirm dialog's is
a paragraph, with a field only where a word is to be typed, and in a pane too
short for it the message scrolled in a box no key could be counted on to move:
the account deletion's two long confirms, at 320 by 640. `mat-dialog-content`
in the confirm dialog now carries `appScrollRegion`, which makes its host a
tab stop and a region named by the dialog's title for as long as the host has
more than it shows, and neither once the message fits. The title
and the buttons keep their places as before, and the stylesheet rule above is
as it was. The directive measures its host, so it also serves a box that
scrolls sideways: the container of Reports' *Monthly Details* table, a table
500px wide at least in a phone's card, carries it too, and there Home and End
scroll the table to its two ends
([accessibility.md](accessibility.md#a-region-that-scrolls-takes-focus-a-name-and-its-keys),
[ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)).

**Check:** every `[0-9]vh` is immediately followed by a `dvh` line; every
`position: fixed` block references a `--safe-*` or is nested inside one that
does.

---

### G6 — A trailing control group travels as one flex item

`margin-left: auto` right-aligns **only the line its own item is on**. In a
wrapping row, two trailing items — a value and the control beside it — can end
up on different lines, and the one without the margin lands at the row's *left*
edge.

```html
<div class="row-trailing">
  <div class="row-amount">…</div>
  <div class="row-actions"><ng-content /></div>
</div>
```

Wrap them, put the auto margin on the wrapper (`.row-trailing` takes
`flex-shrink: 0; margin-left: auto`), and they wrap together or not at
all. The transaction row shipped them as two items and put its overflow menu —
the only route to Delete — at the left edge of the row whenever the amount was
wide enough to wrap away from it.

**The stronger version of this is to take the control out of the reflow.** A
position that depends on nothing content-sized is a property no amount of
careful wrapping gets you. The transaction row pins its overflow menu — the
only route to Delete — to the surface's top-right corner with `position:
absolute`, and pays for the covered corner only when a menu is projected: the
slot is the surface's first child, and `.row-actions:not(:empty) ~` sibling
rules grant the head its 44px of padding and end the strip's scrollport left
of the button (a margin on `.row-strip`, the line that holds the scrolling
strip and the `+N` beside it, so both end short of the menu). Out of the
flow, the control also adds no height. The previous form of this rule
stacked the menu under the tile in a fixed-width column, which bought the
same position at 100px on every row; issue #219 tracked that cost and
[ADR 0017](ADR/0017-the-row-stacks-and-actions-ride-behind-a-swipe.md)
retired it.

**Out of the flow, a box needs the room it covers kept for it.** The row
pays for its corner; the AI page's *Recommended* chip paid for nothing. It
stood at `position: absolute; right: 0` over the Gemini card's header, and
at 320px it sat on the provider's title, which read *Google
[RECOMMENDED]*. It stands in the header's own row now, on the OpenRouter card since
[ADR 0208](ADR/0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md),
and that row wraps: at the
row's end, level with the avatar, where the title and the chip fit, and on
a line of its own where they do not. The title block is capped at the room
beside Material's 40px avatar, so the row breaks before the chip and never
before the title: a first wrap without the cap dropped each provider's title
under its avatar at 320px. The chip ends at the header's padding. The row
keeps Material's own alignment, so each provider's avatar stands at the top
of its header beside its title's first line, and only the chip is centred
in its row, level with the avatar: the fix that first centred the whole row
for the chip's sake moved every avatar down beside a wrapped title's second
line, at 320px 8px lower at the default text size and 31px at Extra large
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**A control that leaves the trailing group leaves it room.** Reports'
recurring list stacks a row under 400px of its own width
(`@container recurring-row (max-width: 399.98px)`): the name beside its
chip, the amount and the row's controls on a line below. A detected row
held two 40px buttons there, *Track as recurring* and a chevron that
opened its payments, and in a 176px row, the row the audit read in a 320px
window, they left the amount 72px: at text size 1.3 one button stood alone
on a third line in en, ja and tc. The row's name and details are the
opener now, one native button with its chevron at the start of the name's
line, so the amount's line holds the amount and *Track as recurring* and
the amount has 124px, 176 less the button's 40px and its 12px gap. The
chevron is inline, not floated, so a first word that does not fit beside
it goes whole to the next line. **One gap is left: an amount wider than
about 124px still sends *Track as recurring* to a third line.** In the
pinned face at 1.3, `$12,345.67` stays beside the button in en and ja and
`$123,456.78` does not; in tc `US$999.99` stays and `US$1,234.56` does not.
Only USD was read
([insights.md](insights.md#the-recurring-lists-row),
[ADR 0240](ADR/0240-a-recurring-rows-text-opens-its-payments.md)).
A reading of 2026-12-28 in a browser found the row 192px in a 320px
window, where the amount has about 140px, and met no third line for
figures up to 127px wide at text size 1.3, so the row was left as it is
and the gap stays for a wider figure
([ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).

**Check:** in any wrapping flex row, no trailing item carries `margin-left:
auto` while a sibling that must stay beside it does not. And assert the
control's *position*, not its containment — a control at the wrong edge is
still inside the row, which is how `overflow-guard.spec.ts` passed on this for
a release.

---

### G7 — A strip of discrete chips scrolls; prose wraps

Reflowing is right for text and wrong for a strip. A row carrying a category, a
location and five tags stacked six lines deep on a phone, and a list whose rows
each choose their own height is a list nobody can scan. Give the strip one line
and a scroller.

```scss
.row-category {
  flex-wrap: nowrap;
  white-space: nowrap;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: thin;

  &[tabindex] { min-block-size: 24px; }
}
.tag-chip { flex-shrink: 0; }
```

The strip is a Tab stop only where it scrolls, and there it is a target:
it stands 24px or more, where its one line is 21px at the default text
size. A strip that shows all it holds keeps its line
([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).

`overscroll-behavior-x: contain` keeps a fling from setting off the back
swipe; `thin` is fine, where `none` breaks G4; and the chips queue rather
than squash.

Every scrolling strip also keeps a 12px gutter under its content
(`padding-block-end: 12px`, never `padding-bottom` — taller than an overlay bar, which paints bottom-aligned in the gutter and would otherwise sit on the content) so the bar it never hides
(G4) is drawn below the labels, chips or segments instead of over them — the
tab strips, `.quick-filters`, `.insight-chips` and the period toggle all
carry it. On the period toggle the scroller and the pill are two different
elements (`.period-toggle-scroller` wraps `.period-toggle`): the gutter lives
on the scroller, outside the pill's rounded border, so the pill's own height
still matches its segments' instead of growing a blank band inside the frame.

On `.quick-filters` the fourth item is not a button but the anchor round
*Custom* and the inputs of the three pickers its menu opens
(`span.picker-anchor`). It says `flex-shrink: 0` as the row's buttons do, the
inputs lie over *Custom*'s own box, and the anchor adds nothing to the strip:
*Custom*'s box, the row's box and its scroll width read the same with it and
without, at the default text size and at Extra large. The pickers' own
`mat-datepicker` hosts draw nothing but were flex items, each adding a gap
to the row's scroll; `picker-anchor`'s `host` mixin takes them out
(`display: none`), here and in the period selector, so a row ends at the
last control it draws ([ADR 0284](ADR/0284-five-small-holds.md))
([dashboard.md](dashboard.md#the-period-selector-and-its-chip),
[ADR 0242](ADR/0242-a-picker-opens-against-the-control-its-menu-hangs-from-on-the-filters-too.md)).

The period toggle is a strip, so a narrow row does not wrap it. On a phone
(`bp.mobile` in `period-selector.component.scss`) its words pad 8px a side,
each segment keeps a 40px floor, as does the button inside it, which a
segment's 1px border would otherwise leave at 39px
([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)),
and the words stay on one line. The chosen
segment carries Material's tick at every width and is 30px wider for it, so
in the 232 to 240px a 320px window leaves the scroller the group fits or
scrolls sideways, English at Extra large scrolling in the pinned face, 年 at
40px or more; the strip scrolls itself to the chosen segment after a choice,
on arrival and after any change of its boxes, by its own `scrollLeft`, and
the page does not move ([layout.md](layout.md#the-period-strip),
[ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md),
[ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)).

Three things that are easy to miss:

- **Stand the overflow indicator beside the scroller, not in it.** `+2` as the
  last child of a scroller sits past the right edge, visible only to a reader
  who has already scrolled far enough not to need it. Pinned there with
  `position: sticky`, it stays in sight and covers what scrolls under it: the
  transaction row's covered some 30px of the maps link at 375px. Put the
  scroller and the indicator in one flex line, the scroller `flex: 0 1 auto;
  min-width: 0` and the indicator `flex-shrink: 0`, as `.row-strip` does with
  `.row-category` and `.tag-overflow`
  ([layout.md](layout.md#a-transaction-rows-second-line)).
- **A scroller inside a clickable row swallows a click it should not.** Where
  the platform draws a classic scrollbar, that scrollbar is inside the row's
  hit area and dragging it fires a click on the row. Guard it: a click whose
  `offsetY` is past the scroller's `clientHeight` is a click on its scrollbar.
  See `onActivate` in `transaction-row.component.ts`.
- **`overflow-x: auto` makes the box a vertical scroll container too** (G4).
  Harmless on a single nowrap line, but it is the same rule that broke paging
  from `.dashboard-container`, so check nothing walks the tree looking for one.

**A strip of tabs is a strip.** Material's `mat-tab-group` is the exception
that had to be made into the rule: it clips its label container and pages it
with a `transform`, driven only by the chevron buttons, which carry
`touch-action: none` and own the only pointer listeners. A finger on the
titles moves nothing, a trackpad moves nothing, and a tab behind a chevron is
a destination most readers never find. `TabStripScrollDirective`
(`mat-tab-group[appTabStripScroll]`) opts a group into the ordinary treatment:
it sets `disablePagination` so the chevrons are never shown, and one global
rule in `src/styles.scss`, keyed on the directive's own attribute, gives the
label container `overflow-x: auto`, `overscroll-behavior-x: contain` and
`scrollbar-width: thin` — the same three declarations as the chip strip above;
the same rule set puts the strip's divider on `.mat-mdc-tab-list` rather than
the header, so the active tab's underline rests on the line and the bar sits
below it in its gutter. A group that has not opted in keeps Material's
behaviour.

Three things that will bite the next one:

- **`disablePagination` alone makes it worse.** It takes the chevrons away and
  leaves `overflow: hidden`, so the later tabs become unreachable by any
  means. The scroller is the half that matters.
- **Material resets the scroll on every focus change.** `_setTabFocus` writes
  `scrollLeft = 0` after each change of focus index — arrow key *and* click —
  and the group emits `focusChange` synchronously *before* that write. A
  reveal called from that subscription is undone immediately; queue it in a
  microtask and it lands after. The first selection is silent altogether, so
  the landing tab is revealed from `afterNextRender` instead.
- **The landing reveal is not the last word.** It measures the labels as
  the first render left them, and they move after it: the Budgets tab's
  count arrives with the first snapshot, a font or a catalog lands late, the
  phone turns. A `?tab=goals` link at 375px opened with Goals cut to its
  first letter, the strip scrolled 25.5 of the 65px it could scroll (the
  second browser run). One `ResizeObserver` on the label row and the strip
  reveals the last revealed tab again, not the selected one, since the arrow
  keys move focus without selecting. It leaves the strip alone once the
  reader has moved it: every reveal records the offset it left, compared
  after the browser's own clamp, and a strip with no box reports a zero
  width and is skipped. A reveal writes the strip's `scrollLeft` alone,
  because `scrollIntoView` moves `.main-container` around it too, and a
  reveal can now follow a badge that lands while the reader is down the page
  ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
  which closes ADR 0140's gap *The reveal can scroll the page*). No
  browser run has read the later reveal yet: the third drove a hidden pane,
  which delivers no `ResizeObserver` callbacks
  ([e2e.md](e2e.md#panes-and-viewports)), so the directive's spec and
  `budgets.overflow.spec.ts` are what hold it.

Prose does not get this treatment. A description behind a horizontal scrubber
means scrolling sideways to read what you bought — 689px of it, measured on the
worst row in the app. Reasoning in [ADR 0012](ADR/0012-a-strip-scrolls-rather-than-growing-the-row.md).

A swipe gesture layered on the row must leave the strip's own panning alone.
The reveal directive refuses any gesture born inside the strip
(`swipeRevealIgnore`), and `touch-action: pan-y` sits only on the row's leaf
lines — effective touch-action intersects down the ancestor chain, so one
ancestor-level `pan-y` would take the strip's horizontal touch scrolling with
it. Content clipped only *in transit* while the surface slides is not a G4
violation: at every rest state nothing is hidden, and every action behind the
swipe keeps a non-gesture route — the pinned menu.
[ADR 0017](ADR/0017-the-row-stacks-and-actions-ride-behind-a-swipe.md).

---

## Where each rule is enforced

| | |
|---|---|
| `shared/directives/fit-text.directive.spec.ts` | the directive: scales, floors at 12px, writes nothing when the value fits, does not oscillate, and fits again when the root font size moves (*under a root font size that changes*), and reads no computed style while its page is first rendered (*before its registry has measured anything*) |
| `shared/overflow-guard.spec.ts` | a hostile row keeps its menu, amount and `+N` inside the clipping card — and an ordinary row still does not reflow at 375px, bounded hard at 88px. Also positional, since containment was not enough: the menu pins to the row's top-right corner, the tile stays on the body's line, the strip stays one line and ends left of the menu, the dashboard shape reclaims the reserved corner, and the insight drill-down row does not truncate |
| `features/ai/import/transaction-preview-table/transaction-preview-table.overflow.spec.ts` | the import review card at 256px with everything a receipt can put on it, laid out as a phone lays it out. A 320px page leaves the table 288px, or 280px beside the main container's 8px scrollbar, since the wizard keeps no gutter of its own inside the shell's 16px; 256px is a floor 32px under that, where the probes stood at 288 until the phone card's commits. The phone card reaches the probe through the table's container query (`review-table`, 448px or less), which Karma reads where its 756px window never takes the viewport query, and *lays the phone card out by the same rules under the viewport query and the table's container query* holds the two copies of the rules to each other; the checkbox stands beside the top row and every row under it, the import failure's reason among them, takes the card's width, and the card changes between its desktop row and the phone card with nothing sliding ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)). Where a bare key alone would fail the floor, the probe stands en's words in (`STANDS_IN_EN`). In that box: the amount stays whole beside the currency menu, the fallen-back marker, the suggestion chips and their remove buttons stay reachable, and the bulk currency button wraps rather than shoving the count badge off the header. Also every control the review step added — the date button and the currency chip keep their 6px gap along whichever axis the meta row wrapped onto, and the picker they open has no box in that row at all; the inline amount and description editors stay inside the clip with their triggers' width; the question chip's Keep and calendar halves are 40px controls that never reach into the row of chips below; and the duplicate badge's overrule is a 40px control on the badge that stays clear of the description. Also the controls that add rather than correct — the **Add tag** trigger, which is on every row, and its editor stay inside the clip (both probe rows carry a location, so **Add location**, which stands only where nothing was suggested, is not measured here), the **Add a row** control sits under the list and outside the rows' own scroller, the location chip's name and country reach 40px both ways through an overhang the way its removal does, the glyph-only country and the nameless place trigger included, and a chip with a name and a country keeps its three hit areas apart, and (measured at 2400px, the one width where a chip stands beside it; a 900px case reads the card past its phone layout) the add trigger does not carry the chips sharing its line up to its own height. Also the two controls that change how many rows there are — **Split**, whose trigger stands on a filled row worth at least two of its currency's minor units and whose open editor is measured on the widest row the way the amount and description editors are, and **Merge…**, whose trigger renders only once two rows share a currency, so its case first overrules the second fixture row's flag through the badge's own control and re-denominates the row through its own currency menu (real edits, leaving the standing fixture and the offer chips it pins untouched) and then measures both triggers inside the clip, at 40px, and clear of the chips' hit boxes below them — by their own boxes, since an add trigger has no `::after` overhang for the chips' pass to read. Every chip removal's `::after` target is read at 40px both ways, its box 28px wide, once the overhang is held to be generated and absolutely placed against a positioned button, since its insets read back from the rule even where no box is drawn, under *gives every new control a 40px tap target without fattening the chips*, and *Notes* is a 40px target with room for its focus outline inside the card. Also the two things the fixture cannot see on its own — the category suggestion chip on the phone card the 256px table leaves (234px less the scrollbar the list reads back), carrying a long real category name rather than the fixture's *Unknown* fallback, with the chip inside the clip, the card's `scrollWidth` inside its `clientWidth`, and the label's own `scrollWidth` inside its box at a font size no smaller than the 12px floor — and, at that width, the caret's computed `display` reading `none` while the desktop case reads it standing, with the label's own text measured at no more than three lines (five with the caret) by `Range.getClientRects()`. That pair is readable in a probe only because the rule is a container query on the card: a viewport query reads Karma's window, never a card clipped narrower than it, so the probe could neither see it nor be trusted when it did; and every chip hit box and add trigger measured a second time under `dir="rtl"` on the clip, each inset checked finite before it is compared, with the location chip's name trigger and country button read directly — the pair whose overhangs would meet if the insets were still physical |
| `shared/directives/swipe-reveal.directive.spec.ts` | the gesture: axis lock, strip exclusion, click suppression — the click after a drag a key was held down through included — one open row app-wide, snap and fling, pointercancel recovery, and a disabled directive doing nothing. Also the ways out of an open drawer, none of which activates the row: a tap on the surface, Escape from the row button, a pointerdown outside, and Enter on the row button, which puts the drawer back and leaves the next Enter to activate. `transaction-row.component.spec.ts` pins the same Enter stand-down on the real row, and Escape from any control in it |
| `shared/safe-area.spec.ts` | `max()` not sum; one owner per inset, and the iOS web view never a second one; the Home Screen app's `html` and `body` floored at `100lvh`, and only there |
| `features/transactions/add-affordance.spec.ts` | the transactions header's add FAB keeps its 48px while the period totals sharing its row yield — and, at every width, exactly one add affordance is on screen |
| `features/transactions/transaction-overflow.smoke.spec.ts` | the same on a real page, plus the paging root; and, since [ADR 0258](ADR/0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md), a routed `?tx=` whose row a filter hides ending with the row listed and the filters empty, and one step back leaving the page |
| `shared/truncation-guard.spec.ts` | the two things a deleted truncation is replaced by: text wraps inside its box without shoving its neighbour out, and a label that cannot wrap scales while its control survives |
| cases in `budget-progress.component.spec.ts`, *a budget row at the rail width (real template)* | the dashboard's Budget Progress card in its 160px row (the rail at 1024), with the fonts pinned: a name too long for the row wraps inside it, never ellipsized, with the glyph and the percentage on its first line; a word that fits the row only once the period word moves down (*Subscriptions*) stays whole on one line while the period word drops below it; the amounts wrap at their spaces, inside the row |
| `scripts/check-truncation.mjs` | G3 across the whole source — a `text-overflow` declaration, and Tailwind's `truncate`/`text-ellipsis` as an `@apply` token, a template class or a host `class` — `npm run truncation:check`, after its `--self-test` |
| `shared/directives/tab-strip-scroll.directive.spec.ts` | the strip mechanics on a 300px host: no chevrons on an overflowing strip, a label container that really scrolls, a newly selected tab brought into view, the tab the arrow keys walk to kept in view, and a clicked tab staying put after the reader scrolled to it — the case Material's focus reset breaks. And, under *when the labels change after the strip opens*, with the labels pinned to Verdana: the landing tab kept whole when a label before it widens, when the strip narrows, when the strip widens past its labels and narrows again, and when a label widens while the strip has no box; a tab the reader picked kept whole the same way; a strip the reader scrolled left where they left it; the tab the keys walked to kept in view rather than the selected one; the page around the strip never moved by a reveal; and the label row's observer let go when the strip is destroyed |
| `features/budgets/budgets.overflow.spec.ts`, `features/reports/reports.overflow.spec.ts` | the two opted-in pages: the chevrons never appear, and a `?tab=` deep link opens on its tab already in view. On the budgets page at 343px, Goals is in view on landing and stays in view when the Budgets count arrives after the strip opened and widens the first tab |
| `features/reports/<name>/<name>.overflow.spec.ts` for category-breakdown, monthly-comparison and spending-analysis, `features/settings/profile-settings/profile-settings.overflow.spec.ts`, and cases in `ai-settings-page.component.spec.ts` and `transaction-filters.component.spec.ts` | G2 as rendered: the column count of each repaired grid. Karma's window is 756px, so the rules that start at 768px or 1024px cannot be read as layout — those pin the repaired *declaration* through the CSSOM instead, where an invalid value serialises as an empty string. Monthly Comparison's four columns are no longer one of them: they follow the tab's own width (`@container monthly-comparison (min-width: 1000px)`), where a `min-width: 1024px` window rule had fired them at a 648px row beside the sidebar, and *sets the four cards side by side by the tab's own width, which a 1024px window leaves too narrow for them* lays the grid out at 648px and 1064px and reads the stylesheet for any four-column rule keyed on the window ([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md#what-the-audit-fixed), row A34). The filter grid's tracks now follow its width, so its case reads more than one column, which shows the declaration parses; the floor each track keeps, a date whole beside its calendar button, is pinned by the same file's *a filter date beside its calendar button*, which also reads the stylesheet for any media rule that would set the tracks |
| cases in `import-wizard.component.spec.ts`, *the step headers under the phone rule* | a viewport rule no window of Karma's reaches, laid on the nodes it styles: the 599.98px rule that clips the wizard's step labels is found in the CSSOM with the shared `styleRules()` helper (`core/services/testing/style-rules.ts`, every style rule of the page's sheets in order, each with its innermost media condition), and its declarations are written inline on the rendered labels, then measured and swept — each step header as wide as the same header with its label at `display: none`, each label at most 1px, and axe over the tab list in both schemes finding nothing. Inline declarations skip the cascade, so the case proves what the rule declares; a 375px browser window is what proves the cascade ([accessibility.md](accessibility.md)) |
| `src/app/phrase-breaks.spec.ts` | the Japanese rule on the real page header, dialog header and Add menu at text size 1.3, with the fonts pinned: each narrowed 4px at a time to a box of four characters, with no line of one character and nothing outside its box at any step, the dialog title clear of its close button; the three line holders compute `balance` under ja, and the default `wrap` under en and zh-Hant |
| `scripts/check-grid-tracks.mjs` | both halves of G2 across the whole source — the nested `minmax()` and a bare `fr` track with no floor — `npm run grid:check` |
| `shared/layout/bottom-nav/bottom-nav.overflow.spec.ts`, `shared/components/period-selector/period-selector.overflow.spec.ts` | the two rows the account's own font scale breaks: a gutter between two fitted nav labels at 1.3 and at the default, and the calendar button staying beside the toggle group at 1.3 while the group stops at its content width on a desktop row. And the two at 320px: under *at the narrowest bar the decision promises to hold*, in en, ja and tc at 1.3, the narrowest bar the labels allow in the pinned face, never under 320px, with *Add* 48 by 48 and round, every label on one line at 12px or more inside its link, no sideways scroll and a second fit changing nothing; *Add* 48 by 48 at 280, 300 and 320px; four equal links at 390px in ja and tc; and, in en, ja and tc at 1 and 1.3 in a 320 by 64px bar, the bar 64px tall, each pill 48px wide and 26 or 33.8px tall with its 22 or 28.6px glyph whole in its middle, each link's pill and label inside its 52px box, and four pills and *Add* inside the bar ([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)). Under *the period selector under the phone rule*, in a 232 and a 240px scroller in en, ja and tc at 1 and 1.3, the group on one line with every segment at least 40px, inside its scroller or, where the face lays it wider, scrolled to its end (en at 1.3 among those) ([ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)). *Makes the chosen segment wider than its neighbours by its tick, and keeps its words whole*; and under *the period selector keeps the chosen segment inside its scroller, under the phone rule*, the last period out of view before it is chosen and whole inside after the choice, on arrival, after the scroller narrows and with motion on, the page unmoved ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)). And under *the period selector's own buttons take a press 40px across, under the phone rule*, every quick range's own button 40px or more each way in a 343px row, in en, ja and tc at 1 and 1.3, and a one-letter word's button 40px wide beside the border its segment draws ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)) |
| cases in `category-breakdown.component.spec.ts`, `forecast.component.spec.ts`, `goal-form.component.spec.ts` and `category-manager.component.spec.ts`, each a describe named for its row's width | the four toggle groups that take the narrow rule, each in the row a 320px window gives it (248, 216, 272 and 256px, and the kind's 249.6px at 1.3), in the pinned face, in en, ja and tc at 1 and 1.3: with each segment checked in turn, the group inside its row, every segment's words whole and the checked label at weight 600, through `expectGroupHeldToRow` (`core/services/testing/toggle-row.ts`) ([ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)) |
| cases in `category-manager.component.spec.ts`, *a row's words whole, the manager 256px wide as at a 320px window under the phone rule*, and in `settings.component.spec.ts`, *a panel's body under the phone rule* | the category manager's names in a 256px manager, with the fonts pinned: every word of every default name on one line unless the word alone is wider than the column, in en, ja and tc at 1 and 1.3, the badge's word likewise, the row's 8px padding and 6px gap under the phone query, and the name's column at 112px or more (122px at text size 1 and 116px at 1.3, where the old 12px spacing gave 96 and 90); and a Settings panel's body at 12px a side on a phone ([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)) |
| `financial-summary.component.spec.ts`, *the three totals at the strip's own width (real stat cards)* | G2 by the strip's own width: the three totals in one column below 712px and one row from 712px, never two and one, at 280, 552, 711, 712, 720 and 1000px, and at 712px and 1.3 every figure, label and comparison line inside its card ([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)) |
| cases in `goal-progress-card.component.spec.ts`, *at the 280px the Goals tab gives a card in a 320px window, at the largest text* | a goal's saved amount, target and percentage on the card: with figures written as the tc locale writes US dollars (`US$…`), up to the millions, at text size 1.3, the line holds its figures, each on one line inside it, and the percentage ends its line. The line could not wrap, and the percentage stood past the card ([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md#what-the-browser-run-moved)) |
| cases in `goal-progress-card.component.spec.ts`, *GoalProgressCardComponent, its header at the largest text, each date as the language writes it*, and in `goal-form.component.spec.ts`, *its purchase list's header, as the dialog gives it at a phone and at a desktop* | a goal's date on one line, clear of *Edit* and *Delete*, beside them where it fits and under the name where it does not; and *Purchase list* 8px from *Add item* or on a line of its own, inside the row; each at text size 1.3 in en, ja and tc ([ADR 0284](ADR/0284-five-small-holds.md)) |
| cases in `transaction-filters.component.spec.ts`, *the quick filters' row ends at Custom (real template)*, and in `period-selector.component.spec.ts`, *the calendar button's row, which ends at what it draws last (real template)* | each row's scroll ending at the last control it draws, and the filter panel's own From and To calendars still opening under their fields ([ADR 0284](ADR/0284-five-small-holds.md)) |
| cases in `budget-form.component.spec.ts` and `goal-form.component.spec.ts` for the amount row and the checklist item row | a field's resting label whole beside another field in a phone's dialog: the amount over the currency at the row a 320px window gives, at text sizes 1 and 1.3 in en, ja and tc, and side by side at a 375px window's row and at the desktop width; the item's name over its amount and delete button at 320px and 1.3, on one line at text size 1; every label's `scrollWidth` within its `clientWidth`, the rule being `stacking` in `src/theme/_amount-row.scss` ([layout.md](layout.md#two-fields-in-one-row), [ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md#two-fields-in-one-row-of-a-dialog)) |
| `expectStandsAtShellEdge` (`core/services/testing/page-frame.ts`) in the specs of Settings, About, search history, import history, `/ai`, budgets, the data hub, the household and Smart Import, and a case in `reports.component.spec.ts` | a page's outer wrapper at the shell's left edge, padding nothing inline, capped at the 800px reading column or not at all, so no page narrows its content inside the shell's gutter ([layout.md](layout.md#the-shells-frame), [ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)) |
| the `no-restricted-syntax` selector for a dialog's width in `eslint.config.js`, its copy in `scripts/check-lint-guards.mjs`, *the dialog size variables* in `theme-aliases.spec.ts`, and `dialog.config.spec.ts` | every dialog sized from one config, so none runs past a phone's edge beside one with a gutter: no `width`, `maxWidth` or `minWidth` in the literal a `.open(…)` call is given (`npm run lint`, self-tested by `npm run lint-guards:check`), each named size declared as its cap less a 16px gutter and as the window's width under the phone query, and a named size replacing the default width but never the max width ([layout.md](layout.md#dialogs), [ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)) |
| `shared/layout/sidebar/sidebar.overflow.spec.ts`, `shared/layout/header/header.overflow.spec.ts` | the drawer never scrolls sideways to reach a nav row; the header avatar falls back to its placeholder on a load failure and recovers when the URL changes (the settings card's own case is in `settings.component.spec.ts`) |
| `features/settings/ai-settings-page/ai-settings-page.overflow.spec.ts` | the longest catalog model name wraps in the select trigger instead of ellipsizing, at both font scales. And, under *overflow guard: the AI settings Recommended chip beside the provider's title*, the *Recommended* chip off the avatar, the title and the status at 320px in en, ja and tc, at the end of the title row and inside the header's padding where the two fit, and each provider's title beside its avatar at 320px, Gemini's at the largest text size too; and each provider's avatar at the top of its header, at the header's padding and at or above its title's top, at 320px in en at text sizes 1 and 1.3 (G6) |
| cases in `transaction-filters.component.spec.ts`, *a compact field's label* and *a select's label in a narrow compact field* | the filter grid's labels as rendered: an empty compact field's resting label within 2px of its 40px box's centre, with a floated one on the top edge; and, in a 108px select with the fonts pinned, a floated *Category* and *Currency* drawn whole while a resting label keeps the arrow's 60px |
| cases in `data-management.component.spec.ts`, *a Material button whose label wraps* and *the Smart Import actions at phone width*, in `ai-settings-page.overflow.spec.ts`, *the AI settings card actions at phone width*, in `about.component.spec.ts`, *the donate button*, and in `camera-capture.component.spec.ts`, *keeps Take photo at Material's 40 px* | the button net as rendered, with the fonts pinned: in a 90px row, a wrapped label's ink inside a button that grew from 40px to hold it, in each of Material's five text-label appearances with and without an icon, and at least 4px inside its edge wherever the net's padding applies; a one-line label's button at exactly 40px at the default scale and at 1.3; in an open expansion panel at 1.15 and 1.3, a one-line outlined button at exactly 40px and one styled as the duplicate warning's at exactly 34px; the About page's donate button and the camera's *Take photo* at 40px at the default scale and at 1.3; an icon button and both FABs left to Material's sizing. And the three action rows the browser run found squeezing, in English: the Smart Import card's in its 261px row at 375px, and a provider card's and the Offline Queue card's at 320px, each label on one line inside its row, with each pair side by side where its row holds it and, once it wraps, stacked with the two 48px touch targets apart. Whether the 280px card a 320px phone gives holds a pair is the face's to say (Verdana wraps *Get API Key* and *Test Key*; DejaVu Sans, the Linux runner's, does not), so where a pair shares a line the case narrows the page until it wraps |
| cases in `chart-data-table.component.spec.ts`, *in a 240px host at text size 1.3 …, fits or wraps the button's words without cutting them, and scrolls a wide table inside its region, not the page* and *at text size 1.3 …, grows the button with its words once a narrowing host makes them wrap, cutting none* | the *Show as table* button under Forecast's and Spending Analysis's charts, in en, ja and tc: its words whole on one line or wrapped, the label inside the button, nothing cut below or at the side, at least 40px tall and taller than on one line once a narrowing host makes it wrap; and an open table wider than its host scrolling inside its `20rem` scroll region while the document does not scroll sideways ([ADR 0249](ADR/0249-a-chart-has-a-name-a-table-of-its-points-and-a-second-cue-for-each-series.md)) |
| cases in `transaction-list.component.spec.ts`, `budget-progress-card.component.spec.ts`, `import-history.component.spec.ts`, `transactions.component.spec.ts` | the 40px targets — the note button, the receipt icon and the row actions trigger reaching it through the overhang while their glyph boxes stay 32px and unsized, the phone subtitle's inline **Retry** and **Calculate totals** reaching it the same way while their boxes stay the text's, and the budget card's menu trigger reaching it by its own box — plus the desktop table fitting its floor width without a sideways scrollbar, and an attachment id and an error message carrying a URL wrapping inside their cards |
| cases in `camera-capture.component.spec.ts`, *keeps its content inside a 500px dialog's 452px content box* and *sets no min-width on the container at any width* | the camera dialog's body in a 452px box, the content box of its 500px dialog, with the fonts pinned and the scan badge showing: with no photo and with four, the container no wider than the box, no element ending past its right edge and no sideways scroll; and, since Karma's window is 756px and the 768px query never applies, the container's rules read from the stylesheet, none of them setting a min-width |
| cases in `transaction-form.component.spec.ts`, *keeps the toggle group and the checked segment's label where they stood when the type flag appears*, in the 500px dialog and at a 375px phone | the form's income/expense toggle with the fonts pinned, in the 500px dialog's column (24px padding) and in a 375px phone's dialog, the window's 375px (the form's own 16px phone padding, with no scrollbar, so a 343px column): the group at its 320px cap, and the group and the checked segment's label at the same left edge and width before and after the scan's type flag appears, with the flag drawn inside the group. The flag takes the trend icon's 24px box in the checked segment rather than standing beside the group, which filled the real dialog's 316px column at 375px when the dialog was 356px wide, its content 348px beside the 8px scrollbar the spec's column does not draw (journey 104), and left no room for it. Karma's window is 756px, so the phone case sets the column and the padding inline; the dialog itself at 375px is journey 104's to measure |
| cases in `import-history.component.spec.ts`, *keeps every tile of a record with photo counters inside the card at 343px* | an Import History card at 343px, #451's narrowest reported width, with the fonts pinned and every label its key, an unbroken run: a record carrying duplicates and both photo counters draws six tiles, the card does not scroll sideways, and every tile, its caption and its figure stay inside the card and the tile. The caption breaks anywhere (`overflow-wrap: anywhere`) and is centred over its figure. The two type tiles are not in this case; journey 107 reads every tile at 375px |
| cases in `import-history.component.spec.ts`, *a record's actions as the card narrows at the largest text size (real template)* and *a record's signed totals as the card narrows at the largest text size (real template)* | an Import History card at text size 1.3 with the fonts pinned, in en, ja and tc, narrowed step by step: the action row wraps (`flex-wrap: wrap` and an 8px `row-gap` on `mat-card-actions`), so *Delete* moves to a row of its own once the pair no longer fits, its label on one line and both actions inside the card, where the unwrapped row squeezed the two-character 削除 to one character a line; and each signed total, which cannot break after its sign, carries `appFitText` over `white-space: nowrap` with `min-width: 0` on its `.stat` box, and stays on one line inside the box at every width above the directive's 12px floor ([ADR 0230](ADR/0230-a-sides-figure-carries-its-sign-joined-and-a-zero-carries-none.md), [ADR 0232](ADR/0232-a-japanese-heading-or-label-leaves-no-character-alone-on-a-line.md)) |
| cases in `file-dropzone.component.spec.ts`, *at a phone's width*, and *gives the drag handle, the menu button and remove a 40px box each, tapped across it and clear of one another, at 335px, at a 303px floor under it and at 600px* and *lifts a dragged photo in its own two-line row, on the pointer and on the up-and-down axis* under *the pointer over the upload area* | the upload area's rows in a 335px zone, the width a 375px page leaves, with the fonts pinned; the control boxes are read at 303px too. 303px is the zone the wizard left at 375px beside an 8px scrollbar while it kept a 16px gutter of its own; it keeps none now, so a 375px page leaves the zone 335px beside the scrollbar, and 303 is a floor 32px under it. At that width, before a multi-image row took two lines, its one line lent the name 51px beside the old 26px handle, and the name broke over four lines. The rows answer the list's own width, so the cases narrow the dropzone's host: a row of a multi-image pick keeps its name a column of at least 100px on at most two lines, its size and type inside that column, its menu button, remove button and handle clear of the column and inside the row, and its buttons on screen in the order Tab reaches them; a lone photo's row, and a 600px zone's rows, keep their one line. The handle, the menu button and the remove are 40px boxes, each tapped across its box and none reaching over another, at 303px and at 600px. The rule is a container query on the list (`container: file-list / inline-size`), which below a 400px list puts the menu button and the remove button on a second line under the name, the handle beside the name, so the narrow host reaches it, and so does a photo lifted to be moved, which is drawn inside the list (`cdkDragPreviewContainer="parent"`) and keeps its two-line row, its own `overflow: visible` read with CDK's reset layer taken out, since that reset is CDK's internal and may change in any release ([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md#the-lifted-row-sets-its-own-overflow)); the 480px viewport query that trims the row's padding and preview does not, so the case measures the harder row: at 303px a 113px column, where the same zone on a phone, its row's padding and preview trimmed, gave 129px. The arithmetic: a row of a multi-image pick holds four controls beside its name, the preview (48px, 40 at a phone's width), the menu button (40, where the two arrows it replaced took 28), remove (40) and the handle (40), with four 12px gaps between five items, 216px in all and 208 on a phone. In a 259px list, the one the old 303px zone held, its content was 233px, which on one line would leave the name 25px. Below a 400px list, where one line would leave the name under 150px, the menu button and remove take a second line under the name and the handle, and remove goes after the menu button, not beside the name, because Tab reaches it after that: the handle takes no focus, so the buttons read on screen in the order Tab reaches them. A WebView with no container queries would skip the block whole and keep the one line, its name 25px wide beside the 40px handle and the 40px menu button: the trade made for targets a finger can hold. No `@supports not (container-type: inline-size)` rule gives such a WebView the 26px handle back, since it would keep a target under the floor there alone; only the size and type's wrap, which sits outside the query, would still hold. The trade was made for iOS 15's WebView, and no iOS 15 WebView is known to run the app (G4's totals line above; [ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md#ios-15), #559) ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)). The line count is read in the pinned face; the browser's PT Sans can take one line where Verdana takes two, while the column's width does not depend on the font ([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md), where the browser run found it) |
| cases in `budget-form.component.spec.ts`, *the period and the start date (real template)*, in `transaction-preview-table.component.spec.ts`, *the split field's hint*, and in `transaction-filters.component.spec.ts` and `transaction-form.component.spec.ts`, *the Tags field's hint* | three squeezes the browser runs found, each read in en, ja and tc with the fonts pinned: the budget dialog's period and start date, which wrap on their row's own room, read live with the host sized as the dialog is and the account's text size on the root, so in a 375px phone's dialog, the window's width, and in the 480px desktop dialog at Large and Extra large, they stack, each as wide as the row with no gap between them, with the start date's label whole and none of it under its calendar button and its hint whole, while the 480px dialog at the default size keeps them side by side and a 560px host at Extra large still stacks them in en, which holds the basis's `rem` term; the review card's split hint on one line inside its 7em input, in a 311px table and a 1280px window's 864px, 311px being the table a phone's page left while the wizard kept a 16px gutter of its own and now a floor 32px under the 343px it leaves (335 beside an 8px scrollbar); and the Tags hint inside the room its input has, in the filter grid at 312px, at 944px and in the narrowest grid that keeps two columns, and in the form at 375px. A placeholder cannot wrap and its input's `scrollWidth` does not count it, so the hints are measured by the shared `placeholderWidthPx` against the room `contentWidthPx` reads (`core/services/testing/placeholder-width.ts`). What no case can read: at the default size in the 480px dialog, en's label meets the calendar button's box, 152.1px of words in PT Sans in the 152px its basis gives them, and Verdana sets it wider, so only a browser's reading holds it, and the third browser run read it, side by side in 1024px and 540px windows, as a 0.1px meet with the button's box, 7.9px clear of its glyph; on a 320px phone at Extra large, en's label stays about 12px under the button even stacked, its field too narrow for it; and the transaction and recurring forms' `.amount-row` still stacks on a `max-width: 480px` viewport rule that ignores the text size ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md), where the browser runs found them) |
| cases in `transaction-filters.component.spec.ts`, *keeps each 40px suggestion remove and its touch target on its own row, and the panel never scrolls sideways* | the search box's saved and recent searches as rendered, two saved rows and one recent, with the face pinned, in the 712px host a 1024px pane gives (a 686px panel, whose `scrollWidth` the second browser run read as 690) and the 336px host a 375px phone gives: the panel's `scrollWidth` within its `clientWidth`, each row's scroll box within its client box both ways, each remove 40px square, and each remove's `.mat-mdc-button-touch-target` inside its row at the top, the bottom and the end, and clear of the row's apply at the start. Material's 48px touch target, centred on the remove at the panel's end, had scrolled the panel 4px (G4) |
| cases in `transaction-filters.component.spec.ts`, *the save-search box's caption (real template)* and *Clear all at the 40px floor (real template)* | the save box's caption inside its pill, in en, ja and tc at a 336px host, the width a 375px phone gives: the caption whole, wrapping rather than cut (`overflow-wrap: anywhere`), and Save and Cancel 40 × 40 inside the pill. The caption makes the pill 60px tall where it was 48: 8px of padding, an 18px caption, a 2px gap and a 24px box; at that host it is 312 × 60, and the browser run read it 256 × 60 at a 280px host with the caption whole ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)). And *Clear all* a 40px target on one line, its focus outline inside the clipping container, in each language |
| cases in `goal-progress-card.component.spec.ts`, *at 248px, 32px under the card the Goals tab gives in a 320px window*, and in `goals.component.spec.ts`, *GoalsComponent, its grid at a phone width* and *GoalsComponent, its header at a phone width* | the goal card at 248px, what a 320px phone left it before the page stood at the shell's edge and 32px under the 280px it leaves it now: *Edit* and *Delete* each a 40px target with the touch spans round them clear of each other, their focus indicators drawn whole inside them in every palette, and *View Transactions* and *Contribute* whole on the card, each label on one line, in en, ja and tc; the goals grid keeping every card, and every control on it, inside a 248px tab (G2); and the tab's header at that 248px, in en, ja and tc at text sizes 1 and 1.3 with the face pinned: *Add Goal* at Material's 40px, its label on one line and inside the tab. The header wraps (`flex-wrap: wrap` on `.goals-header`), so there the hint takes a line of its own and *Add Goal* the next, at its start; unwrapped, the hint and *Add Goal* shrank side by side and the label broke a word a line in en and a character a line in ja. At 640px the two still share one line, *Add Goal* at its end |
| cases in `recent-transactions.component.spec.ts` and `upcoming-bills.component.spec.ts`, *gives View All a 40px target, clear of the menu beside it, its focus outline inside the card*, and in `header.component.spec.ts`, *gives the hint's dismiss a 40px target inside the toolbar, its focus indicator whole in every palette* | the targets the audit found under the floor on the dashboard and in the header, each at 40px, clear of its neighbour's touch span and with its focus mark inside what clips it |
| cases in `data-hub.component.spec.ts`, *DataHubComponent, in the words a reader sees* | the Data page's rows at a 320px page in en, ja and tc, the fonts pinned: each row's description given at least half the row and nothing running out of its box; and, at a tablet's page, the count kept at the row's end, level with its middle (G1) |
| cases in `transactions.component.spec.ts`, *the phone's totals line, wrapped* | the phone's period totals: no line starts with a dot at a 320px page or where the first figure fills its line, in en, ja and tc, and an action that starts or ends a line keeps its whole focus outline, the first its tap overhang too. A hit test reads only a point inside the window, so the describe brings its line inside the window first and puts the page back after, and proves it again with 3000px of page above the fixture (G4) |
| cases in `import-wizard.component.spec.ts`, *starts the upload area on a 320 x 568 phone's first screen*, under *what the import can do, over the steps* | the import's first screen on a phone: a 320 by 568 screen leaves 424px under the wizard's top, between the app bar, the page's gutter and the bottom nav, and at a 288px page the upload area and its 40px of padding start within it, in en, ja and tc, with the fonts pinned. The four features over the steps were Material chips, whose set wraps inside its own `.mdc-evolution-chip-set__chips`, so a `flex-wrap: nowrap` on the host never held and en's four stood one 32px row each; they are a list of words now, wrapping as words do, and in the pinned face, Verdana on the Mac, the upload area starts 358px under the wizard's top in en, 330 in ja and 294 in tc, where en's started at 480 and ja's at 434; the runner's DejaVu Sans wraps en's subtitle a line more, so under the wizard's 768px rule the word list stands 16px over the steps, not 24 ([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)) |
| the cases the whole-app audit added, each red before its fix: in `category-breakdown.component.spec.ts`, *a row's header at a phone's width (real template)*, *an open row's four figures at a phone's width (real template)*, *sets the share and the count one under the other, each the grid's width, in a 287px tab (a 375px window) in en at text size 1, where two would fit* and *a row's header and its name, closed in a 232 or 326px tab in each catalog's words and under the rules from 768px, open at the height its name needs and never under 64px (real template, with the real chip)*; in `spending-chart.component.spec.ts`, *keeps every name in whole words beside a six-figure amount in ${where}, a ${width}px row, the amount inside it*; in `category-manager.component.spec.ts`, *gives the name the whole width beside the handle, the tile and the menu, with the badge under it* and *the Default badge in the words of each catalog, as the text size grows*; in `budget-alert-banner.component.spec.ts`, *the message and the actions at a row's width, in the words a reader sees (real template)*; in `import-history.component.spec.ts`, *keeps the time of day and its AM or PM on one line at every card width from a 320px phone to a 430px one, in en*; in `recurring-list.component.spec.ts`, *a row's label, amount and controls at a row's width, in the words and figures a reader sees*; in `insights-tab.component.spec.ts`, *the history panel's header at a panel's width, in each catalog's words*; in `transaction-list.component.spec.ts`, *wraps a tag chip with no room left onto the next line whole, each chip's word on one line, in a 704 px table*; in `transaction-filters.component.spec.ts`, *the fields that share a row with the Tags field's words, each outline its own height (real template)*; and in `accessibility-settings.overflow.spec.ts` and `profile-settings.overflow.spec.ts`, *each option's press target, under the narrow container's rule* and *each option's press target beside a label that wraps, as the Text size group's below it* | the rows its walk found squeezed at 320 and 375px, at text size 1.3 and in ja and tc: a name that wraps beside its share, its badge or its amount rather than running under it or being cut, figures that take a row of their own where two do not fit, a time kept whole beside its AM or PM, and a toggle segment's press target the whole segment beside a neighbour whose words wrap ([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md#what-the-audit-fixed), whose table names each row's fix; the audit's ledger drafts the rest to file) |
| cases in `main-layout.component.spec.ts`, *MainLayoutComponent, its real bottom nav under a notice on a phone*: *keeps a notice that names a long URL, and its Undo, inside a 320px window: the URL breaks where a line ends, and a tap on Undo presses it*, *leaves a short notice in a 320px window as it stood: on one line, as wide as the window less its margins, 8px above the bar*, *declares one cap for a notice's container, the window less Material's two 8px margins, and one floor for its surface off a handset, 344px or that cap where the cap is less*, *caps a long-URL notice at the window less Material's two 8px margins in a window 320px wide, read in a window of that width: the notice and its Undo end inside it* and *lowers the 344px floor of a notice's surface to the window less its margins only in a window under 360px, off a handset, read in windows 340px, 360px and 568px wide* | a notice inside the window: the long word broken, the container no wider than the window less its margins, *Undo* whole and pressed by a tap at its centre, and the floor Material's own from 360px up; the two rules in `vw` read in an inline frame of the window's width, which Karma's 756px window cannot give them ([testing.md](testing.md#a-rule-in-vw-is-read-in-a-window-of-its-own), [ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)) |
| cases in `category-breakdown.component.spec.ts`, in the block *a row's header and its name, …* above, for an open row: *an open row's header is the height its name needs and never under 64px in a ${tabWidth}px tab, in en at text size ${scale}*, *cuts nothing of an open row's wrapped name above its header or below it, in a 232px tab in en at text size 1.3*, *holds an open row's name and its count inside its header and above the share bar, under each name that wraps, in a 232px tab in ${locale} at text size 1.3*, *opening a row whose name wraps leaves its header no shorter than it was closed, in a 232px tab in ${locale} at text size 1.3*, *takes an open header's height from the breakdown's own rule by its weight, not its place: with Material's expanded height written again after it, a wrapped name's open header is still the height the name needs, in a 232px tab in en at text size 1.3* and *keeps an open one-line row at 64px over the closed row's 56px and grows a wrapped name's open header to its lines and 12px above and below them under the rules from 768px, written after the breakdown's own, in a 326px tab in en at text size 1.3* | an open category header as tall as its name needs and never under 64px, nothing of a wrapped name cut, its count above the share bar, in en and ja; the rule winning by weight with Material's written again after it, and the open floor over the 56px from 768px, read through the cascade ([testing.md](testing.md#a-rule-held-through-the-cascade-is-written-again-last), [ADR 0239](ADR/0239-an-expansion-header-grows-with-its-words-open-or-closed.md)) |
| cases in `recurring-list.component.spec.ts`, in the block *a row's label, amount and controls at a row's width, in the words and figures a reader sees* above: *sets the amount and Track as recurring on one line under the name, and nothing on a third, in a 176px row (a 320px window), in ${locale} at text size 1.3*, *stands the chevron at the start of the name's first line, a square 1.25 times the name's size, in a ${rowWidth}px row, in ${locale} at text size ${scale}*, *sets the chevron on the name's line without making that line taller: the details start as far under the block's top with it as without, to a pixel, at text size ${scale}* and *sets a name of one long word whole on the line under the chevron where it fits the column and not the space beside the chevron, in ${locale} at text size ${scale}* | the recurring row with one button on the amount's line: the amount and *Track as recurring* together under the name in a 176px row in en, ja and tc, the chevron at the start of the name's first line and no taller than it, and a long first word whole on the next line ([ADR 0240](ADR/0240-a-recurring-rows-text-opens-its-payments.md)) |
| cases in `confirm-dialog.component.spec.ts`, *ConfirmDialogComponent, opened through MatDialog under the app's options* | a confirm in a phone's pane, opened through the real dialog with the fonts pinned: the account deletion's two long messages in a pane 288 and 320px wide under a 576px cap, what a 640px window leaves a dialog, in en, ja and tc at text sizes 1 and 1.3. The pane is no taller than its cap, and at it where the message must scroll; nothing between the message's container and the pane scrolls; with the message scrolled to its end, its last line is in view and the title and both buttons stand where they stood, inside the pane; and the container is a tab stop and a region named by the title exactly when it scrolls, clean under axe's `scrollable-region-focusable`. Karma's window is 413px tall, so the pane's height is set as its own cap, and its width through the two variables a pane reads its width from (G5, [ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)) |
| `docs/ui-audit/tools/capture-overflow.mjs` | five pages × seven widths × (en, ja, faked insets), run before/after a layout change |

Every row but the harness runs in CI: the unit specs through `test:ci`, the
smoke spec through `npm run smoke`, and the source checks through
`npm run truncation:check` and `npm run grid:check`, and the dialog guard
through `npm run lint` and `npm run lint-guards:check`. The harness needs a dev server and the emulators,
so it is a before/after instrument for UI pull requests, like
`capture-dialogs.mjs`.

**The camera dialog sets no min-width at any width.** Both doors open it at
the `form` size (`quick-add.service.ts`, `transaction-form.component.ts`),
500px from 600px up, which leaves a 452px content box once Material pads the
body 24px a side. The capture container once carried `min-width: 500px` from
768px up, 48px wider than that box: the body scrolled sideways under the
photo controls and the scan badge ran past the dialog's right edge at 1024px
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md),
where the browser run found it). The dialog's own width decides, so the
container keeps its `min-height` and nothing else. On a phone the dialog is
the window's width, as every dialog is ([layout.md](layout.md#dialogs),
[ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)). The 768px query is a viewport query and Karma's
window is 756px, so no rendered spec can apply it: the camera dialog's row in the
table reads the container's rules from the stylesheet instead, and the dialog
at 1024px is what the browser measures.

**The import review at phone width.** The wizard keeps no gutter of its own
at any width: like every page it pads nothing inline, so its gutter is the
shell's alone, 16px on a phone, as on the dashboard
([layout.md](layout.md#the-shells-frame)). A 320px page leaves the review
table 288px and a 375px page 343, 280 and 335 beside an 8px scrollbar. Below
600px, `@media (max-width: 599.98px)` in `import-wizard.component.scss`
trims the 24px a side Material pads each step's content with to 5px and
takes those back with `margin-inline: -5px`: Material's content container
clips (`overflow: hidden`), and the focus indicator drawn round the upload
area while Browse holds keyboard focus, the high-contrast one's 3px outline
at its 2px offset, needs those 5px inside the clip. The margin takes them out
of the shell's padding, so the content keeps the full width. *stands the
stepper at the wizard's edges, the page's gutter being the shell's alone*,
in the wizard spec, holds the stepper to the wizard's width, and
`expectStandsAtShellEdge` holds the wizard to the shell's edge with no inline
padding ([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)). The wizard used to keep 16px inside
the shell's 16px, which left a review card 218px of a 320px page, one row
about 610px tall with every control on a line of its own (the UX audit of
18 November 2026, ADR 0192).

On a phone the review card is a grid: two columns, `40px minmax(0, 1fr)`,
the checkbox beside the top row and every row under it, the import
failure's reason, the extras strip and the notes among them, across the
card's whole content width, with `.card-main` at `display: contents` so its
rows are the grid's items. The rules are one mixin included twice, under
`@media (max-width: 600px)` and under `@container review-table (max-width:
448px)` on `.table-container`, so a table that narrow takes the phone card
whatever the viewport, and the overflow spec above reads it in Karma; 448px
is under the table a 601px viewport leaves (worked out at 456px beside a 17px
scrollbar, read at 465px beside the pane's 8px one), so nothing above 600px
changes. A phone rule therefore costs its bytes twice, and a rule
written in one copy alone fails the spec. The viewport copy keeps the phone
card wherever the old 600px rule stood, every viewport from 481 to 600px
among them, whose table is wider than 448px and which the container copy
alone would put back on the desktop row (worked from the rules, not read);
it was also kept for a WebView with no container queries, iOS 15's, a reason
that waits on #559's floor (G4 above). Journey 126 in [e2e.md](e2e.md)
read it at 320 by 568: columns `40px 166px` as drawn, `40px 182px` with the
pane's scrollbars at no width
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md),
which records what the card still leaves open at that width).

## Using `appFitText`

Put `white-space: nowrap` on the host in the component's stylesheet — the
directive writes no style at all while the value fits, so the nowrap has to
come from the cascade.

```html
<span class="amount" appFitText>{{ formatAmount() }}</span>
```

Lines that must read at one size name a group. Targets under one parent
that name the same group are measured whenever one of them is, and each
takes the ratio of the line that overflows most, so they shrink, and at the
floor wrap, together. The import summary's and Import History's currency
lines do
([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)):

```html
<span class="value" appFitText="lines">{{ line }}</span>
```

It measures in a batched pass rather than during change detection, shares one
`ResizeObserver` across the app, and skips the DOM write entirely in the common
case. Three things have a value measured again: its parent's width moving,
its own text changing, and the root font size moved by `<html>`'s inline
style, which is how the account's text size changes under an open page. A
change of the browser's own default size writes no style there and is not
seen until one of the others happens. Registering a value reads no computed
style, since it runs while the page is first rendered: the root font size is
first read by the first pass
([ADR 0283](ADR/0283-the-currencys-code-goes-where-the-figures-own-symbol-tells-it-apart.md)).
Use it for values that must not break:
amounts, the header wordmark, navigation labels. Do not use it for prose —
prose should wrap.

**A label that cannot fit at the floor gets a shorter word, not a smaller
one.** The bottom bar's labels are already set at 12 px, so the directive has
nothing to scale and wraps. ダッシュボード needs 84 px in Hiragino Sans at
12 px, in either weight, and its tab has at most 80 px: `.nav-item` is
`flex: 1` with an 88 px cap, and a flex item's automatic minimum width is its
content's, so a tab holding a label that does not break grows past its share
up to the cap, less its two 4 px gutters. The bar therefore names the
dashboard with `nav.dashboardShort` (*Dashboard*, ホーム, 儀表板) through an
optional `shortLabelKey` on its nav item, which only the bottom bar reads;
the sidebar, the command palette and the page title keep ダッシュボード.
Dropping the active bold would not have helped, since Hiragino's kana advance
the same at every weight, and the floor is the type scale's last size
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).

The equal columns and the 88px cap hold from a 380px window up. Under it the
bar, a container (`container: bottom-bar / inline-size`), switches at a
content box under 364px (`@container bottom-bar (max-width: 363.98px)`): each
link takes its width from its words (`flex: 0 1 auto`), may shrink below
them, has no cap, and pads 2px a side, so the links share the bar by their
words and shrink together while the directive fits each label. *Add* is
`flex: none`, a 48px circle at every width; at Extra large in English it
had been squeezed to 24 by 48 at 320px
([layout.md](layout.md#the-bottom-bar),
[ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)).

The pill above each label is `1.625rem` tall, so at Extra large it is 48 by
33.8px round a 28.6px glyph where it was 48 by 26px, in a link that stays
52px tall. Read at 320px in Karma with Verdana pinned, a ja or tc link is
then full: the pill, the 2px gap and the 15.6px label take 51.39px of the
52px, 0.3px to spare above the pill and as much under the label. An en
link's label is fitted to 12.0 to 12.14px, and 2.0 to 2.1px stand above and
below. The link is a flex column, so a pill or a label line any taller would
not run past the link but flatten the pill
([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)).
