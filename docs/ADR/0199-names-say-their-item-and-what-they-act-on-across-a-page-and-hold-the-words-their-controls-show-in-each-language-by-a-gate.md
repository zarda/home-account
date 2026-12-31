# 199. Names say their item and what they act on across a page, and hold the words their controls show in each language, by a gate

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../household.md](../household.md),
[../testing.md](../testing.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../period-totals.md](../period-totals.md),
[../import-fields.md](../import-fields.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

#557 gathered what
[0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)
and
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)
left under their Known gaps. This record takes its names: the household's six
buttons, named by what they do and described by their item; an exemption in
`icon-labels:check` that let them pass; siblings named by their own text, and
pairs across the templates of one page, that no rule read; no gate holding a
name to the words its control shows; a set of shapes the gate read wrongly or
not at all; two switches whose names nothing held; and names no run had read
in the app. It names the six buttons by their item and the words each shows
and deletes the exemption; renames the controls the ninth rule, reading text
and pages, found sharing a name; adds an eleventh rule that reads both sides
of a name from the catalogs and holds one to the other in en, ja and tc;
teaches the gate ten readings that change no page; and pins lint's ban on a
structural `*ngIf`.

Closes nine gaps of
[0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md):
the bound `aria-describedby` that exempted a text-named control, the constant
bound so, text of more than one interpolation, label in name held per
component alone, the sixth rule's two blind spots it carried, grouped cases
with no body, a label null in some states, a switch's name held to no words,
and the thumbnail's tooltip key.

Closes four gaps of
[0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md):
no rule reading siblings named by their own text, the ninth rule reading one
template, no gate reading label in name, and the app smoke unable to tell the
filters' two calendars apart.

Closes a gap of
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)
as well, the sixth rule's remaining blind spots: a key two switches on one
item each reach, and a label wrapped whole in parentheses.

Narrows one more of 0192's, *What it cannot read* under the branch reading,
and two of 0196's, what the ninth and the tenth rules cannot see. Two of
0192's become rules rather than gaps: what fills a slot is the component
spec's to judge, and `@default never;` is how a switch says its cases cover
every value.

Building it met more names of this kind that this record leaves open, each
under Known gaps: four fields stamped once per item and named by a bare
`<mat-label>`, three review-card buttons whose names carry no item in some
states, and two household pairs that read alike.

## Context

**The household's six buttons.** *Remove*, *Try again* and *Revoke* on the
members, *Add contribution* on a goal, and *Accept* and *Decline* on a
received invite each sit in an `@for`, show one bare key and carry no
`aria-label`. Each bound `[attr.aria-describedby]` to its item instead, and
the sixth rule's text pass skipped any control whose `aria-describedby` was
bound, a constant among them. 0192 recorded that exemption as a gap, not a
pattern: a description is read after the name, after a pause or not at all,
so six copies of *Remove* read alike. The survey ran the gate with the
exemption removed and found exactly these six.

**Siblings named by their text, and pages.** 0196's ninth rule read two
controls of one template named by a bare key in their `aria-label` and left
out a control named by its own text, on the reasoning that a sighted user sees
the same words. It also read each template alone. Reading text-named controls
raised a pair the issue does not list: the import wizard's icon-only header
*Back*, named `common.back`, beside each step's text-named *Back*, and, unless
the steps of one stepper were read as apart, the step Backs against each
other. It also raised two false pairs, the transaction page's *Retry* and
*Calculate totals*, which sit under `@if (!isMobileViewport())` and
`@if (isMobileViewport() && …)` in two containers projected into different
slots, where no `@else` can join them. The issue's own example across
templates, the shared dialog header's *Close* beside a dismiss in the form it
heads, was fixed already by 0196's two dismissals. Reading the components a
page stamps once found a real pair, the dashboard's budget alert and weekly
recap, both closing on `common.close`; with text read too, it found the
totals' *Retry* beside the list's, and four dialogs pairing their header ✕
with a footer *Close*: the note, the receipt viewer, the receipt images and
the receipt limit's inline template.

**Shown words.** A voice user reaches a control by saying the words it shows
(WCAG 2.5.3, Label in Name). Only each component's own `holdsShownWords`
cases held a name to them, in the languages each rendered, so a name added
later, or a catalog edit in one language, could drop them and pass. The
survey ported `holdsShownWords` and read every pair of a label's keys and a
control's shown keys: all held in en, ja and tc, but only with placeholders
read where they stand and with a label that is `null` in some states skipped
there. Paired naively, the camera's process button and the transaction
form's submit failed in every language, since each is named only while a
spinner shows and shows its words in the `@else`. About sixteen names are
built in TypeScript, which no source scan evaluates.

**Shapes the gate misread.** 0192 and 0196 listed them: one interpolation of
text read and no more; a label in outer or doubled parentheses; a key two
switches on one item reach, counted once; grouped `@case`s read as one; a
label `null` in a state read as naming it; a child under a bound
`aria-hidden` read as always speaking; chips and button toggles not read as
controls; a ternary nested in another, a `common.moreActions` trigger and a
field named by its `<mat-label>` not compared; two `@if`s on a signal and its
negation read as rendering together; a role in host metadata and a bound role
not read, and a bound `[multiple]` read as multiple whatever it holds. Most of
them had no instance on the tree: no bare `common.moreActions`, no bound
role, `[multiple]` bound only on an `<input type="file">`, no bare
`<mat-label>` key repeated in a template. Lint already refused a structural
`*ngIf`.

**Switches and the smoke.** The accessibility settings' two switches point
`aria-labelledby` at a span inside their own label, which Material hands to
the `role="switch"` button. No case held the name, and no rule would fail one
pointed at the hint beside it, whose words do not hold *High contrast*. The
app smoke serves no catalog, so both filter calendars read
`datepicker.openCalendarFor`.

