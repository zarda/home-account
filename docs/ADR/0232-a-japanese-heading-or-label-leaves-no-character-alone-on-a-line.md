# 232. A Japanese heading or label leaves no character alone on a line

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #580

Reference documentation lives in
[../ui-overflow.md](../ui-overflow.md),
[../testing.md](../testing.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

One rule in `src/styles.scss` evens the lines of a Japanese heading or
label, so where one meets the edge of its box no line holds a single
character and no text runs out of the box:

```scss
:is(h1, h2, h3, .mat-mdc-dialog-title, .mat-mdc-menu-item-text, .mdc-button__label, .mdc-tab__text-label):lang(ja) {
  text-wrap-style: balance;
}
```

It is the longhand, `text-wrap-style`, not the shorthand `text-wrap: balance`
the measurement below ran: the shorthand also sets the wrap mode, which
switched `white-space: nowrap` off on every element the rule reached (see
*The longhand, not the shorthand*).

It was chosen by measurement on the three surfaces #580 names, among the
candidates the issue and the plan offered, in Chromium. It does not promise
the issue's *breaks between phrases*, and it has not been read in WebKit, so
this record does not meet #580 in full: the issue stays open on its WebKit
criterion. The finding is draft F17 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

It narrows the page-guard gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the guard now reads `<html lang>` and puts it back, since a language left
behind would carry this rule into the specs that run after it.

## Context

Read in a browser against the emulators at 320px, light, Japanese, text size
1.3 (Settings' *Extra large*): `/import/history`'s `h1` *インポート履歴*
(31.2px, in a 200px box) broke as *インポート履* / *歴*; the feedback
dialog's title *フィードバックを送る* (31.2px, 192px wide) as *フィードバッ* /
*クを送る*, inside the loanword; and the bottom nav Add menu's
*レシートをスキャン* as *レシートをスキャ* / *ン*, 163px wide and 52px tall in
a 223px panel.

No stylesheet under `src` set `word-break` or `line-break`, and none had a
`:lang(ja)` rule, so the defaults let a line break between any two kana or
kanji. `TranslationService` sets `<html lang="ja">`, so a `:lang(ja)` rule
matches.

#580 proposed `word-break: auto-phrase` where the engine supports it and a
measured fallback where it does not, read in WebKit as well as Chromium. Its
criteria: at 320px, ja, 1.3 the three labels break between phrases, never
leaving one character alone on a line; en and tc lines are unchanged; the
rule is read in the iOS web view.

Probes on replicas of the three surfaces, made while the plan was written,
showed that `auto-phrase` alone is not the fix: Chromium reads
*インポート履歴* as one phrase, and a phrase longer than its line either
runs out of its box or, with `overflow-wrap: anywhere`, is cut at the
line's end, which leaves today's lone character again. So the rule was
chosen by measuring the real components.

## Decision

### The measurement

A probe spec, run once and not kept, mounted the three real components
under `<html lang="ja">` with the ja catalog, the face pinned to `Verdana,
'DejaVu Sans', sans-serif` (the kana fall back to the system's Japanese
face), at text size 1.3 through `atExtraLarge`, which sets `--app-font-scale`
to 1.3 through `AccessibilityService` and so a 20.8px root:

- **The page title.** `PageHeaderComponent` with `import.history`,
  *インポート履歴* at 31.2px; its host narrowed 4px at a time from 400px.
- **The dialog title.** `DialogHeaderComponent` in a real `MatDialog` under
  `provideAppDialogs()`, with `about.feedback.dialogTitle`,
  *フィードバックを送る* at 26px; narrowed with `updateSize()` 4px at a time
  from 480px, Material's 280px floor lowered through
  `--mat-dialog-container-min-width: 0px` so the narrowing reaches about
  four characters.
- **The Add menu entry.** The real `BottomNavComponent` with its menu open,
  `ai.scanReceipt`, *レシートをスキャン* at 18.2px; the panel's width,
  minimum and maximum narrowed 4px at a time from 320px. Unforced, at 1.3
  the panel is 224px and the entry fits on one line.

Lines were read character by character from `Range` boxes, grouped by line
top. *Out* is any character box past the edges of its element or of the
page, dialog, room before the close button, or menu that holds it. Each run
stopped once the text's box was narrower than about four characters.
`CSS.supports` in Karma's Chrome 158 was true for `text-wrap: balance`,
`text-wrap-style: balance`, `text-wrap: pretty`, `word-break: auto-phrase`
and `overflow-wrap: anywhere`.

The readings, in Chrome 158 headless on the development Mac, lang ja, text
size 1.3. Widths are the knob narrowed: the page host, the dialog's width or
the menu panel's. *Lone* is a line of exactly one character; *out* is a
character outside its box; line shapes are written with `/` between lines,
at representative widths.

| Candidate | Surface | Lone at (px) | Out at (px) | Lines at representative widths |
|---|---|---|---|---|
| D: no rule (before) | page | 216–188, 124–96 | none | 216: インポート履/歴; 184: インポート/履歴; 124: インポ/ート履/歴 |
| D | dialog | 352–332, 196 | none | 352: フィードバックを送/る; 300: フィードバック/を送る; 196: フィー/ドバッ/クを送/る |
| D | menu | 220–208, 148–136 | none | 220: レシートをスキャ/ン; 168: レシートを/スキャン; 148: レシート/をスキャ/ン |
| **A: `text-wrap: balance`** | page | none | none | 216: インポ/ート履歴; 124: イン/ポート/履歴 |
| A | dialog | none | none | 352: フィードバ/ックを送る; 224: フィード/バック/を送る; 196: フィ/ード/バック/を送る |
| A | menu | none | none | 220: レシート/をスキャン; 148: レシー/トをス/キャン |
| P: `text-wrap: pretty` | page | none | none | 216: インポート/履歴; 152: インポー/ト履歴; 124: イン/ポート/履歴 |
| P | dialog | none | none | 352: フィードバックを/送る; 276: フィードバッ/クを送る; 196: フィー/ドバッ/クを/送る |
| P | menu | none | none | 220: レシートをスキ/ャン; 148: レシー/トをスキ/ャン |
| B: `word-break: auto-phrase; overflow-wrap: anywhere` | page | 216–188, 124–96 | none | 216: インポート履/歴; 124: インポ/ート履/歴 (as D: the whole title is one phrase, so `anywhere` cuts it at the line's end) |
| B | dialog | none | none | 352: フィードバックを/送る; 300: フィードバック/を送る; 196: フィー/ドバッ/クを/送る |
| B | menu | 148–136 | none | 220: レシートを/スキャン; 148: レシート/を/スキャン |
| C: B and `text-wrap: balance` | page | 216–188, 124–96 | none | as B |
| C | dialog | none | none | as B |
| C | menu | 148–136 | none | 148: レシート/を/スキャン (as B) |
| E: `auto-phrase` and `balance` | page | none | 216–96 (page host) | インポート履歴 on one line at every width, running out of the page |
| E | dialog | none | 300–196 (title, room before close, dialog; the row scrolls) | 196: フィードバックを/送る, both lines wider than the dialog |
| E | menu | none | 148–80 (entry, menu; the entry scrolls) | レシートを/スキャン held past the menu |
| F: `auto-phrase` alone | all three | none | as E | as E |
| A on the inner span | page, dialog | none | none | as A |
| A on the inner span | menu | 220–208, 148–136 | none | as D: the span is inline, so it holds no lines |

The page title wrapped from 216px down, the dialog title from 352px and the
menu entry from 220px.

Candidate A was measured as the shorthand `text-wrap: balance`. What ships is
the longhand `text-wrap-style: balance`, which balances the lines the same
way: the three surfaces' line holders compute the wrap mode `wrap` either
way, and `phrase-breaks.spec.ts` holds the same three readings under the
longhand.

### The rule

**A, balance**, written as the longhand `text-wrap-style: balance`: one
declaration, and the only candidate besides P with no lone character and
nothing out of its box on all three surfaces at every step.

It sits on the elements that lay out the lines. `text-wrap-style` is inherited:
the page title's text is in a span that is a flex item of the `h1`, and the
dialog title's in an anonymous flex item of `.dialog-header-text` inside the
`h2`, so both take it from the heading. A menu entry's lines belong to
`.mat-mdc-menu-item-text`, a block, and its inner span is inline, so the rule
names the block. Button labels (`.mdc-button__label`) and tab labels
(`.mdc-tab__text-label`) take the same rule. `:lang(ja)` is written on the
element itself and matches through inheritance from `<html lang>`, so en and
zh-Hant are untouched by construction. It carries no `!important`.

### The longhand, not the shorthand

`text-wrap` is a shorthand for `text-wrap-mode` and `text-wrap-style`, and
`white-space` sets `text-wrap-mode` too. So `text-wrap: balance`, the rule as
first written, also set `text-wrap-mode: wrap` on every element it named,
which beat a `white-space: nowrap` the element inherited (Material's
`.mdc-tab` on every tab label; About's welcome, feedback and donate buttons
on their labels) and one set on the element by a less specific rule. In
Japanese only, such a label could wrap where en and tc held one line, and a
fitted heading or label would wrap instead of scaling. Nothing visibly broke
yet; the final review found it before merge, in headless Chrome 158: a
`nowrap` button's label and an `h2` with `white-space: nowrap` computed
`text-wrap-mode: wrap` and `white-space: normal` under `lang="ja"`, and the
`h2` went from one line to five.

`text-wrap-style: balance` evens the lines and leaves the mode alone, so an
element's own `nowrap` stands in Japanese as in the other two languages.
`text-wrap-style` is supported from Chrome 130 and Safari 17.4.

### The page guard and the layout specs

`page-state.ts` reads `<html lang>` into the page's snapshot, names a change
of it, and puts it back, removing the attribute where the snapshot had none.
A language left behind is put back quietly and never fails the run, as a
scroll is: `translation.service.spec.ts` sets the language through the real
`setLocale` and leaves it by nature. The ja cases of
`bottom-nav.overflow.spec.ts`, `period-selector.overflow.spec.ts`,
`header.overflow.spec.ts` and `dialog-header.component.spec.ts` set
`document.documentElement.lang` to `ja` themselves, so they measure under the
rule, and leave putting it back to the guard.

### Where it is held

- **The rule.** `src/app/phrase-breaks.spec.ts`, describe *phrase breaks: a
  Japanese heading or label at text size 1.3 (#580)*, on the real
  components with the ja catalog:
  - *leaves no character alone on a line of the page title インポート履歴,
    and keeps it inside its h1 and its page, narrowed step by step*;
  - *leaves no character alone on a line of the dialog title
    フィードバックを送る, and keeps it inside the dialog and clear of the
    close button, narrowed step by step*;
  - *leaves no character alone on a line of the Add menu entry
    レシートをスキャン, and keeps it inside its entry and the menu, narrowed
    step by step*;
  - *evens the lines of each of the three, and leaves the wrap mode and
    word-break as they were*, which reads `text-wrap-mode` `wrap`,
    `text-wrap-style` `balance` and `word-break` `normal` off the three line
    holders;
  - *leaves a label's own white-space: nowrap standing, so a raised button's
    label and a tab label keep one line as they narrow*: a raised button with
    its own `nowrap`, as About's are, and a real Material tab, each label
    computing `text-wrap-mode` `nowrap` with `text-wrap-style` `balance`,
    and on one line at every step down to four characters. Under the
    shorthand both labels computed `wrap` and broke into two to ten lines.

  Each narrowing case starts from a width it holds to one line, runs 4px at
  a time down to a text box under four characters of its own size, and
  requires that the text did take more than one line before that floor. No
  pixel width or break position is asserted.
- **en and tc.** The same file, *phrase breaks: the rule stays out of en*
  and *… of zh-Hant*: *leaves the default text-wrap-mode, text-wrap-style and
  word-break on the page title, the dialog title and the Add menu entry*,
  `wrap`, `auto` and `normal`, under each language's own `lang` and catalog.
- **The guard.** `page-state.spec.ts`, *names a language left on <html>,
  and puts it back as found, unset included*.

## What was rejected

- **B, `word-break: auto-phrase` with `overflow-wrap: anywhere`, and C, B
  with `balance`.** Both leave 歴 alone under the page title (216–188 and
  124–96px) and を alone in the menu (148–136px). Chromium reads
  *インポート履歴* as one phrase, so `anywhere` cuts it at the line's end.
- **E, `auto-phrase` with `balance`, and F, `auto-phrase` alone.** Without
  `anywhere` the phrase does not break, and the text runs out of all three
  boxes; in the dialog it runs under the close button.
- **P, `text-wrap: pretty`.** It passed every step too, and at some widths
  breaks nearer a phrase (*インポート* / *履歴*, *フィードバックを* / *送る*).
  Balance evens every line where pretty looks after the last one only, and
  balance was the plan's expectation; the swap is one word if a later
  reading prefers pretty.
- **`balance` on the menu entry's inner span.** The span is inline and holds
  no lines, so the menu read as with no rule.

## Consequences

- At text size 1.3 the three labels of the issue keep at least two
  characters on every line and stay inside their boxes, at every width down
  to about four characters.
- Every Japanese `h1`, `h2`, `h3`, dialog title, menu entry, button label and
  tab label now evens its lines. A label that wrapped into one long line and
  one short now wraps into two lines of near equal length, so a wrapped
  label can read differently from before even where no character was
  alone.
- An element's own `white-space: nowrap`, set on it or inherited, stands in
  Japanese as in en and tc: the rule changes how lines are balanced, never
  whether an element wraps.
- A spec that leaves `<html lang>` changed is named and put back; a Japanese
  layout case sets `lang` itself, or it measures without the rule.
- [Journey 164](../e2e.md#164-japanese-lines) reads the three labels and a
  probe over every route's headings, menu entries and buttons in a browser.

## Departures from the issue and the plan

- **Breaks between phrases are not promised.** The issue's first criterion
  asks for them. Balance evens the lines and can break inside a phrase or a
  loanword where no phrase boundary fits: *インポ* / *ート履歴*,
  *フィードバ* / *ックを送る*. What is held everywhere is no character alone
  on a line and no text outside its box.
- **Balance (`text-wrap-style: balance`), not `word-break: auto-phrase`.** The issue's
  proposed fix measured worse than no rule on the page title and the menu
  (B, C) or ran out of every box (E, F).
- **The rule has not been read in WebKit.** The issue's third criterion is
  that the rule is read in the iOS web view, and the plan read it on Mobile
  Safari in the iPhone simulator against the emulators. That run was not
  made in this wave, so the criterion is not met by this record and #580
  is not closed by it.
- **Wider than the three labels.** The selector reaches `h2`, `h3`, button
  labels and tab labels as well as the three surfaces measured.

## What the browser runs found

Two readings on 2026-12-11 in the desktop browser pane against the
emulators ([journey 164](../e2e.md#164-japanese-lines)), in Chromium, in ja
at 320px and text size 1.3, the root font 20.8px, both under the shorthand
`text-wrap: balance` as first written. `/import/history`'s `h1`
*インポート履歴* stood on one line, 218px, computing `text-wrap: balance`;
the Add menu read *手動で追加* and *写真をインポート* on one line each and
*レシート* / *をスキャン* on two, none past the menu's edge; the feedback
dialog's title read *フィードバ* / *ックを送る*, its text ending at 194px
and the close button starting at 264px, with *キャンセル* and *送信* on one
line each. On the same page en and tc computed `wrap`. A probe over
thirteen routes, reading every visible `h1`, `h2`, `h3`, dialog title,
menu item, button label and tab label by its rendered lines, found no line
of one character and nothing outside its box but one; the second reading's
probe, over twelve routes, found none.

**F1.** The probe's one finding was on Import History: a record with
several transactions had its action row (278px) squeeze *24件の取引を表示*
to two lines and the *削除* button to 85px, its label 25px wide, so a
two-character label broke between its characters, *削* over *除*. The
squeezed row broke it, not the lack of a rule: tc, which has no rule, read
the same, *刪* over *除*, and en set *View transactions (24)* on three
lines beside *Delete*. The row never wrapped. `4a24cec5` and `158d58bf`
let it wrap: read again, each label stood on one line, *削除* on a row of
its own (191 to 287), in en, ja and tc.

Journey 164 was read again after the swap to the longhand (`ace6a5d0`), the
same day, at 320px in Japanese at text size 1.3. The probe over the twelve
routes found no line of one character, no text outside its box, no `nowrap`
label on two lines and no sideways scroll. About's three `nowrap` buttons
each held one line inside their button (*ようこそ画面を見る* 91 to 255,
*フィードバックを送る* 82 to 264 and *寄付する* 131 to 215, of a button from 40
to 272), and the two `nowrap` labels each on Budgets and Reports held one.
A heading computed `text-wrap-style` `balance` and `text-wrap-mode` `wrap`,
a button label `balance` and `nowrap`; in en and tc the same two elements
computed `auto` with `wrap` and `auto` with `nowrap`. The feedback dialog's
title read *フィードバ* over *ックを送る*, ending at 187 with the close button
from 243, and the Add menu *手動で追加*, *レシート* over *をスキャン* and
*写真をインポート*: the three surfaces as they read under the shorthand.

Nothing was read in WebKit. The owner chose the desktop browser pane alone
for this wave's run, so no device journey was made, every reading above is
Chromium's, and the issue's WebKit criterion stays unmet.

## Known gaps

- **Not read in WebKit.** The iOS app's web view is WebKit. Every reading
  here is Chromium's; whether WebKit balances these lines, and whether it
  leaves a character alone, is unknown.
- **Measured on three surfaces only.** The rule reaches every Japanese
  heading, dialog title, menu entry, button label and tab label in the app.
  Nothing in the app truncates, and the fit directive sits on figures, not
  on these elements, so a label the rule reaches is wrapped, never cut or
  scaled, unless it carries its own `white-space: nowrap`, which the
  longhand leaves standing. The specs measure no label beyond the three; the browser run's
  probe read every route's in Chromium, at one width and one text size.
- **Button toggles are outside the selector.** A toggle group's labels
  (`.mat-button-toggle-label-content`) keep the default wrap.
- **The CI runner's Japanese face differs.** The cases narrow until the text
  wraps rather than at fixed widths, and balance should hold in a narrower
  face, but the first CI run is the reading of it.
- **The narrowings go past what the app does.** The dialog case lowers
  Material's 280px floor and the menu case forces the panel's width, which
  is sized to its content and fits at 1.3 today, to reach the four-character
  floor.