**Readers.** No native reader had read 0196's ja and tc words, nobody had
listened to the search box, and no run had read a saved answer's *Refresh* or
*View matching transactions* in the app.

## Decision

### The household's six buttons name their item, and the exemption goes

Each button binds `[attr.aria-label]` to a key with a slot whose sentence holds
the words the button shows:

| Key | en | ja | tc |
|---|---|---|---|
| `household.members.removeNamed` | Remove {{name}} | {{name}}を世帯から削除 | 移除 {{name}} |
| `household.members.purgeRetryNamed` | Try again for {{name}} | {{name}}について再試行 | 針對 {{name}} 再試一次 |
| `household.members.revokeNamed` | Revoke the invite to {{email}} | {{email}}への招待を取り消す | 撤回寄給 {{email}} 的邀請 |
| `household.plans.addContributionTo` | Add contribution to {{name}} | {{name}}に積み立てを追加 | 為「{{name}}」新增存入紀錄 |
| `household.setup.acceptNamed` | Accept the invite to {{name}} | {{name}}への招待を承諾 | 接受「{{name}}」的邀請 |
| `household.setup.declineNamed` | Decline the invite to {{name}} | {{name}}への招待を辞退 | 拒絕「{{name}}」的邀請 |

- **The member's name** comes from `MemberView.name`, filled through
  `memberDisplayName(…, 'inline')`, so a member who gave no name reads the
  catalog's own word mid-sentence (*Remove a member*). The goal's name and
  the household's are slotted as shown; ja writes them bare, tc quotes them
  with 「」 as its household strings do, and a person's name and an address
  stand bare with spaces.
- **The five descriptions that only repeated the item go**, with the three
  ids only they read: the member chip's, and the invitee's address and the
  household's name on an invite. *Try again* keeps its description, the
  status line that says why the purge failed.
- **The exemption goes.** `BOUND_DESCRIBEDBY` and `describedByBound` leave
  `scripts/check-icon-labels.mjs`; no spelling of `aria-describedby` exempts a
  text-named control. The sixth rule's header says *A description names no
  item.* Its self-test holds a bound, an interpolated and a constant
  `aria-describedby` to the rule: *an interpolated literal aria-describedby
  exempts nothing, though each copy points at its own element*, *a bound
  aria-describedby that reads a constant exempts nothing, and points every
  copy at one element*, and the household's Remove as it stood.
- **Held per locale.** The members, plans and setup specs render each button
  through the real catalog in en, ja and tc and hold its name to the words it
  shows and to its item: *names each Remove by its member and the words it
  shows*, *names Try again by its member and the words it shows, still
  described by the line it retries*, *names each Revoke by its invitee and the
  words it shows*, *name each Add contribution by its goal and the words it
  shows* and *names each Accept and Decline by its household and the words
  they show*. In en and tc *Remove*'s name also opens with its shown word, as
  tc's *移除 {{name}}* was worded to; ja puts the verb last. The emulator
  walkthrough, *renders every main page with its landmark and seeded data*,
  reads the held invite's *Revoke* and the goal's *Add contribution* as their
  slotted keys.

### Siblings named by their own text, and pairs across a page

The ninth rule reads controls named by their own text beside those named by
their `aria-label`, and each page together with the components it stamps
once.

- **Text-named controls are read.** A control whose text is bare keys is
  compared as one named by its label, and a hit says where its name comes
  from; its hint asks to keep the words it shows and add what it acts on.
  Self-test: *two text-named siblings, each in an @if of its own, read one
  name*.
- **The steps of one stepper are apart, and so are the tabs of one tab
  group.** Material stamps each step's content into a container of its own
  and binds `inert` to every one but the selected step's, in both
  orientations; MatTabGroup detaches or inerts every body but the selected
  one. A step's or a tab's label sits in the header beside every step and
  takes no arm. Self-test: *Backs in the mat-steps of one stepper or the
  mat-tabs of one tab group are apart*, and the case of *a Back outside the
  stepper beside a step*'s Back, which hits.
- **One expression equal to two strings cannot hold both.** The transaction
  list's three load-error Retries sit under `loadError() === 'prev'`,
  `'initial'` and `'next'`; reading text raised them as a pair. Self-test:
  *one expression strictly equal to two different strings cannot hold both*.
- **Components stamped once on one page are read together** (`reachOnce`): a
  child's controls, recursively, under the arms its stamp sits in, conditions
  compared only within one component, and a pair from two files reported once,
  on the nearest page that stamps both. Self-test: *two children a page stamps
  once, under one bare key, are a pair*.
- **One action offered twice is no pair.** Two same-named controls pass when
  both end in one handler, a child's `closed.emit()` read through its stamp's
  `(closed)="close()"`, or both close the dialog with one result. A handler
  that reads a name the template declares, a second event binding, a route, a
  menu or stepper trigger, a copy, a type other than `button` or a two-way
  binding makes two actions. Self-tests: *a header ✕ and a footer Close that
  end in one handler, or both close the dialog with one result, are one action
  offered twice*, and *two controls under one name that share one handler and
  act apart some other way are a pair*. So the four dialogs keep their two
  ways out under one name.
- **The pairs it found are renamed**, each holding the words it shows where it
  shows any:

  | Key | en | ja | tc |
  |---|---|---|---|
  | `import.backToTransactions` | Back to transactions | 取引履歴に戻る | 返回交易紀錄 |
  | `budget.dismissAlert` | Dismiss budget alerts | 予算アラートを閉じる | 關閉預算提醒 |
  | `recap.dismiss` | Dismiss last week's recap | 先週のサマリーを閉じる | 關閉上週的摘要 |
  | `transactions.retryTotals` | Retry loading totals | 合計の取得を再試行 | 重試取得總計 |
  | `transactions.retryList` | Retry loading transactions | 取引の読み込みを再試行 | 重試載入交易 |

  The wizard's icon-only header Back says where it goes; the four step Backs
  keep `common.back`, the word they show. Both of the totals' Retries, on a
  desktop and on a phone, and the list's first-load Retry still show
  `common.retry`. Per-locale cases hold each pair apart and each Retry to its
  shown word: *names the header Back by where it goes*, *names the dismissal
  by the budget alerts it puts away*, *names the dismissal by the week it puts
  away*, *names Retry by the totals it loads again, holding the word it shows*
  and *names Retry by the list it loads again, holding the word it shows*, each
  apart from the other of its pair; in en and tc a Retry's name opens with
  *Retry*. The walkthrough reads `/import/file`'s header Back as
  `import.backToTransactions`.

Run today over the tree as it stood before this branch, the gate fails
exactly the six household buttons on the sixth rule and twelve controls on the
ninth: the wizard's header Back and its four step Backs, the dashboard's two
dismissals, and the totals' two Retries beside the list's three. Over the tree
now it reads 287 controls rendered once and finds none.

### A name holds the words its control shows, by an eleventh rule

`icon-labels:check` gains `scanLabelInName(source, catalogs)` and
`LABEL_IN_NAME_FROZEN = []`. A control named by catalog keys in an
`aria-label` spelling that reaches it, or by a literal `aria-labelledby`
pointing at catalog keys in its own template, and that shows catalog keys of
its own, holds the words of each key it shows, whole and as words, in the
words of its name's keys, in en, ja and tc, each read on its own.

- **Both sides come from the catalogs.** `catalogLeaf`, `holdsShownWords`,
  `standsApart` and `INTL_LOCALES` are copied into the gate, since
  `check-i18n.mjs` runs its gate when imported. The self-test holds the copy
  to `axe.ts`'s source text with its types taken out, to the table of
  `axe.spec.ts`'s *holds the words a control shows* case, row by row, and to
  `translation.service.ts`'s tags: *the port of holdsShownWords and
  standsApart is axe.ts*'s.
- **What the control shows** is its text as a sighted user reads it: not a
  `mat-icon`'s ligature, nor what a literal `cdk-visually-hidden` or
  `sr-only` class hides, nor what a chip projects into a cell of its own; but
  what an `aria-hidden` element holds, which stands on the screen. A field
  shows its `<mat-label>`, and a placeholder is no words a field shows.
- **Placeholders stand as written**, each read as one word of letters, so a
  name with a slot for its item is read like any other, and one glued to a
  Latin letter splits the word beside it in en.
- **States are paired by their conditions.** A label `null`, `undefined` or
  empty in a state is not read there; ternary branches and the blocks around a
  shown key carry their conditions, and two keys are set side by side unless
  one's condition excludes the other's. A plural is compared by category.
- **The marks at the edges are folded** on both sides: an ellipsis, a colon,
  a stop and their kin, each in full width too, and arrows at either end.
- **An `aria-labelledby` is read where it points**, the words of the elements
  it names joined by a space as a browser joins them, in each way of holding
  the conditions their keys sit under. So a switch pointed at its hint fails:
  *a switch that shows its words and points aria-labelledby at its hint
  fails*.
- **A hit says what the name lacks**, in which language and plural category,
  and asks either for that language's keys to hold the shown words or, for a
  pointer that fails everywhere, to point at the words the control shows.

Self-test: *a name that splits the shown words fails in that locale only*, tc
檢視「x」的交易 beside 檢視交易 where en and ja hold. The tree passes with
nothing frozen: 39 names, 3 of them by a literal `aria-labelledby`, 42 pairs,
each in three languages. Run over the tree as it stood before this branch, the
same rule reads 29 names and 32 pairs; the ten more are the six household
buttons, the three Retries and #554's single-key shortcuts switch.

**Names built in TypeScript** stay their component specs': each of the
review card's description, date, currency, type, place and country buttons,
the spending chart's legend and the transaction form's two type toggles gets a
case per locale that holds each run of words it shows (*a name built in
TypeScript holds the words its control shows*, *names each legend button by
every run it shows, the category, the amount and the share, each held on its
own*, *names each type toggle by the type it shows, its trend or flag glyph no
words, at rest and with the scan doubting the type*). Split, Merge and Remove
were held already. The cases read one walker, `shownRuns` in `axe.ts`.

**The review card's amount button is named with the sign it shows.** It
showed its figure behind a sign, `-` for an expense and `+` for income, and
its name held the figure alone; `signedAmount(row)` reads the house's
`signedAmountText`, as the transactions list's row does, for the figure, the
name and the open field's sign. Case: *names the amount button by
the signed figure it shows, on an expense row and an income row*.

### Readings that change no page

Each of the ten landed with self-test cases red first, the tree's output
unchanged and the freezes empty after it.

- **Nested and parenthesised ternaries of bare keys**, read by one expression
  reader: *a label wrapped whole in parentheses*, *a branch in doubled
  parentheses*, *a nested ternary of three bare keys is bare, nested in either
  branch, piped in each or once, as a label or as text*.
- **An `@if`'s negation is apart from its arm**, and a `!x` conjunct from
  `x`: *apart below a shared arm*. A condition is kept only outside every
  repeat and every `<ng-template>`, where it may read the item or a `let-`
  name.
- **The per-item tally is keyed on the `@for`**, its innermost lifting case
  alone, so a key two switches on one item reach is the sixth rule's: *a
  text-named pair across two switches* on the `@for`'s own item still
  repeats.
- **Grouped `@case`s and a bodiless `@default`** are read as Angular groups
  them: *grouped cases ending in @default complete the switch, and so does a
  bodiless @default before a case*, and *@case (a) @default on the item still
  repeats*.
- **A child under a bound `aria-hidden`** names its control only in the states
  that show it, and two siblings hidden in turn name it in every state: *text
  in two elements hidden in turn names the toggle in every state*, *a bound
  aria-hidden around an icon alone leaves the control nameless in every
  state*.
- **A label `null` in a state is absent there**, and the control must render
  words there: *a label that is null, undefined or empty in either branch of
  its ternary, bound or interpolated, is absent in that state*; the camera's
  and the form's real shapes pass (*a label null while its condition is false
  beside an @if on that condition whose @else holds words*). A slider's thumb
  and a single-choice group read the same way, nameless where the label is
  null: *a thumb and a group whose label is null in one state are nameless
  then*.
- **Several bare keys, literal words and a constant `alt`** are one control's
  text: *two bare keys side by side*, *a bare key beside literal words*, *bare
  keys in an @if and its @else*, *a bare key beside an <img> with a literal or
  bare-key alt*.
- **Button toggles and chips are controls**, a chip named by its `aria-label`
  input alone, and `mat-basic-chip-option` and `mat-basic-chip-row` read as
  the chips they are: *an icon-only button toggle is unnamed, and so is one
  named only by [attr.aria-label], which lands on its host*, *an @for of
  button toggles, chip options or chip rows, each showing one bare key, is
  reported at each opening tag*.
- **A once-rendered `common.moreActions` trigger and a field's bare
  `<mat-label>`** are compared with their siblings: *two once-rendered
  common.moreActions triggers that show together*, *two fields under one bare
  mat-label key that show together, each reported at its label*.
- **A role in host metadata is read, a bound role is refused, and a bound
  `[multiple]` needs a name**: *a host role="radiogroup" with no name*,
  *[attr.role]="radiogroup" on a div is refused*, *a toggle group whose
  [multiple] is bound to an expression may be single, so with no name it
  hits*.

**Lint's ban on `*ngIf` is pinned.** `scripts/check-lint-guards.mjs` fails
unless `@angular-eslint/template/prefer-control-flow` resolves to `error` for
two representative templates, and its case *a structural \*ngIf in a
template* fails the ban once.

**Rules and limits, not gaps**, each pinned by a case retitled to say so: a
key whose slot is a count passes, since what fills a slot is the component
spec's (*a key whose slot is a count passes*); `@default never;` says a
switch's cases cover every value (*an @switch with no @default renders no
words for any other value*); a title is no name (*a title is no name here, by
design: a control named by one alone fails*); an element under a `*ngIf` is
read as always rendering because lint refuses one (*an element under a
structural \*ngIf is read as rendering always*); a child component a control
holds is read as words, and axe's `button-name` reads what it renders at run
time (*a child component a control holds is read as words, whatever it
renders, a limit*); and names and roles written in TypeScript or at run time
are not read (*a name written imperatively is not read, a limit*, *a role
written imperatively is not read, a limit*).

### Switches, the smoke's calendars and three pins

- **The switches keep their explicit `aria-labelledby`**, which the eleventh
  rule now reads where it points. The accessibility settings' spec renders
  each switch through the real catalog per locale and holds its name to its
  label's words and its description to its hint (*switch by the words its own
  label shows, not by its hint, which reaches it as its description*). The
  walkthrough reads every switch of `app-accessibility-settings`, three now
  with #554's single-key shortcuts.
- **The smoke tells From and To apart** through an echoing `t` in the filter
  grid's step alone: the two toggles read
  `datepicker.openCalendarFor:{"field":"transactions.from"}` and `…to`, then
  the spy is lifted, the catalog version bumped, and both read the bare key
  again, which every later read of the walkthrough expects.
- **The receipt thumbnail's description** is held to the catalog's *View
  image* in en, ja and tc, inside *every image control names its image and its
  transaction*.
- **A saved answer's Refresh** is read on the emulators by the history smoke,
  *renders, reopens, refreshes and deletes a stored answer end to end*, its
  `t` now `echoTranslation`: the name is the echoed label holding the question
  and the date, read through the page's own `DateFormatService`.

### Readers

One list of every new or renamed name, en, ja and tc side by side, each
captured in place in ja and tc, with the twelve single-choice groups' names,
waits for a native reader. What VoiceOver speaks for the search box waits for
a listener: macOS Safari with VoiceOver, or an iPhone, since the simulator has
none. Both stay under Known gaps until they happen.

## What was rejected

- **"Close {{title}}" on every dialog's ✕.** It would rename the shared
  header's close in nineteen dialogs to settle four pairs that are one action
  offered twice; the one-action reading keeps the two ways out alike, and a
  pair that acts twice still fails.
- **Exempting the dialog pair.** An exemption by shape would pass a ✕ and a
  *Close* that do two things; the reading follows the handler.
- **Renaming the four step Backs.** They show *Back*, and any new name must
  hold it; the icon-only header Back, which shows no words, says where it goes
  instead.
- **Names that open with their shown words.** 0196 rejected it for ja, whose
  verb ends the sentence; en and tc cases pin it where it reads naturally.
- **A placeholder as shown words.** en's split field, the notes box in all
  three languages and the search box (but for the folded ellipsis) would fail;
  a placeholder goes when the box holds a value.
- **Placeholders taken out rather than read as words.** Taken out of the
  shown words alone, the import record's View fails in en and tc, its count
  standing in both sentences. Taken out of both, a name could move the slot:
  *Pay {{name}}* would be held by *Pay rent to {{name}}* (*a placeholder is
  words the control shows, held in place*).
- **Axe's `label-content-name-mismatch`.** It is experimental and outside the
  `wcag2a` and `wcag2aa` pass, and forced on it reads a ligature as text.
- **Failing a key whose every slot is a count.** `{ count: item.ids.length }`
  reads the item and still repeats; whether a value tells items apart is the
  component spec's to judge.
- **Leaving a bound role unseen.** A radiogroup behind `[attr.role]` would
  pass the tenth rule unread, and a control's role the eighth; the gate refuses
  it, and nothing binds a role.
- **Dropping the switches' `aria-labelledby`** for Material's own label id. The
  words would not change, and the pointer is now held.
- **Adding the inviter to *Accept* and *Decline*.** The survey asked whether
  to; this wave did not take it up, so two invites from households of one name
  read alike (Known gaps).
  *Taken up on 2026-12-29 by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md).*
- **A general stop at a nested control.** Reading a chip's remove, trailing
  icon and edit cells as no part of the chip is enough; a general stop would
  drop a link inside a checkbox's label, which Material projects into it.

## Consequences

- A screen reader hears each household button with its member, invitee, goal
  or household, and *Try again* with the line that says why it failed. Each
  member's *Remove* reads that member's name.
- `/import/file`'s header reads *Back to transactions* beside a step's *Back*;
  the dashboard's two dismissals and the transactions page's two Retries say
  what they act on.
- `icon-labels:check` holds eleven rules from these commits, and a twelfth
  from ADR 0200's file inputs. Its self-test went from 336 cases to 529 with
  them and passes 554 today. Every freeze list is empty.
- A catalog edit that splits a name's shown words, or spells them otherwise,
  fails `icon-labels:check` in that language: a name repeats the shown key's
  spelling exactly, half-width Latin, spacing beside kana or Han, okurigana
  and apostrophe alike.
- A name that drops its item from the household's buttons, or a pointer moved
  to a hint, fails a per-locale case and the gate.
- Eleven keys enter en, ja and tc; the review card's amount button names the
  signed figure it shows; no visible word changes.
- The run prints a field count the sixth rule does not read: *4 field(s) take
  theirs from a mat-label of bare keys and are not read*.

## What the browser runs found

### Run 1, on 25 November 2026

Journey 125 ([../e2e.md](../e2e.md)) drove this record's parts against the
local emulators, the app served from this branch's checkout on port 4300 with
the bundle naming `demo-home-account` alone, signed in as Alex, at the pane's
own 1024×768, light, text size 1, with the pane hidden throughout. Names were
read from the DOM with journey 121's `nameOf` and `holds` after each flush,
and the language was switched live through the account's preference write
and put back. Real clicks and keys throughout, except where a step is marked
diagnostic-grade.

- **The household, as owner.** The goal's *Add contribution to Holiday*
  (ja *Holidayに積み立てを追加*, tc *為「Holiday」新增存入紀錄*), the second
  member's *Remove Sam Lee* (*Sam Leeを世帯から削除*, *移除 Sam Lee*) and the
  pending invite's *Revoke the invite to* its address each held its shown
  words and its item, 40px tall, with no `aria-describedby`.
- **The received invite**, reached through the switcher's *Start or join
  another household*: *Accept the invite to Trip fund* and *Decline the invite
  to Trip fund* (ja *Trip fundへの招待を承諾* / *…を辞退*, tc
  *接受「Trip fund」的邀請* / *拒絕「Trip fund」的邀請*), each holding its word.
- **Try again (diagnostic-grade).** The page's own household service was made
  to fail the purge, nothing reaching the emulators. After real clicks on
  *Remove* and the confirm's *Remove*, the status line and the error notice
  read the failure, and *Try again for Sam Lee* (*Sam Leeについて再試行*,
  *針對 Sam Lee 再試一次*) held *Try again* and was described by that line.
  The member's document and the household's shared rows read as before over
  REST.
- **The import's two Backs.** The header read *Back to transactions* (ja
  *取引履歴に戻る*, tc *返回交易紀錄*), a 40px icon button; the step Backs,
  inert on the upload step, read *Back* (*戻る*, *返回*) on the review and
  import steps beside it.
- **The dashboard's two dismissals**, with a budget past its threshold and
  last week's recap beside it (the recap switched on over REST and off again
  after): *Dismiss budget alerts* and *Dismiss last week's recap* (ja
  *予算アラートを閉じる* / *先週のサマリーを閉じる*, tc *關閉預算提醒* /
  *關閉上週的摘要*). Neither was pressed.
- **The switches.** High contrast, reduced motion and single-key shortcuts each
  read exactly its label's words through its own `aria-labelledby` (*High
  contrast* / *ハイコントラスト* / *高對比*, *Reduce motion* /
  *モーションを減らす* / *減少動態效果*), each described by its hint.
- **Journey 121's step 5, through *Import 2 Transactions*.** Its two-row CSV
  was processed with no provider, both cards' six names (*Split e2e-121 coffee
  beans into two rows* and its kin) held their words and their row in three
  languages, every control 40px; then real clicks on *Continue 2* and *Import 2
  Transactions* moved to `/transactions` with both rows listed, and the
  emulators held the two rows and a completed record. Step 6's record read
  *View transactions (2) from rows.csv (…)* and *Delete rows.csv (…) from
  import history*, every name holding its words.
- **The filters' calendars**: *Open calendar: From* and *Open calendar: To*
  (ja *カレンダーを開く：開始* / *…：終了*, tc *開啟日曆：從* / *…：至*), each open
  calendar named by its field's label.
- **`/search-history`**, the seed's sum and count answers: *Refresh* named by
  the question and its date, and *View matching transactions* by what it
  computed and its period, or by its period alone for a count, in three
  languages.
- **The renamed Retries (diagnostic-grade)**, their unavailable states held in
  the page: *Retry loading totals* (*合計の取得を再試行*, *重試取得總計*) and
  *Retry loading transactions* (*取引の読み込みを再試行*, *重試載入交易*), each
  holding *Retry*.
- **The twelve single-choice groups**, each read in place: the period
  selector's *Period*, Settings' *Theme* and *Font size*, the category
  manager's *Category type*, the transaction form's, the recurring rule's and
  Reports' Categories *Type*, the goal form's *Goal type*, the contribute
  dialog's *Add or take back*, the forecast's *Forecast period*, the export
  dialog's *Export Format* and the feedback dialog's *Category*, every one
  `radiogroup`, none empty in any language.
- **Captures.** Every new or renamed name was captured in place in ja and tc
  for the native read.

Journey 131 and the re-drive of run 1's fixed steps read the amount button's
name in en as *Edit amount (currently -$15.00)* and *Edit amount (currently
-$4.15)*, holding the signed figure the button showed.

**Journey 121 again, under *When it runs*.** Its trigger, a rule of
`icon-labels:check`, is touched by every commit above. A goal's four actions,
the form's three closes, the AI page's cards (and their labels whole at 320px
in three languages), the filter boxes, the other calendar pairs, the period
chip's clear and the insight cards read as their steps say; the dashboard's
two *View All* did too, with Budget Progress's *Manage*, named by its own
words, now beside them. Its step 1 could not store its six photos: the
audit's seed leaves the account two short of the free tier's limit, the app
keeping its quota as the seed means it to, so the protocol and the seed
disagree.

**Found:** two defects of this record's kinds, neither made by it.

- **A saved answer's row said nothing of what it opens** (journey 125, on
  `/search-history`): the row's button expanded the answer with no
  `aria-expanded`, before or after. It was the audit's row A07 already. Fixed
  by `2b680803` and `42bc4a61`; read again on 25 November: `aria-expanded`
  false, then true with `aria-controls` naming the record after a real Enter,
  then false again, and neither on a filter record, which leaves the page.
- **The receipt manager named a row's thumbnails and buttons by its
  description alone** (journey 121's step 13): the seed's monthly rows of one
  merchant read alike, 199 thumbnails under 37 alts and 647 buttons under 48
  names. Fixed by `748889eb` and `202ff0dd`, the row's day in each name, and
  `1636df67` and `419be61d`, the amount printed as money and named too; read
  again on 25 November: 644 controls, none unnamed and none sharing a name,
  each holding its day and amount. The header ✕ and the footer *Close* both
  read *Close*, one action. Two receipts of one shop, one day and one amount
  are left to the audit's draft F29.

The device runs on the iPhone simulator drove none of this record's parts;
the simulator has no VoiceOver.

### Run 2, on 28 November 2026

Journey 125 drove this record's parts again in the second run's first pass,
at `e34a7112`, from 21:19 to 21:45 UTC on 27 November, on the same venue: the
emulators, the app served from this branch's checkout on port 4300, the
bundle naming `demo-home-account` alone, Alex signed in by his session
record, the pane's own 1024×768, light, text size 1. The pane reported
itself hidden throughout while its page read `visible`. Each step was read
in en, ja, tc and en again, names from the DOM after each flush; steps 3 and
11 are diagnostic-grade, as the journey marks them, and the rest was driven
by real clicks and keys.

- **The household.** *Remove Sam Lee* 98 by 40, *Revoke* 93 by 40 and *Add
  contribution to Holiday* 170 by 40, none with an `aria-describedby`; the
  received invite's *Accept* 88 by 40 and *Decline* 96 by 40.
- **Try again.** The page's household service made to fail the purge
  against a made-up household, one purge asked: *Try again for Sam Lee*
  holding *Try again*, 105 by 40 and described by its line, the error notice
  in the same words; Sam's member document and the ledger's four copies as
  before over REST.
- **The import's Backs, the dismissals and the switches.** The header's back
  40 by 40 with no words, the steps' Backs inert on the upload step; the
  dashboard's two dismissals 40 by 40, named apart in all three languages;
  the three switches named exactly by their labels and described by their
  hints.
- **Journey 121's fifth step, through the import.** Six names a card, each
  holding its words, every control 40px tall; *Successfully imported 2
  transactions*, landing on `/transactions?showAll=true`, and past the rules
  the two rows and a completed record for `rows.csv`. Import history then
  read *View transactions (2) from rows.csv (11/28/2026 5:30 AM)* and
  *Delete rows.csv (11/28/2026 5:30 AM) from import history*.
- **The filters' calendars.** *From* and *To* 40 by 40, each open calendar
  named by its field's label in three languages, its close button following
  a live switch.
- **`/search-history`.** *Refresh* and *View matching transactions* holding
  the seed's dates, 11/28/2026 for the sum and 11/27/2026 for the count;
  `aria-expanded` `'true'` on the open answer and `'false'` on the other, and
  none on the filter record's row.
- **The Retries and the groups.** *Retry loading totals* 64 by 40 and *Retry
  loading transactions* 99 by 40 in English; the twelve single-choice
  groups `radiogroup`, none multiple, every one named in three languages.

**Step 13's captures.** Two names had no capture in the first pass: the
import's summary step's Back in ja and tc, and the calendars' close buttons,
which Material hides from sight until they hold focus. The re-drive at
`85f9a75d` took both. On the summary step, reached by real clicks on a fresh
two-row CSV and left without pressing Import, the live Back is named by its
own words, 返回 and 戻る, 96 by 40, beside the header's
`["返回交易紀錄","",true,40,40]` and `["取引履歴に戻る","",true,40,40]`. Each
close button, focused by one real Tab after a real click on its toggle, read
`["","Close calendar",false,137,40]`, `["","カレンダーを閉じる",false,173,40]`
and `["","關閉日曆",false,104,40]`, and each is captured in its language.

**Journey 121 again, under *When it runs*.** Its steps 1 to 4, 7 to 11 and
13 were driven and held what they prove, step 1 on the rows this seed lets it
store, as before; steps 5, 6 and 12, the filters' calendars of step 10 and
the hand-off of step 11 are 125's and 127's. Two failed as written on words
the branch or the venue had made stale, and now give what was read:
step 7's cards are the venue's data, *Falling (Groceries)*, *Falling
(Restaurants)*, *Month-end spike* and *Weekdays cost more* on these seeds,
no *Payday effect*, each holding its words in three languages; and step 8's
first Japanese *Forget all* reads *記憶したカテゴリをすべて忘れる* since
`b0dc5bbc`. In the re-drive step 10 read the household budget dialog's two
date toggles, ja *カレンダーを開く：開始日* and *カレンダーを開く：終了日（任意）*,
tc *開啟日曆：開始日期* and *開啟日曆：結束日期（選填）*, and the transaction
form's one, `[['Open calendar', '', true, 40, 40]]`.

**Found:** no defect of this record's own controls. Three were met beside
them:

- **Four per-item fields read alike** (journey 132, on Edit Goal for
  *Kitchen renovation*, from 320 to 1440): P5 read `input[text]` *Item*
  shared by 3 and `input[number]` *Amount* shared by 3. It is the first of
  *Known gaps*' *Names in the app*, now drafted for filing as
  [F53](../ui-audit/ledger-2026-11.md#f53-a-goals-checklist-fields-and-a-split-parts-fields-are-named-alike-on-every-row).
- **The category manager's kind toggle read *Total Expenses*** (journey 125):
  a name holding its words, but the wrong words for a choice of kind. Fixed
  by `caebabef`;
  [0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)
  records it.
- **The household switcher keeps its header's content width in ja and tc**
  (journey 125, measured again in the re-drive), a look, not a name: drafted
  for filing as
  [F48](../ui-audit/ledger-2026-11.md#f48-in-japanese-and-chinese-the-household-switcher-is-as-wide-as-its-header-text-not-its-column).

## Departures from the issue

- **The names' ja order.** In ja the shown verb ends a name
  (*合計の取得を再試行*, *{{name}}を世帯から削除*). In en and tc the Retries and
  *Remove* open with it, and their cases pin that; tc's *Remove* reads
  *移除 {{name}}* so the word leads.
- **en's budget dismissal is plural**, *Dismiss budget alerts*: one press puts
  away every alert for the visit.
- **More than the six names.** A removal keeps the member's raw name, and the
  status line, *Try again*'s name and the purged and failed notices read it
  through the catalog when they are said, so a language switch mid-removal no
  longer mixes two languages.
- **The ninth rule reads more than text and pages**: the tabs of one tab group
  beside the steps of one stepper, one expression equal to two strings, and a
  one-action reading narrower than "one handler". It scopes a child's arms by
  its stamp, not its file, so one component stamped twice by a page is read
  as one, a stated limit.
- **A gate rule for the switches as well as their cases.** The issue proposed
  a case per switch; the eleventh rule also reads a literal `aria-labelledby`
  where it points.
- **Placeholders read as one word**, not kept as literal `{{…}}`, and the
  rule reads more than the issue named: a field's `<mat-label>` against its
  control's `aria-label`, the marks at both edges, sight-hiding classes, a
  chip's own cells, and every truth assignment of a pointed element's
  conditions.
- **Beyond label in name**, the review card's amount button took its sign,
  and ten names built in TypeScript that only exact strings pinned are held
  per locale by their specs.
- **The saved answer's names were read in journey 125**, not in a new step of
  journey 121 as the survey proposed; the smoke reads *Refresh* on the
  emulators, and *View matching transactions* only the run reads.
- **The commits landed in the order that keeps the gate green with every
  freeze empty after each**, and the Retry renames' cases sit in the two
  transactions specs as well as their templates.

## Things that only became apparent while building

- **The totals' Retry paired with the list's load-more Retries too.** Their
  text holds `transactions.loadMoreError` beside `common.retry`, a shape the
  survey predated; naming the totals' Retry settled all three pairs.
- **Reading text raised the list's own three Retries**, which only the
  equality reading keeps apart.
- **A pipe binds to the branch it follows.** Angular parses
  `c ? 'a' : 'b' | translate` as a pipe on the last branch, and
  `x | p ? a : b` is a parse error; `??` binds tighter than `&&`. The reader
  follows Angular's parser on each.
- **A condition inside a repeat or a template is no condition.** The recurring
  list stamps its rows template twice, for the declared groups and the detected
  ones, and only the detected rows are `convertible`, so `@if (convertible)`
  and `@if (!convertible)` render at once.
- **`holdsShownWords` uses no segmenter.** `axe.ts` lowers case in the reader's
  locale and reads Unicode property classes; the copy was built from that, not
  from the word segmentation first assumed.
- **MatSelect joins a field label's id before its own `aria-labelledby`**, so a
  field's control named by a pointer is not read by its `<mat-label>`.
- **A doubted type toggle's name holds both type words**, since its flag's
  sentence names income and expense; the cases also read that the name ends
  with the type shown.
- **The amount button dropped its sign**, found when the eleventh rule's
  limits came to list which spec holds each name built in TypeScript; ten of
  those names were pinned to exact echo strings and never held to their words.
- **A nameless member's name was said in one language and kept.** Translated
  once at the removal, it mixed with the next language after a switch.
- **Words are compared as written.** 取消す does not hold 取り消す, nor
  ＡＰＩキー APIキー, nor *Don’t* *Don't*: a translator spells a name's
  shown words as the shown key does.
- **The comment gate's diff could re-align an old comment as new** beside an
  edit to this file's self-test, which cost the ninth rule's commits several
  rounds before the gate learned to count a comment against the base's copy
  (ADR 0198).
- **Four fields stamped once per item read alike**, and the review card's type
  toggle names no item: found on the tree, left under Known gaps.

## Known gaps

### Names in the app

- **Two members who gave no name read alike.** Both read *Remove a member*, and
  after a failed purge *Try again for a member*; members carry no e-mail. A
  word that tells two nameless members apart would close it.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  where two or more members of one list gave no name, each
  reads its place among them, *a member (1)*, on the members list.*
- **Two invites from households of one name read alike** on *Accept* and
  *Decline*, which slot the household's name and nothing else. The inviter in
  the sentence would close it.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  both name the inviter beside the household where the invite carries
  a name.*
- **Four fields stamped once per item are named by a bare `<mat-label>`**: the
  goal form's item rows (`goal.itemName`, `goal.itemAmount`) and the split
  parts' rows (`transactions.splitPartCategory`,
  `transactions.splitPartAmount`) read alike from row to row. The sixth rule
  does not read a per-item field and counts them, failing none. A slotted
  `aria-label` per row, and a sixth-rule reading of such fields, would close
  it; the audit's
  [F53](../ui-audit/ledger-2026-11.md#f53-a-goals-checklist-fields-and-a-split-parts-fields-are-named-alike-on-every-row)
  drafts it, from the goal form as journey 132 read it on 28 November.
  *Closed by
  [0223](0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md):
  each row's fields take a slotted `aria-label` that holds the label's words
  and the row's place, and the sixth rule reads a field named by its
  `<mat-label>` and fails a bare one.*
- **The review card's type toggle names no item** (`typeToggleLabel`: the type
  alone), nor do its place and country buttons while unset (*Add a place
  name*, *Set country*), on every card alike. Each name is built in
  TypeScript, which no rule reads; none of the audit's drafts holds it yet.
  *Closed by
  [0259](0259-every-repeated-control-on-the-review-card-names-its-row.md):
  each of the three names holds its row's description, and the component's
  spec reads them apart row by row. The rule still reads no name built in
  TypeScript.*
- **The import card's split field and notes box are not held to their
  placeholders.** en names the split field *Amount to split off
  {{description}}* while it shows *Split amount*; ja and tc hold theirs. No
  language's name holds the notes box's *Items, details, or notes...*. A
  placeholder is no shown words here, so neither fails; en *Split amount off
  {{description}}* would hold it.
  *Closed by
  [0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
  en's split field takes those words, and the notes box a key of its
  own that holds its hint in each language.*
- **Two receipts of one shop, one day and one amount** still share their
  controls' names in the receipt manager (the audit's F29).
  *Closed by
  [0223](0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md):
  rows of one shop, day, amount and currency add their place among those
  rows to each control's name.*
- **The chart legend's name joins its runs with an ASCII comma** in ja and tc
  too, as the audit's F16 records.

### The gate's reach

- **A name built in TypeScript** is held by its component spec alone; a new
  one needs a per-locale case there.
- **A chip written as an attribute**, `<span mat-chip-option>` or
  `<div mat-basic-chip-row>`, is read by no rule; none is written so today.
  *Closed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  every rule that reads a chip reads it as the chip it is.*
- **What the ninth rule cannot see:** a router outlet, a dialog or an
  `NgComponentOutlet` on one page; a component whose selector is an attribute
  or a list; one component stamped twice by a page, read as one; a control in
  an `<ng-template>`, read once where it is declared; projected
  `<ng-content>`, an emit with an argument or an output alias; conditions
  apart in any way but a negation or one operand equal to two strings, or
  through an `@else if`; a name an `@let` or `as` declares in two blocks; two
  links to one route or two submits of one form; and a control that acts
  through a directive the gate does not name, a button with no `type` in a
  form, or a `<summary>` or `<label>` made a control by its role.
- **What the tenth rule cannot see:** a name or a role written at run time, a
  name a directive's host gives a group, a name each user of a component writes
  on its tag, two components declared in one source, and whether the name
  says what is chosen.
- **What the eleventh rule cannot see:** a bound or interpolated
  `aria-labelledby`, one naming an undeclared or a doubly declared id or an
  element in an `<ng-template>`; a pointed element that a literal
  `aria-hidden="true"` hides, on itself or around it, read as no words though
  a browser reads it all the same; a control that shows no catalog key, as the
  AI page's auto sync; keys inside one pointed element joined by a space,
  which errs toward a hit in ja and tc and a pass in en; a placeholder filled
  from another expression than the shown words; a field's control named by a
  pointer, or a field of two labels or controls; shown words that are no key;
  a mark inside the words; a sight-hiding class bound or written as a variant;
  the order of two shown keys; and keys under an `@case` or an `@for`.
- **A browser's join of two pointed ids** is read from the accname
  specification; no control on the tree points at two, and no run has read one.

### Readers

- **The new words want a native read in ja and tc**: this record's eleven
  keys, the amount button's name with a signed figure in it
  (*金額を編集（現在 {{amount}}）*, *編輯金額（目前 {{amount}}）*), the legend's
  name, and the twelve groups' names, beside 0196's list, each captured in
  place. Until a native reader reads them they stand as written.
- **Nobody has listened to a name.** What VoiceOver speaks for the search box,
  with and without its placeholder, and for any name here, needs macOS Safari
  with VoiceOver or an iPhone; the simulator has none and the pane exposes no
  speech.
- **Two reads were diagnostic-grade.** *Try again* was read after a purge
  failure made in the page, and the two Retries in unavailable states held in
  the page; a real failed purge, and a real failed read, were not driven.
