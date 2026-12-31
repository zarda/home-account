#!/usr/bin/env node
/**
 * Catches a `<mat-icon>` that carries an accessible name and is announced to
 * nobody.
 *
 * Angular Material's MatIcon sets `aria-hidden="true"` on its own host
 * element in its constructor, unless the template carries a *literal*
 * `aria-hidden` attribute. It reads that attribute through
 * `HostAttributeToken`, which sees the static text in the template and
 * nothing else — so `[attr.aria-hidden]="…"` does not satisfy it, and
 * neither does `role="img"` or `[attr.aria-label]`. An icon written to be
 * read is therefore hidden from the reader it was written for, and every
 * signal that something is wrong points the other way: the role is right,
 * the label is right, the tooltip works for a sighted user, and the rendered
 * DOM only disagrees at runtime.
 *
 * Three icons in this tree had exactly that shape — the amount and date
 * verification flags on the transaction form and the amount flag on the
 * import review card — and each was the only thing telling a screen-reader
 * user that a scanned figure needed checking. The correct spelling was
 * already here twice, on the split indicator in `transaction-list` and
 * `transaction-row`, so this is a class that had been met, solved, and never
 * swept for.
 *
 * Decisions worth stating, because each has a cheaper alternative that is
 * worse:
 *
 *   - **The rule keys on `mat-icon`, not on `role="img"`.** A `role="img"`
 *     on any other element is fine as written: nothing runs a constructor
 *     that hides it. `category-suggestion.component.html`'s confidence dot
 *     is a `<span role="img">` with a bound label and no `aria-hidden`, and
 *     it is correct. A rule scoped to the role would fail it and teach the
 *     next person to add a pointless attribute.
 *
 *   - **Any literal `aria-hidden` counts, whatever its value.** Not just
 *     `"false"`. An icon that carries a label *and* a literal
 *     `aria-hidden="true"` is a deliberate choice, and the tree has two of
 *     them: the date and currency flags on the import review card sit inside
 *     a button that carries its own `[attr.aria-label]`, so hiding the icon
 *     is what stops the button being announced twice. Demanding `"false"`
 *     would fail both and the fix would make the card worse.
 *
 *   - **An unlabelled icon is not this gate's business.** A decorative icon
 *     with no name needs nothing; MatIcon's default is already right for it.
 *     This checks only the icons that went to the trouble of having a name.
 *
 *   - **A source scan rather than a spec.** The defect is an interaction
 *     between a constructor and a template's literal text, so a Karma
 *     assertion has to instantiate the owning component to see one — and the
 *     three sites live in two components whose specs both blanked their
 *     templates, which is how all three survived. Reading the source catches
 *     every site, including the one added next month by the same copy-paste.
 *
 * What it deliberately cannot see:
 *   - An icon whose attributes arrive from a directive's host bindings or a
 *     spread rather than the template's own text. MatIcon reads the static
 *     attribute, so such an icon is hidden too, but there is no text pattern
 *     for it.
 *   - Whether a label is any *good*. An `aria-label` bound to an expression
 *     that resolves to an empty string passes here and announces nothing —
 *     the inverse defect, and one no source scan can judge.
 *   - `aria-labelledby`. It names another element as the accessible name and
 *     is not in use on any icon in this tree; adding it would need the same
 *     literal `aria-hidden`, and this gate would not say so.
 *   - An `<svg>` or `<i>` used as an icon instead of `<mat-icon>`. Nothing
 *     hides those, so nothing needs to un-hide them.
 *   - A `mat-icon` inside a string that is not a template at all — a test
 *     fixture in a `.spec.ts`, say. Spec files are skipped for that reason.
 *
 * A second, unrelated defect shares this file because it shares the shape:
 * Angular Material's `mat-spinner`, `mat-progress-bar` and
 * `mat-progress-spinner` all render `role="progressbar"` and none of them
 * takes a name from anywhere — unlike a button or a heading, a progressbar's
 * accessible name has no content to fall back to, so a bare one is silent by
 * construction, on every route, for as long as it is on screen. The fix is
 * either of two things, and only a human reading the surrounding markup can
 * choose which: a translated `[attr.aria-label]`, when the indicator is the
 * only thing saying work is happening; or a literal `aria-hidden="true"`,
 * when it sits inside a button or a `role="status"` that already carries
 * visible text and naming the indicator too would announce the same state
 * twice. This rule only checks that ONE of those two escape hatches was
 * used — same as the icon rule, it cannot tell a good `aria-label` from an
 * empty one, and it cannot tell whether the control an `aria-hidden`
 * indicator sits inside is actually the one announcing the state, only that
 * something declared the choice deliberately.
 *
 * A third rule keeps an option's icon out of its name. MatOption projects a
 * `mat-icon` that is its own direct child into a slot beside its label, and
 * everything else into the label, whose text is the option's `viewValue`:
 * what a closed select shows, what typeahead matches and what the trigger
 * announces. An icon wrapped in a `<div>` or `<span>` with the name goes into
 * the label with it, so its ligature leads the name. Four category selects
 * had that shape: typeahead matched icon names on all four, and the split
 * part's closed field read "restaurantFood". The open list looked right,
 * because the icon font draws the ligature as a glyph. The rule: inside a
 * `mat-option`, a `mat-icon` has no element between it and the option.
 * Control-flow blocks are not elements and do not count — a block whose only
 * root is the icon is projected as the icon.
 *
 * What it cannot see: a block that holds the icon beside other nodes, which
 * Angular projects as a whole into the label; and an `ngProjectAs` wrapper,
 * which it flags although it would be projected into the icon's slot.
 *
 * A fourth rule keeps a repeated menu button from sharing one name. An
 * overflow button is a single glyph, so its `aria-label` is its whole name,
 * and `common.moreActions` names no item: every copy says "More actions". In
 * a list, a screen reader moving from button to button hears the same name
 * down the page and nothing that says which row the menu edits or deletes.
 * Four lists had that shape — the desktop transaction table, the budget
 * cards, the recurring rules and the category manager — while the phone
 * transaction row beside the first already named its row with
 * `common.moreActionsFor`. The rule: a `matMenuTriggerFor` element stamped
 * once per item does not take its name from `common.moreActions`, with or
 * without parameters (the sentence has no slot for one).
 *
 *   - **"Once per item" is read two ways.** Inside the template, the element
 *     sits in an `@for` block, or on or under an element carrying `*ngFor`,
 *     `*cdkVirtualFor` or a table's `*matCellDef` / `*matRowDef`. Across
 *     templates, the element belongs to a component whose selector another
 *     template stamps that way, or uses at all inside a component that is
 *     itself repeated. The budget card's button sits in no repeat in its own
 *     template; the overview's `@for` is what repeats it, and a per-file scan
 *     would pass it.
 *   - **A trigger rendered once may keep "More actions".** A single page
 *     menu has nothing to be told apart from, and failing it would teach the
 *     next person to invent an item for it. Two of them that can show at once
 *     share a name all the same, and the ninth rule, below, reads them.
 *   - **It errs toward "repeated".** An `@for` whose `@switch` or `@if`
 *     renders a given branch once still counts: the dashboard's arranged
 *     cards, and the bottom bar's add button among its links. A menu there
 *     that one day says "More actions" sits beside other cards' menus that
 *     would say the same.
 *
 * What it cannot see: a name built in TypeScript and bound as an expression,
 * a limit the sixth rule states below; a component stamped through
 * `NgComponentOutlet`, a dialog or a router
 * outlet rather than by its selector; and a repeat written as
 * `<ng-template ngFor>`. A trigger with no `aria-label` at all, whose name
 * comes from its text, is the sixth rule's, below, as is any other key that
 * names no item.
 *
 * A fifth rule puts a flag's tooltip within reach of the keyboard. MatTooltip
 * opens for a pointer and for keyboard focus, and a `mat-icon` takes focus
 * from nothing: without a `tabindex` its sentence is shown to the mouse and to
 * a screen reader's browse mode, and to nobody who reaches the field by Tab.
 * Three flags had that shape — the form's amount and date flags and the review
 * card's amount flag — and their sentence is the whole reason the figure is
 * marked. The card's has since moved inside its amount button as a hidden
 * icon, which the fourteenth rule holds, and keeps this shape only beside the
 * amount field while that is open, where no button stands. The rule: a `mat-icon` with a `matTooltip`, a name and a literal
 * `aria-hidden="false"` carries a literal `tabindex`.
 *
 *   - **Only an icon that is named and un-hidden.** One with a literal
 *     `aria-hidden="true"` is decoration inside a control that already takes
 *     focus and already names itself: the form's type flag sits in its
 *     segment, whose own name carries the sentence. This rule assumes that
 *     control and does not read it; the fourteenth rule, below, holds the
 *     hidden icon to a control that opens its tooltip. One with no literal
 *     `aria-hidden` at all fails the first rule and is reported once, there.
 *   - **An `<ng-template>` around the icon exempts it.** The wizard's seal
 *     icon is stamped through an outlet into a step header, which is the
 *     `role="tab"` control and the tab stop; a second stop inside it would nest
 *     a focusable element in a tab.
 *   - **Any literal `tabindex` counts, whatever its value**, as any literal
 *     `aria-hidden` does above; the bound forms do not, because this gate
 *     cannot evaluate them.
 *
 * What it cannot see: a tooltip that arrives from a directive's host binding;
 * a `tabindex="-1"`, which is literal and passes although Tab skips it; and
 * whether the icon's ancestors are themselves the tab stop.
 *
 * A sixth rule widens the fourth from one key on one kind of control to any.
 * A control stamped once per item whose `aria-label` is a catalog key with no
 * parameters gives every copy the same name, and so does one with no
 * `aria-label` whose own text is such a key. The upload area had that shape:
 * each file's row read "Move up", "Move down" and "Remove", and two photos
 * from an iPhone are both image.jpg, so neither the buttons nor the rows could
 * be told apart by ear. The rule: a control stamped once per item, by its own
 * template or by another's, does not take its whole name from one key with no
 * parameters, or from a ternary of such keys, nested to any depth, piped once
 * after it or in each branch; bound (`[attr.aria-label]="'key' | translate"`)
 * or interpolated (`aria-label="{{ 'key' | translate }}"`), either is bare. A
 * ternary with parameters on any branch passes.
 *
 *   - **Only a control.** A button, a link, a form field, a Material toggle,
 *     a button toggle, a chip option or a chip row, a datepicker's toggle
 *     (whose `aria-label` input names the button it renders) or an element
 *     with a control's literal `role`: what a user acts on, so what the name
 *     has to tell apart. A static `mat-chip` is no action. A repeated status
 *     — the split indicator's icon, a row's spinner — says the same thing of
 *     every item and may say it in the same words.
 *   - **Only a key with nothing beside it.** A key given parameters has a
 *     slot for the item, and a key computed from the item
 *     (`iconNameKeys[icon] | translate`) names it through the key.
 *   - **What fills a slot is not judged, by design.** Whether a slot is
 *     filled with something that tells the items apart is a reading
 *     question, and a value that reads the item can still repeat: a count,
 *     `{ count: item.ids.length }`, is the same for two imports of one size,
 *     and two photos named image.jpg need their place as well. A key whose
 *     slot is a count passes here; the component's spec answers the
 *     question, rendering two items and reading their names apart, as the
 *     import record's View transactions names its file and date now.
 *   - **A ternary between two such keys is one of them.**
 *     `(pinned ? 'a.unpin' : 'a.pin') | translate`, or the pipe in each
 *     branch, gives every copy one of two names, neither of which says which
 *     item it acts on: the search history's pin buttons had that shape. A
 *     ternary with parameters on any branch, or on the pipe after it, has
 *     a slot.
 *   - **One expression reader reads every label and every text.** It takes
 *     off the parentheses that wrap the expression or a branch whole, doubled
 *     or not (unwrapParentheses), and splits a ternary at its own top-level
 *     `?` and the `:` that answers it, past `?.`, `??` and anything quoted
 *     (splitTernary), so a ternary nested in either branch is read to its
 *     last key: `a ? ('x.one' | translate) : b ? ('x.two' | translate) :
 *     ('x.three' | translate)` is three keys and as bare as one, reported
 *     `x.one : x.two : x.three` (bareKeyOf). A pipe binds to the branch it
 *     follows, as Angular parses the conditional's branches: one after the
 *     last `:` translates that branch only, so `c ? 'a' : 'b' | translate`
 *     shows a raw key in one state and is not bare.
 *   - **A control's own text is read too (readOwnTexts).** A link, a button,
 *     a Material toggle, a button toggle, a chip option or a chip row, or an
 *     element with a control's role takes its name from what it holds when
 *     no `aria-label` or `aria-labelledby` names it,
 *     in any spelling, in every state (a label null in one state leaves the
 *     text the name there, unnamedState), and text that is one key with no
 *     parameters, or a ternary of such keys, names no item as such a label
 *     does: every transaction row's swipe drawer read "Edit" and "Delete".
 *     The text is every run the control holds, its descendants' included,
 *     outside a `mat-icon` (MatIcon hides its ligature) and outside an
 *     element with a literal `aria-hidden="true"`, with control-flow syntax
 *     taken out; it is bare when every interpolation left is such a key or
 *     ternary, with literal words beside them or none, since those read
 *     alike on every copy (ownTextKey): two keys side by side, or one in an
 *     `@if` and one in its `@else`, name no item either, and are reported
 *     together, `k1 : k2`. A component adds to the name, and so do an element
 *     that a binding or a template outlet fills (FILLED_BY: `[textContent]`,
 *     `[innerText]`, `[innerHTML]`, `*ngTemplateOutlet`, `[ngTemplateOutlet]`),
 *     a `mat-icon` aside, and an `<img>` whose alt is bound or interpolated
 *     to anything but a bare key (addsToName), so a key beside one is not
 *     bare: an Edit beside a span its row's name fills names its row, as the
 *     eighth rule reads such a span as words (heldBy); a literal alt and a
 *     bare-key one read alike on every copy, as literal words do
 *     (constantAlt). walkTemplate reads
 *     opening tags only, so the text pass keeps its own stack of open
 *     elements. Each control records where its name comes from, `via:
 *     'label'` or `via: 'text'`, and both kinds feed the same tally across
 *     templates and the same freeze: a key is one name, however a control
 *     comes by it, so the dashboard's two View All links, one in each of two
 *     cards, are two cases of one switch reaching one key. A text hit is
 *     reported at the control's opening tag, since its text may run over
 *     several lines, and its fix has a hint of its own: keep the visible
 *     words, add the item, in an `aria-label` whose sentence holds them, so a
 *     speech user can say what they see (WCAG 2.5.3).
 *   - **A text-named control inside a `<mat-menu>` is exempt.** Its
 *     panel is open only for the one trigger that opened it, and that trigger
 *     is already held to name its item, by the fourth rule and this one. That
 *     holds for a menu stamped once per item, and not for a control a repeat
 *     inside the menu stamps: its copies share the one open panel under one
 *     name, so it is read. A control named by its `aria-label` is read inside
 *     a menu as anywhere.
 *   - **A description names no item.** An `aria-describedby` exempts no
 *     control, in any spelling, bound, interpolated or literal, whether each
 *     copy points at its own element or every copy at one: a description is
 *     read after the name, after a pause or not at all, so the item goes into
 *     the name, beside the words the control shows. The household's six
 *     buttons had the other shape, named by what they do and described by
 *     their item.
 *   - **"Once per item" is read two ways, as the fourth rule reads it.**
 *     Inside the template, an `@for` block or an element under a repeating
 *     structural directive. Across templates, a component another template
 *     stamps that way: the goals page stamps one card per goal, so the goal
 *     card's Edit and Delete are repeated although nothing repeats in the
 *     card's own template.
 *   - **An `@case` on the `@for`'s own item is held apart.** The fourth
 *     rule's reading errs toward "repeated", and here that would flag
 *     controls rendered once: the dashboard's `@for` stamps each card through
 *     an `@switch (card)`, so each `@case` renders for the one item that
 *     matches it, and the insights card's Refresh is one button on the page.
 *     An `@case` under an `@switch` whose subject is the nearest `@for`'s item
 *     lifts that `@for`, inside the template and across it. What two or
 *     more cases lifting one `@for` reach still repeats, in one switch on
 *     its item or in two, whether a component's selector or a control under
 *     one bare key, by its label or by its text, and whether a case writes it
 *     or reaches it through a component it stamps, at any depth: every card
 *     that reaches one of those cases renders a copy, so the page holds one
 *     copy per such card. The card menu is a selector the cases write, into
 *     all five cards; the empty state is one they reach, through four of the
 *     cards they stamp. The tally is per `@for` and per selector or key, a
 *     ternary's every branch counting as its key, so a card whose ternary
 *     holds a key another card gives plainly reads that key too
 *     (heldApartAcross). Each control or stamp counts only its innermost case
 *     that lifts a given `@for` (innermostCases): a case nested in another on
 *     the same item renders for that one item too, and counting both would
 *     read one copy as two. An `@default`, an `@switch` on something the item
 *     holds (`c.kind`) and an outer `@for` around the switch's own still
 *     repeat. Cases grouped with no body between them, `@case ('a') @case
 *     ('b') { … }`, are read as Angular groups them, one body for every head
 *     (readBlockHead's `grouped`): a group of cases on the item lifts the
 *     `@for` and counts each of its cases in the tally, so what it holds
 *     renders on two cards and stays repeated, and a group holding a bodiless
 *     `@default`, before a case or after one, is that `@default` and lifts
 *     nothing. The fourth rule reads every `@for` as repeating, as before.
 *   - **A field named by its `<mat-label>` alone is read by that label.** A
 *     form field whose control carries no `aria-label` takes its name from
 *     its label, and a label of bare keys gives every copy stamped once per
 *     item the same one, as the goal form's checklist rows and the split
 *     parts' rows did: Item, Amount, Item, Amount down the list. Such a
 *     field hits, reported at its label, as the ninth rule reads the fields
 *     rendered once. The fix keeps the label and adds a slotted `aria-label`
 *     on the control that holds the label's words (itemlessFieldHint), which
 *     the eleventh rule then holds to them.
 *   - **A menu trigger the fourth rule reports is reported there**, once.
 *   - **What it found and could not fix is frozen** in ITEMLESS_FROZEN, by
 *     file and key with how many controls carry that key there (ADR 0145's
 *     floor), the way check-i18n.mjs counts its English fallbacks. A hit no
 *     row names fails, and so does a row whose count is not the tally: one
 *     more control named by a frozen key, or one fixed and still on the
 *     books. An edit that only moves a frozen control leaves the list alone.
 *
 * What it cannot see: a name built in TypeScript
 * (`[attr.aria-label]="splitLabel(row)"`, `typeButtonLabel('expense')`), a
 * limit by design: no source scan can evaluate what a method returns, so
 * such a name is its component spec's, which renders it and reads two
 * items' names apart (the eleventh rule's limits say which of those specs
 * hold it to the words its control shows); a ternary with a branch
 * that is not a quoted key; a component stamped through an outlet or a
 * dialog rather than by its selector, as the fourth rule cannot; an item the
 * list holds twice, whose `@case` then renders twice; a name that comes
 * from `aria-labelledby`; text whose bare keys sit beside a component or an
 * element a binding or an outlet fills, whose words this template does not
 * hold, or beside an `<img>` whose alt is bound to a constant that is no bare
 * key, all read as adding to the name; and the
 * text a toggle or a chip projects when an `[attr.aria-label]` sits on its
 * host, which names nothing inside and keeps the text pass away, and a bare
 * key in that `[attr.aria-label]`, read as its label.
 *
 * A seventh rule keeps a reference from pointing at nothing. `aria-labelledby`,
 * `aria-describedby`, `aria-controls`, `aria-owns` and a label's `for` name
 * another element by its id, and an id no element carries resolves to nothing
 * without a word: the browser drops it, axe lists it for review and not as a
 * violation, and the control keeps whatever else names it, often nothing. The
 * import wizard's receipt-or-statement chips had that shape: the listbox's
 * `aria-labelledby` said `image-kind-label`, the question above it carried
 * that word as a class and not as an id, and the listbox had no name. The
 * rule: each id a literal one of those attributes lists is declared by a
 * literal `id` in the same template.
 *
 *   - **The whole template is read before any reference is judged.** A
 *     reference may come before the element it names, as a field's hint does.
 *   - **Only literal values, on both sides.** A bound or interpolated
 *     reference is an expression this gate cannot evaluate, so it is not
 *     read; a bound or interpolated `id` declares nothing for the same reason.
 *   - **The same template only.** Which templates share a page is decided at
 *     run time, so an id in a child component's template, a dialog or the
 *     shell does not count. Every literal reference in the tree names an id in
 *     its own template.
 *
 * What it cannot see: a reference or an id set in TypeScript or by a
 * directive's host binding; an id declared twice, or once per item in a
 * repeat, which leaves the reference ambiguous rather than empty; and whether
 * the element an id names holds any text.
 *
 * An eighth rule keeps a control from rendering with no name, in any state of
 * its blocks. `mat-checkbox`, `mat-slide-toggle` and `mat-radio-button` each
 * render the control a screen reader lands on (an `<input>`, or a
 * `role="switch"` button) inside themselves, and name it from the text
 * projected into their own label or from their `aria-label` and
 * `aria-labelledby` inputs. One with neither is announced as a checkbox or a
 * switch and nothing more. The import review card's row checkbox had that
 * shape, one per row, under a Select all whose text named it. A button, a
 * link and an element with a control's literal role are named the same way,
 * by what they hold when no `aria-label` or `aria-labelledby` names them, in
 * any spelling (each lands on a plain element, as on a slider's thumb). And
 * what a control holds names it only in the states that render it: the
 * transaction filter toggle's only words were its badge's count, inside an
 * `@if (activeFilterCount() > 0)`, so with no filter set it had no name, and
 * this gate counted the badge as text. The rule: a toggle carries
 * `aria-label` or `aria-labelledby` as a literal, an interpolation or a bound
 * input (`[aria-label]`, `[aria-labelledby]`), a plain control carries either
 * in any spelling, each with a value that is not blank (an empty one names
 * nothing, and the name comes from what the control holds), or what the
 * control holds renders in every state of its blocks (readTree, heldBy).
 * Anything outside every block renders always; an `@if` renders in every
 * state when it ends in a plain `@else`, an `@switch` when it has an
 * `@default` and an `@for` when it has an `@empty`, each with something in
 * every branch.
 *
 *   - **`[attr.aria-label]` is not a toggle's name.** It is written on the
 *     host, not on the control inside, which stays unnamed (Material's host
 *     bindings clear the host's own `aria-label` and `aria-labelledby`). The
 *     input binding is the spelling that reaches the control.
 *   - **A button toggle is a toggle, and a chip is read like one.**
 *     `mat-button-toggle` renders a button inside itself, projects what it
 *     holds into it and hands it its `aria-label` and `aria-labelledby`
 *     inputs (TOGGLE_NAMES), clearing its host's own. `mat-chip-option` and
 *     `mat-chip-row`, and their `mat-basic-chip-option` and
 *     `mat-basic-chip-row` spellings (CHIP_TAGS), each written as a tag or as
 *     an attribute (controlTag), render the control a user acts on and
 *     project what they hold into it too, but take the `aria-label` input
 *     alone (CHIP_NAMES): a chip has no `aria-labelledby` input, and its host binding clears the
 *     host's `aria-label`, so neither `[attr.aria-label]` nor any
 *     `aria-labelledby` names one. A static `mat-chip` is no action and is
 *     not read.
 *   - **What renders a name.** Text and interpolations; an `<img>` whose alt
 *     is not empty; and, read as words since what they render is not in this
 *     template, a component (a tag with a hyphen), an `<ng-content>`, and an
 *     element that a binding (`[textContent]`, `[innerText]`, `[innerHTML]`)
 *     or a template outlet fills. An `<ng-container>` is no component: what
 *     it holds is read. A `mat-icon` is not text: MatIcon hides itself, so its
 *     ligature names nothing, and a control whose only content is an icon is
 *     unnamed, unless the icon is written to be read, named with a literal
 *     `aria-hidden="false"`. An icon that carries a control's role is no
 *     different: its own ligature does not name it. Nor is anything inside an
 *     element with a literal `aria-hidden="true"`, or inside an
 *     `<ng-template>`, which is stamped elsewhere if at all.
 *   - **A `title` is no name here.** A browser falls back on a `title` only
 *     when nothing else names the control, and what it reaches then is a
 *     tooltip a pointer opens: no touch user sees it, so a control named by
 *     its `title` alone fails, by design, and one beside an `aria-label`,
 *     as the camera's photo buttons and the AI summary's Refresh are, is
 *     named by the label.
 *   - **A bound `aria-hidden` hides what it holds in some states.** An
 *     element with `[attr.aria-hidden]`, `[aria-hidden]`, their `bind-`
 *     spellings or an `aria-hidden` that interpolates renders what it would
 *     render unhidden, in some states only (hiddenWhenBound), whatever the
 *     expression, a constant `"true"` included: a control whose only words
 *     sit inside one is named only sometimes, and its hit says so
 *     (`hiddenBound`) when its words would name it in every state unhidden,
 *     since no `@else` mends that. Two such elements side by side whose
 *     expressions cannot both hold, `[attr.aria-hidden]="x"` and
 *     `[attr.aria-hidden]="!x"`, as two `@if` conditions are read
 *     (conditionsExclude), are hidden in turn: one shows in every state, so
 *     words in each name the control in every state (shownInTurn), as a Show
 *     more and Show less pair does. A pair spelled
 *     any other way, `x` and `x === false` say, is read as two hidden
 *     sometimes. A binding on the control itself hides the control in those
 *     states, words and all, so what it holds is read as usual: the
 *     transaction row's swipe buttons carry one, and their `aria-label`.
 *   - **A label that is null in one state is absent there.** A bound
 *     `aria-label` or `aria-labelledby`, or a literal one that is a single
 *     interpolation, whose top-level ternary has a branch that is `null`,
 *     `undefined` or an empty string, `c ? (…) : null` or `c ? null : (…)`,
 *     names the control in the other state only (absentWhen, unnamedState):
 *     where it is null, what the control holds must render words. An `@if`
 *     or an `@else if` the control holds on the label's own condition, or on
 *     its negation (`@if (!c)`, read by negatedBy), is read there as Angular
 *     renders it: a branch whose condition holds there renders and none after
 *     it does, and one whose condition does not hold is passed over (readTree
 *     keeps each branch's condition, branchesWhere). The camera's process
 *     button and the form's submit
 *     button take that shape: each names itself by its label while a spinner
 *     stands under `@if (busy)`, and holds its words in the `@else`. A hit
 *     says so (`labelAbsent`). A slider's thumb with such a label is nameless
 *     where it is null, as a group is by the tenth rule.
 *   - **A control that holds nothing fails too.** It is the case of every
 *     branch with no block: an icon button with no `aria-label` is unnamed in
 *     every state. A hit says which it is (`sometimes`), since the fixes
 *     differ.
 *   - **An `@switch` needs an `@default`**, or Angular's exhaustive
 *     `@default never;`, which has no body and which the compiler checks
 *     against the subject's type, so that a value added later fails the
 *     build. Cases that cover every value without saying so are read as
 *     incomplete, by design: the gate cannot read the subject's type, and
 *     `@default never;` is how a template says its cases cover it, with the
 *     compiler holding it to that. Cases grouped with no body
 *     between them are one branch, as Angular groups them, and a group that
 *     holds a bodiless `@default`, `@case ('a') @default { … }` or `@default
 *     @case ('a') { … }`, is the switch's `@default` and completes it, where
 *     reading the group as one `@case` would call the switch incomplete and
 *     fail a control that is named in every state. **A `@defer` is read as an
 *     `@if` with no `@else`**, whatever follows it: its main block renders
 *     once loaded, and nothing says what shows when loading fails.
 *   - **A structural `*ngIf` is lint's to refuse.** This reads the element
 *     under one as rendering always, so a control whose only words sat under
 *     one would pass, named in a state where it renders none. The reading
 *     stays sound because no `*ngIf` lands: the template block's
 *     `prefer-control-flow` is at error, for inline templates too, and
 *     check-lint-guards.mjs pins it there.
 *   - **A slider is read by its thumbs.** `mat-slider` takes no name input
 *     and forwards no attribute to its thumbs, so a name on its host reaches
 *     nothing: a screen reader lands on each `<input matSliderThumb>`, which
 *     is named by what it carries itself. The rule: each thumb carries
 *     `aria-label` or `aria-labelledby` with a value that is not blank, as a
 *     literal, an interpolation or a binding (`[aria-label]`,
 *     `[aria-labelledby]`, `[attr.aria-label]`, `[attr.aria-labelledby]`),
 *     whatever its host carries.
 *   - **What it found and could not fix is frozen** in UNNAMED_FROZEN, in
 *     ITEMLESS_FROZEN's rows with the tag as the key, set against the hits by
 *     the same helper: a hit no row names fails, and so does a row whose
 *     count is not the tally.
 *
 * What it cannot see: a name written imperatively (`setAttribute`, a
 * `Renderer2`) or by a directive's host binding, a limit, since no source
 * scan follows a write made at run time, and none is written so today;
 * whether a component, a projection or a binding renders any
 * words, a limit by design: what another template renders for an input is
 * that template's to evaluate, which no source scan does soundly, so each is
 * read as words, and axe's button-name, in every runAxe pass of a spec that
 * renders the real child and in the smoke walkthrough, catches a control
 * left with no name at run time; a
 * label null in some state in any shape but a branch of its top-level
 * ternary, such as `c ? (d ? x : null) : y`, read as naming the control in
 * every state; an `@if` on the label's condition spelled any way but it or
 * its negation, such as `@if (c && d)`, read in every state; a
 * name that an `@for`, a `@let` or an `as` inside the control declares
 * again, read as the label's; what a chip projects into its trailing slot,
 * its remove button's included, read as its words although it sits beside
 * the chip's control; a chip written as an attribute, `<span
 * mat-chip-option>` or `<div mat-basic-chip-row>`, which none of these rules
 * reads, and none is written so today; and whether the text or the name says
 * anything.
 *
 * A ninth rule keeps two controls that can show together from sharing a
 * name. The sixth reads controls stamped once per item, but a control
 * rendered once can share its whole name too, with another of its own
 * template. The transaction form had that shape: a scan can offer a currency
 * and a position at once, each offer with a dismiss beside it, and both read
 * "Close"; and each of the AI page's three provider cards held a remove for
 * its key, all three "Remove". A screen reader moving between them heard one
 * name again and nothing that said which offer it closed or which key it
 * removed. The rule: two controls of one template, or of two components one
 * page stamps once, each named by an
 * `aria-label` that is a bare key (bareKeyLabel, a ternary's every branch,
 * nested or not, being its key) or by its own text of bare keys
 * (readOwnTexts), do not share a key when both can render at once, and
 * neither do two fields, each named by such a label or by a `<mat-label>`
 * whose text is bare keys (readFieldLabels).
 *
 *   - **Two controls render at once unless their blocks keep them apart.**
 *     Each `@if`, `@else if` and `@else` is an arm of one chain, and each
 *     `@case` and `@default` an arm of its switch, a group of them one arm
 *     (readBlocks, armOf); an `@else` takes its chain from the arm the same
 *     run of text closed last, which Angular puts just before it. Two
 *     controls never render at once when, at the deepest chain both sit in,
 *     they sit in different arms
 *     (exclusiveArms), so the two arms of an `@if…@else` may share a name and
 *     two independent `@if`s may not. The cases of a switch on the nearest
 *     `@for`'s own item are no arms: each item renders its own case, so two
 *     cards show two of them at once. An `@defer` and the blocks after it,
 *     and an `@for` and its `@empty`, are read as rendering together.
 *   - **Two `@if`s whose conditions cannot both hold are apart too.** An
 *     `@if` keeps its condition, alias and wrapping parentheses taken off
 *     (conditionOf), and one whose condition is `!x`, or holds `!x` as a
 *     top-level `&&` conjunct, never renders beside one that is `x` or holds
 *     it (conditionsExclude): the transaction page's totals headers sit
 *     under `@if (!isMobileViewport())` and `@if (isMobileViewport() && …)`,
 *     in two containers projected into different slots, where no `@else` can
 *     join them. A `!` reads only the operand beside it, so `!a == b` is no
 *     negation of `a == b`, and a condition with a `||`, a ternary or a pipe
 *     at its top level is one conjunct, while a `??`, which Angular binds
 *     tighter than `&&`, stops no split (conjunctsOf). Nor does one whose
 *     condition holds `x === 'a'` render beside one that holds `x === 'b'`,
 *     the string in either quote and on either side (equalsOf): the
 *     transaction list's three load-error Retries sit under
 *     `@if (windowSource.loadError() === 'prev')`, `'initial'` and `'next'`,
 *     the signal holding one at a time. A comparison is read only when
 *     nothing that binds looser stands beside it in its conjunct, a `??`
 *     among them, so `u() ?? s() === 'a'` is not read. A
 *     condition is read only outside every repeat and every `<ng-template>`:
 *     inside a repeat it may read the item, which differs from card to card,
 *     and inside a template its `let-` context, which differs from stamp to
 *     stamp and may shadow a member of the component: the recurring list
 *     stamps its rows template twice, for the declared groups and for the
 *     detected ones, which alone are `convertible`. So two `@if`s in one
 *     template on `!m()` and `m()` are read as rendering together, which errs
 *     toward a hit; the tree has no such pair.
 *   - **The steps of one stepper are apart.** A `<mat-step>` is an arm of
 *     the innermost stepper of its template open around it, `<mat-stepper>`
 *     or another spelling of MatStepper's selector (elementFrame): MatStepper
 *     stamps each step's content into a container of its own and binds
 *     `inert` to every one but the selected step's, which alone it shows, so
 *     a control in one step never shows beside one in another, while a
 *     control outside the stepper shows beside each. The import wizard's
 *     steps each hold a Back. A step's label, an `<ng-template
 *     matStepLabel>` or an element marked `*matStepLabel`, is drawn in the
 *     step's header, beside every other step's, so what it holds takes no
 *     arm of its step.
 *   - **The tabs of one tab group are apart.** A `<mat-tab>` is an arm of
 *     the innermost `<mat-tab-group>` of its template open around it, as a
 *     step is of its stepper (elementFrame): MatTabGroup detaches every tab's
 *     body but the selected one's unless `preserveContent` keeps it, and
 *     binds `inert` and `aria-hidden` to every body it does not show, so a
 *     control in one tab never shows beside one in another, while a control
 *     outside the group shows beside each. The budgets and reports pages
 *     hold their sections in tabs. A tab's label, an `<ng-template>` marked
 *     `mat-tab-label` or `matTabLabel` or an element marked `*matTabLabel`,
 *     is drawn in the group's header, beside every other tab's, so what it
 *     holds takes no arm of its tab. A `<mat-tab>` with no tab group of its
 *     own template open around it is read as in no arm, which errs toward a
 *     hit, and none is written so today. A control a stepper or a tab group
 *     holds outside every step or tab never shows in the browser, since
 *     MatStepper and MatTabGroup project such content only when rendered on
 *     the server, yet it is read as beside each step or tab, which errs
 *     toward a hit, and the tree holds none.
 *   - **Only what the sixth rule leaves.** A control stamped once per item,
 *     in its template or by another, or reached by two held-apart cases
 *     lifting one `@for`, in one switch or two, is the sixth rule's and is
 *     reported there, once;
 *     so is every control of a repeated component (readPerItem). A control
 *     rendered once beside a repeated one under its key is not a hit here:
 *     the repeated one's fix, a slot for its item, sets the two apart.
 *   - **A "More actions" trigger rendered once is read as any label is.** Two
 *     page menus under `common.moreActions` that can show at once read one
 *     name. A trigger the fourth rule reports is its and is reported there,
 *     once: one under a repeat in that rule's reading, which holds no case
 *     apart, so a trigger in a case of a switch on an `@for`'s item is its,
 *     and every trigger of a component it reads as repeated (readOnce).
 *   - **A control named by its own text is read as one named by its
 *     label.** Its text of bare keys (readOwnTexts) is its name, and a
 *     screen reader hears it twice beside another under one of its keys,
 *     however that one comes by its name: the import wizard's header arrow,
 *     labelled "Back", stood above every step's Back, and the AI page's Get
 *     API Key links and Test Key buttons were all alike before each named
 *     its provider in an `aria-label`. A hit named by its text has a hint of
 *     its own (siblingTextHint): keep the words it shows inside the name
 *     that says what it acts on, so a speech user can say what they see.
 *     A control named by its text inside a `<mat-menu>` is not read, as the
 *     sixth rule leaves it (readHeldApart), unless a repeat in the menu
 *     stamps it, when the sixth rule reads it.
 *   - **A field is read by its `<mat-label>`.** An input, a
 *     textarea, a select or a mat-select that nothing on itself names takes
 *     its name from its form field's `<mat-label>`, whose text is read as a
 *     control's own text is (ownTextKey), so a label of bare keys names no
 *     field, as the AI page's key fields and model selects did before each
 *     card's named its provider. Only a form field holding one label and one
 *     such control is read, at any depth, a chip grid's input among them
 *     (readFieldLabels), and the hit is reported at the label. A field stands
 *     beside the other fields of its template, however they are named, and
 *     not beside a button: a Search field and the Search button beside it
 *     share words and are told apart by their role (comparable).
 *   - **One action offered twice is no pair.** Two controls under one name
 *     that do one thing may share it: a dialog's ✕ in its header and the
 *     Close in its footer both close it, and the four dialogs that offer both
 *     name both "Close". Two are one action when each says what it does and
 *     it reads alike (actionOf, oneAction): its handler, a `(click)` or
 *     `on-click` read whole once a trailing `;`, the parentheses that wrap it
 *     whole and runs of blanks are set aside, and whether it closes its
 *     dialog through MatDialogClose (`mat-dialog-close` or `matDialogClose`,
 *     literal or bound) and with what result, a literal's text and a bound
 *     string reading alike. A handler on one side only, or a dialog closed
 *     by one side only, is two actions. A handler or a result that reads a
 *     name the template declares, an `@for`'s item or `$index`, an `@let`, a
 *     `let-`, an `as` alias or a reference (`#x`, `ref-x`) that two elements
 *     declare, acts on what that name holds in its own block,
 *     which two blocks may hold apart, and is read as saying nothing
 *     (localNames). So is a control that does anything on a press besides
 *     its handler and its dialog result, since two that share a handler may
 *     act apart there: one that follows a route or an address, opens a
 *     menu, moves the stepper, copies a text, carries a `type` other than
 *     `button`, which submits or resets its form, or binds two ways
 *     (actsOtherwise); one bound to another event whose handler reads
 *     otherwise than its press's; and every control but a button, a link
 *     and an element a `role` makes one, each acting on a press by itself, a
 *     field, a checkbox, a toggle, a radio button or a chip on its own state,
 *     a datepicker's toggle on its picker and a component on what its host
 *     listens for (actionOf). Two "More actions" triggers that each stop
 *     the press from reaching their row and open two menus are a pair.
 *   - **Components stamped once on one page are read together.** A
 *     template that stamps a component by its selector, outside every
 *     repeat, puts that component's controls on its own page, and so do the
 *     components those stamp, to any depth (reachOnce). The dashboard had
 *     that shape, its budget alert's dismissal and its weekly recap's both
 *     reading "Close", and so had the transaction page, its totals' Retry
 *     beside the Retry of the list it stamps. Each template is read as a
 *     page with what it stamps so, each component bringing the controls its
 *     own reading leaves it (readOnce), so a component the sixth rule reads
 *     as repeated brings none. A component's arms are its own, named within
 *     its place on the page and led by the arms its stamp sits in, so two
 *     components in the two arms of an `@if…@else` are apart, and a
 *     condition is read against its own component's only (armsIn). Only
 *     two controls of two files are read so, two of one file being their
 *     template's own reading's, and a pair is reported once, on the nearest
 *     page that stamps both. A handler that only hands the press to its
 *     stamp, `x.emit()`, runs what the stamp binds to `(x)` or `on-x`, in the
 *     stamp's template (actionIn): the shared dialog header's close,
 *     `closed.emit()`, stamped `(closed)="close()"`, is one action with the
 *     footer Close that runs `close()`, in the note, receipt viewer and
 *     receipt images dialogs and in the receipt limit dialog's inline
 *     template. A stamp's handler that reads a name its template declares
 *     says nothing, as a control's does (outputsOf).
 *
 * What it cannot see: a name built in TypeScript, a limit as the sixth rule
 * states it; two items named by their own text in one menu's panel, which
 * show together and are left out with every text-named control in a menu;
 * a control whose text holds two keys side by side, read as named by each,
 * so it shares a name with a control under either, which errs toward a hit;
 * a form field holding two
 * controls, as a date range does, or none; the spellings bareKeyLabel does not
 * read, among them `common.moreActions` given parameters, which its sentence
 * has no slot for; controls that a router outlet, a dialog or an
 * `NgComponentOutlet` puts on one page, since none stamps a component by its
 * selector, so each routed page and each dialog is read as a page of its
 * own; a component whose selector is an attribute or a list of selectors,
 * which templatesOf does not read, so no page stamps it and its controls are
 * read in its own template alone, and none is written so today; one
 * component stamped twice by one page, whose two copies' controls
 * share a file and are read as one; a control or a component inside an
 * `<ng-template>`, read once where the template is declared and under the
 * blocks around the declaration, wherever and however often an outlet
 * stamps it, which errs toward a hit when no outlet stamps it or one stamps
 * it only in an arm apart from what stands beside the declaration, and away
 * from one when two outlets stamp it, its two copies read as one; what a
 * page projects into a component's
 * `<ng-content>`, read under the page's blocks and not under the
 * component's, which errs toward a hit; an emit with an argument, or an
 * output bound under another name than the one emitted, read as the
 * component's own handler, which errs toward a hit too; two
 * blocks whose conditions keep them apart in any way but a negation and its
 * operand or one operand strictly equal to two strings, such as `a > 0` and
 * `a <= 0`, `a == 'x'` and `a == 'y'`, or `a === 1` and `a === 2`, or through
 * an `@else if`'s condition, which is not read, both read as rendering
 * together; a name
 * that a `@let` or an `as` alias declares in two blocks apart, read as one
 * name, so `@if (!v)` and `@if (v)` on two such names are read as apart; and
 * an `@if` under an element whose structural directive repeats nothing, such
 * as `*appRows="let v"`, which keeps its condition though that template's
 * context differs from stamp to stamp, and none is written so today; a
 * `<mat-step>` with no stepper of its own template open around it, read as
 * in no arm, and none is written so today; two controls that do one
 * thing in any way but one handler or one dialog result, two links to one
 * route or two submits of one form, read as two actions, which errs toward
 * a hit; a handler outside every `@for` that reads a member named as an
 * `@for`'s item, as a name its `let` gives or as one it declares for each
 * pass, read as saying nothing, which errs toward a hit too; and a control
 * that acts through a directive ACTING_DIRECTIVE does
 * not name, the app's own among them, a button with no `type` in a form,
 * which submits it, a native element that acts on a press by itself and is
 * a control by its `role` alone, a `<summary>` or a `<label>`, or a
 * reference declared once and read outside its block, where a member of its
 * name answers, each read by its handler alone, so two that act apart so and
 * share one handler are read as one action.
 *
 * A tenth rule keeps a single-choice group from being entered with no name.
 * A `mat-button-toggle-group` that is not `multiple` renders
 * `role="radiogroup"` on its own host, as a `mat-radio-group` does, and a
 * screen reader entering one says the group's name before its first choice.
 * The category manager's Expenses / Income group had none, nor had seven more
 * toggle groups (the transaction form's type, the period selector's quick
 * ranges, the forecast's horizon among them): each announced its first
 * choice and its place among the others, and nothing that said what was
 * being chosen. The axe pass the specs run reads no radiogroup's name, so
 * nothing failed. The rule: each such group, and any element with a literal
 * `role="radiogroup"`, carries `aria-label` or `aria-labelledby` in any
 * spelling, with a value that is not blank (readGroups), in every state: a
 * label null in one state names the group in the other only, as the eighth
 * rule reads one (unnamedState). A `multiple` group renders `role="group"`
 * and is not read.
 *
 *   - **A `[multiple]` bound to an expression may be single.** Material binds
 *     the group's role to its `multiple` input, so a group whose `[multiple]`
 *     is bound to anything but `true`, or whose literal `multiple`
 *     interpolates, renders `role="radiogroup"` whenever the value is false,
 *     and is read as single (isMultiple): it needs a name, which is harmless
 *     on a group that turns out multiple.
 *   - **A role in host metadata is read.** A component's or directive's
 *     `host: { role: 'radiogroup' }` puts the role on every element it
 *     governs, so the same source names it there: an `aria-label` or
 *     `aria-labelledby` host entry in any spelling, or an `@HostBinding` of
 *     one, with a value that is not blank (scanHostRoles). Any other literal
 *     role on a host is not read.
 *   - **A role is written literally.** A role bound in a template
 *     (`[attr.role]`, `[role]`, their `bind-` spellings, or `role="{{ … }}"`)
 *     or on a host (`'[attr.role]'`, `'[role]'`, `@HostBinding('attr.role')`,
 *     `@HostBinding('role')`, or a `role` given anything but a string
 *     literal) is an expression this gate cannot evaluate, so a radiogroup
 *     behind it would pass this rule unread, and a control's role the
 *     eighth: it is refused (scanBoundRoles, scanHostRoles). Nothing binds a
 *     role today.
 *
 * What it cannot see: a name or a role written imperatively
 * (`setAttribute`, a `Renderer2`), a limit, since no source scan follows a
 * write made at run time, and none is written so today; a name a directive's
 * host gives a group in a template; a name each template that uses a
 * component writes on its tag, where the component's own host is the
 * radiogroup; a source that declares
 * two components or directives, whose host entries are read as one host's;
 * and whether the name says what is chosen.
 *
 * An eleventh rule keeps a name holding the words its control shows. A voice
 * user reaches a control by saying what they see, and a name that does not
 * hold those words whole, as words, does not answer (WCAG 2.5.3, Label in
 * Name): "Retry" reaches a button named "Retry loading totals", and nothing
 * reaches one named "Load the totals again". Each component's spec held its
 * names so (holdsShownWords) in the languages it rendered, and nothing held
 * the rest: a sentence written to name the item can split the shown words in
 * one language and keep them whole in the others, as tc's 檢視「x」的交易
 * splits 檢視交易. The rule: a control named by an `aria-label` in a spelling
 * that reaches it, as the eighth rule reads one (THUMB_NAMES on a plain
 * control, TOGGLE_NAMES on a toggle, CHIP_NAMES on a chip), whose value is
 * catalog keys (keyStates, labelStates), or by a literal `aria-labelledby`
 * that points at catalog keys in its own template (pointerStates, below), and
 * that shows catalog keys of its own (readOwnTexts' `seen`, shownStates), a
 * field's control showing its `<mat-label>`'s (readFields), holds the words
 * of each key it shows, whole and as words, in the words of its name's keys,
 * in en, ja and tc, each read on its own (readLabelInName). Both are read
 * from the catalogs (catalogLeaf, check-i18n.mjs's, copied since that script
 * runs its gate when imported) and compared by holdsShownWords, axe.ts's
 * copied with INTL_LOCALES, which the self-test holds to axe.ts's source, to
 * axe.spec.ts's table and to translation.service.ts's tags.
 *
 *   - **Placeholders stand as written.** `{{name}}` and `{{count}}` are words
 *     of both sentences where they stand, and what fills them is not read: the
 *     import record's View transactions, `View transactions ({{count}})`, is
 *     held by `View transactions ({{count}}) from {{name}} ({{date}})`, and a
 *     shown `Pay {{name}}` is not held by `Pay rent to {{name}}`. Each is read
 *     as one word of letters (slotted), as the words that fill it read, so
 *     one glued to a letter splits the word beside it, `Edit{{description}}`
 *     not holding `Edit` as `EditCoffee` does not, and one beside a Han or
 *     kana character stands apart from it. A key's parameters are read past,
 *     so a name with a slot for its item is read as any other.
 *   - **A plural is read by category.** Two plural values, as en's are, are
 *     set beside each other member by member of one category, a category one
 *     lacks read as its `other`, as TranslationService picks a member; a plural
 *     beside a plain sentence, each of its members.
 *   - **A label null in a state is not read there.** A branch of the label's
 *     ternary that is `null`, `undefined` or an empty string names nothing,
 *     and the control's own words name it there, as the eighth rule reads
 *     them; a branch that is a method's or a member's value is a name built
 *     in TypeScript, not read in that state (below), while the label's other
 *     branches are read in theirs.
 *   - **States are paired by their conditions.** Each key carries the
 *     conditions it renders under: the branches of the ternaries it sits in
 *     and, on the shown side, the `@if`, `@else if` and `@else` around it, an
 *     `@else` reading the negation of each branch before it (blockState). A
 *     label's key and a shown key are set beside each other unless a
 *     condition of one excludes one of the other's, as two `@if`s are read
 *     (conditionsExclude): `c` and `!c`, `!c` and `c && d`, `x === 'a'` and
 *     `x === 'b'`. So the insight card's Show and Hide are each held by their
 *     own name; the camera's process button and the form's submit, named only
 *     while a spinner shows and showing their words in the `@else`, set no
 *     key beside another; and two conditions that read apart set every pair
 *     beside each other.
 *   - **The marks at the edges are folded**, on both sides, since a voice
 *     user does not say them (foldEdges): at the end, an ellipsis, `...` or
 *     `…`, a colon, a semicolon, a comma, a stop, a question or an exclamation
 *     mark, each in its full-width form too, and an arrow, `›`, `»` or `→`; at
 *     the start, a plus or an arrow, `‹`, `«` or `←`. So a Search… is held by a
 *     name that says Search and what it searches, and a Notes: by Notes for
 *     {{description}}. Shown words with no letter or digit, a `×` or an
 *     ellipsis alone, show no words to say and are not held to the name.
 *   - **What the control shows.** The text it holds as a sighted user reads
 *     it, which readOwnTexts keeps for every control, labelled or not
 *     (`seen`): not a `mat-icon`'s ligature, which MatIcon draws as an icon,
 *     nor what an element whose literal `class` lists `cdk-visually-hidden` or
 *     `sr-only` holds, on itself or around it, which stands in the name and on
 *     no screen (hiddenFromSight), nor what a chip projects into a cell of its
 *     own, outside the action its name lands on: a remove button, a trailing
 *     icon and a chip row's edit button written directly inside it
 *     (inChipCell, as Material's chips select them); but what an element with
 *     an `aria-hidden` holds, literal or bound, which stands on the screen
 *     though a name read from the control's own text leaves it out. A control
 *     a literal `aria-hidden="true"` hides, on itself or around it, has no name
 *     to hold and is not read. A field shows its
 *     `<mat-label>`, which MatFormField renders above its control as the
 *     control's label, where the innermost `<mat-form-field>` holds one label
 *     and one control (readFields), and an `aria-label` that names the control
 *     is held to it; a placeholder is no words a field shows, so none is
 *     held to its field's name: the transaction filters' search box holds
 *     its placeholder in each language, but the import card's split field,
 *     named Amount to split off {{description}} in en while the only words it
 *     shows are its placeholder, Split amount, and its notes box, whose
 *     Items, details, or notes… no language's name for it holds, are left
 *     unheld. An `aria-labelledby` the eighth rule
 *     reads on the control wins over an `aria-label` beside it, so that label
 *     is not read, and a literal one is read where it points.
 *   - **An `aria-labelledby` is read where it points.** Material hands a
 *     toggle's `aria-labelledby` input to the control it renders (a slide
 *     toggle's `role="switch"` button, a checkbox's or a radio button's
 *     input, a button toggle's button) and projects what the toggle holds into
 *     that control's label, or into the button itself for a button toggle,
 *     so what the toggle holds is the words it shows,
 *     and the elements its `aria-labelledby` points at are its name; a
 *     button, a link and an element with a control's role carry the attribute
 *     themselves. A literal one in a spelling that reaches the control
 *     (TOGGLE_NAMES, THUMB_NAMES; a chip takes none), each of whose ids a
 *     literal `id` in the same template declares, read as readIds reads them,
 *     is read as the words of the elements it names, in the order its ids
 *     stand, joined by a space as a browser joins them, so two ids together
 *     may hold what the control shows (pointerStates, joinedValue). What each
 *     element holds is read by its keys (shownStates), outside a `mat-icon`
 *     and an element inside it that a literal `aria-hidden="true"` hides,
 *     which a browser leaves out of a name it reads from an element it does
 *     not hide, and with what a class hides from sight inside it, which a
 *     browser reads into the name (readOwnTexts' `targets`), in each way of
 *     holding the
 *     conditions its keys sit under (renderedTogether, conditionsApart): its
 *     keys that render together read together, a key under an `@if` with no
 *     `@else` read with them and without, an `@if`'s keys and its `@else`'s
 *     in turn, and two chains' in each combination. A state in which the
 *     elements it points at show no key is not read, as a browser reads past
 *     an `aria-labelledby` that gives no words and names the control by its
 *     own words. The accessibility settings' switches point at a span inside
 *     their own label, which holds what they show; pointed at the
 *     hint beside it, "Increases the contrast between text and backgrounds",
 *     the high contrast switch would be named without "High". A hit names the
 *     ids it points at.
 *   - **A hit says what the name lacks**: in each language, the shown words
 *     its name does not hold (missingWords), and for a plural the category it
 *     is read in. It asks for the name's keys in that language to hold the
 *     shown words as the rule reads them, the marks at the edges folded, or,
 *     for an `aria-labelledby` that fails in every language, to point at the
 *     element that shows them (labelInNameLines).
 *   - **What it found and could not fix is frozen** in LABEL_IN_NAME_FROZEN,
 *     in ITEMLESS_FROZEN's rows with the name's keys as the key, a pointer's
 *     joined ` + `, set against
 *     the hits by the same helper (againstFrozen, labelInNameAcross), a row's
 *     count being its hits: one for each language, shown key and plural
 *     category its name fails in. A key a catalog lacks is
 *     read in the others and not in that one, which check-i18n.mjs reports.
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A name built in TypeScript or bound to a member**
 *     (`[attr.aria-label]="splitLabel(row)"`, `typeButtonLabel('expense')`),
 *     or a branch of a label's ternary that is one, is not read there, a
 *     limit as the sixth rule states it. Its component spec holds it: the
 *     preview table's Split, Merge and Remove, its amount button, named with
 *     the signed figure it shows, its description, date, currency, type,
 *     place and country buttons, the spending chart's legend, each of the
 *     three runs it shows on its own, and the transaction form's two type
 *     toggles to the words they show (holdsShownWords, in each language),
 *     the preview table's keep-date and currency-offer chips by a name that
 *     opens with their words, in each language, and the bottom nav's links
 *     by name and words bound to one member, pinned equal. A new name built
 *     so gets a case in its spec that holds it with holdsShownWords in each
 *     language.
 *   - **An `aria-labelledby` that is not read where it points**: one that is
 *     bound or interpolated, as the dashboard layout's switches' is, one
 *     beside another spelling of it, one naming an id the template does not
 *     declare, which the seventh rule fails, one naming an id two elements
 *     declare, an element with no content, as an `<input>`, among them, which
 *     a browser resolves to the first, and one naming an element inside an
 *     `<ng-template>`, or the template itself, which renders where an outlet
 *     stamps it, if anywhere. Write it as one literal attribute whose ids a
 *     literal `id` declares once in the same template, outside an
 *     `<ng-template>`; where it must be bound, hold the name in the
 *     component's spec (accessibleName, holdsShownWords).
 *   - **A control that shows no catalog key of its own** is not read where
 *     its `aria-labelledby` points: the AI page's auto-sync switch, whose
 *     label stands beside it and is its whole name, and a single-choice group
 *     or a slider's thumb, which show no words of their own. It shows no
 *     words to hold; the eighth rule, and for a group the tenth, reads
 *     whether it has a name at all.
 *   - **An element an `aria-labelledby` points at that shows no catalog
 *     key**, or that a literal `aria-hidden="true"` hides, on itself or
 *     around it, which a browser reads all the same, is read as no words, so
 *     its control is not read; words beside its keys that are none are read
 *     past, as shown words are. Point it at the element that shows the key,
 *     or hold the name in the component's spec.
 *   - **The keys such an element shows are read joined by a space**,
 *     whatever stands between them, where Angular renders two with no space
 *     between them when nothing stands between them in the template, or only
 *     tags and the white space between tags, which it drops, so a browser
 *     reads them as one word: this errs toward a hit in ja and tc and toward
 *     a pass in en. Before rewording a key for such a hit, read the rendered
 *     name in the component's spec (accessibleName), and give two such keys
 *     one run of text with white space between them where they must read
 *     apart.
 *   - **The blocks around an element it points at**, outside it, are read as
 *     rendering whenever its control does. Keep the element under the blocks
 *     its control sits under, or hold the name in the component's spec.
 *   - **A literal `aria-label` with more than one interpolation**, or words
 *     beside one, is not read. Write it as one interpolation of one key, or
 *     bind it, `[attr.aria-label]="'key' | translate"`, the words in the key.
 *   - **A placeholder that the name fills from another expression** than the
 *     words its control shows do is read as the same words, which errs toward
 *     a pass. Fill both from one expression, or hold the name in the
 *     component's spec.
 *   - **A field's `<mat-label>` beside a control an `aria-labelledby`
 *     names**, which MatSelect joins after the label's own id, or in a
 *     `<mat-form-field>` that holds more than one label or control, as a date
 *     range's does, is not read. Hold such a field's name in the component's
 *     spec.
 *   - **Shown words that are no catalog key** are not read: an item's own
 *     (`{{ row.description }}`), a key the item holds (`{{ category.name |
 *     translate }}`), literal words, and what a component or a binding
 *     renders inside the control; the shown keys beside them are read alone.
 *     Quote a key in the template where the words are the catalog's, and
 *     hold the rest in the component's spec.
 *   - **A mark inside the shown words**, or one at an edge that foldEdges does
 *     not list, is read as part of a word, and a letter that stands for a
 *     symbol, an X for close, as words, each of which errs toward a hit. Add
 *     a mark a voice user does not say to TRAILING_MARKS or LEADING_MARKS,
 *     with a case, and draw a symbol as a `mat-icon`, whose ligature is not
 *     read.
 *   - **Words are compared as the catalogs write them**, past the marks at
 *     the edges, as axe.ts's holdsShownWords compares them, to which the
 *     self-test holds the copy: a full-width letter, a space between Latin
 *     and kana or Han, another okurigana and a curly apostrophe read as other
 *     words, which errs toward a hit. So ja AI で処理 does not hold AIで処理,
 *     ＡＰＩキー does not hold APIキー and 取消す does not hold 取り消す, tc
 *     取得API金鑰 does not hold 取得 API 金鑰, and en Don’t save changes does
 *     not hold Don't save. A name repeats the shown key's spelling exactly.
 *   - **A class that hides from sight bound to an expression**
 *     (`[class.cdk-visually-hidden]`) or written as a variant (`md:sr-only`)
 *     is read as showing, which errs toward a hit, and an `sr-only` that a
 *     `focus:not-sr-only` beside it shows on focus is read as hidden, which
 *     errs toward a pass. Write the class literally where it always hides,
 *     and hold the name of a control whose words show at a width or on focus
 *     in the component's spec.
 *   - **The words of a control nested inside another**, outside a chip's own
 *     cells, are read as the outer one's shown words as well as its own, as
 *     they are where the outer one renders them in its label, a link inside a
 *     checkbox's, which errs toward a hit where it does not, a button inside
 *     an element with a button's role. Set such an inner control beside the
 *     outer one, outside it.
 *   - **The order of two keys a control shows** is not read: each is held on
 *     its own, so the name may hold them in another order. Write the name's
 *     sentence with them in the order they show, or hold the joined words in
 *     the component's spec.
 *   - **Two conditions that exclude each other in a way conditionsExclude
 *     does not read** are read as rendering together, which errs toward a
 *     hit; inside an element an `aria-labelledby` points at, such conditions
 *     are read in turn as well, and those conditionsApart reads only in turn,
 *     which errs toward a hit there too. Write them as conditionsExclude
 *     reads them, `c` and `!c` or `x === 'a'` and `x === 'b'`, or teach it
 *     the shape, with a case.
 *   - **An `@case` and an `@for`.** An `@case` adds no condition, so the keys
 *     of its cases are read as rendering together, which errs toward a hit,
 *     though inside an element an `aria-labelledby` points at they are read
 *     together in each state, which errs toward a pass; an `@if` under an
 *     `@for` inside the control or the element is read on its condition as
 *     written, though that may read the item. No control the rule reads, and
 *     no element an `aria-labelledby` it reads points at, holds an `@case` or
 *     an `@for` today; one that comes is held in its component's spec until
 *     blockState reads the block, with a case.
 *
 * A twelfth rule keeps a file input out of the element whose click opens it.
 * A file input's own click is the picker, and it bubbles out through every
 * element around the input, so an element whose `(click)` clicks an input
 * inside it is reached by the input's click too and asks for the picker a
 * second time, on every press. The upload area's zone had that shape before
 * ADR 0187, `(click)="browse(fileInput)"` around its input, and only the
 * browser's click-in-progress flag left the second request unanswered; the
 * Data page's import area sets its input beside the area for that reason.
 * The rule: an `<input>` whose literal `type` is `file` and that declares a
 * reference, `#ref` or `ref-ref`, stands inside no open element, at any
 * depth, a component's tag among them, whose `(click)` or `on-click` reads
 * that reference (readFileInputs, scanFileInputsInsideClick). The tags are
 * walked over the masked template with ANY_TAG, as the third rule walks
 * them, walkTemplate left to the rules that read blocks: a control-flow block
 * is no element and is read through, inline templates are read as `.html`
 * files are, and a commented-out tag is no tag.
 *
 *   - **Only the reference itself is read** (namesRead): a name after a `.`,
 *     a longer name that holds it and a quoted string are other names, so
 *     `picker.fileInput.click()`, `fileInputs.click()` and `log('fileInput')`
 *     read no `#fileInput`, while `browse(fileInput)`, which hands the
 *     reference to a method, reads it.
 *   - **A reference with a value names a directive** the input exports,
 *     `#f="ngModel"`, not the input, and is not read.
 *   - **A closing tag closes the innermost open element of its name** and
 *     every element opened inside it, and a void or self-closing element
 *     holds nothing.
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A reference read through a method** (`(click)="openPicker()"`, whose
 *     method clicks a `viewChild` of the input) is not read. Hand the
 *     reference to the method in the template, `(click)="openPicker(input)"`,
 *     so the rule reads it, or set the input beside the element.
 *   - **A reference read through an alias** (`@let picker = fileInput;`,
 *     then `(click)="picker.click()"`) is not read. Read the reference
 *     itself in the handler, `(click)="fileInput.click()"`.
 *   - **A click bound by a host listener or in TypeScript**, a `host`
 *     metadata `(click)` entry, an `@HostListener('click')` or a listener
 *     added in code, is not read. The upload area's zone answers a click on
 *     its host, so its input sits inside the element clicked, and onZoneClick
 *     guards itself, opening nothing for a click from inside a control of the
 *     zone's, the input's own among them, which its spec holds. Give such a
 *     handler that guard, with a case that lets the input's click through and
 *     counts the requests.
 *   - **A `<label>` that wraps the input, or names it by `for`**, clicks the
 *     input after the handlers of a click inside it have run, so an element
 *     inside the label, beside the input, whose `(click)` reads the
 *     reference asks twice, and no element around the input reads it. Make
 *     that element a button, whose click a label leaves alone, or set it
 *     outside the label.
 *   - **A `type` that is bound** (`[type]="'file'"`) or interpolated is not
 *     read. Write `type="file"` literally.
 *   - **A click the input stops on itself**, a
 *     `(click)="$event.stopPropagation()"` on the input, never reaches the
 *     element around it, which then asks once, and is still a hit. Set the
 *     input beside the element instead.
 *   - **A handler that reads the reference but opens nothing**,
 *     `(click)="f.value = null"`, or that guards on `$event.target`,
 *     `(click)="$event.target === zone && f.click()"`, is still a hit: the
 *     rule reads whether a handler reads the reference, not what it does with
 *     it, so the guard the host-listener entry above asks for does not clear
 *     a template's handler. Set the input beside the element.
 *   - **An element HTML closes implicitly**, a `<p>` before a `<div>` or an
 *     `<li>` before the next `<li>`, stays open here until an element around
 *     it closes, and a `<` with a letter after it in a block's parameters or
 *     an `@let`, `@if (a<b)`, reads as a tag that runs to the next `>`,
 *     swallowing a closing tag on its way. Write the closing tag, and put
 *     spaces around `<`.
 *
 * A thirteenth rule keeps a spinner inside a control from taking focus.
 * Material writes `tabindex="-1"` on every `mat-progress-spinner` host, and
 * `mat-spinner` is that component by another tag. A `tabindex` of any value
 * makes an element focusable, and a control's children are presentational: a
 * screen reader reads the button, not what stands in it, so a focusable
 * element inside one fails axe's `nested-interactive`. Every button that
 * swapped its words for a spinner while it waited failed it, and only while
 * it waited, when no axe pass was looking. The rule: a `<mat-spinner>`, a
 * `<mat-progress-spinner>` or a `<mat-progress-bar>` inside a control, at any
 * depth, carries `[attr.tabindex]="null"`, or the same binding spelled
 * `bind-attr.tabindex="null"`, which takes Material's attribute off
 * (readControlSpinners, scanFocusableSpinners). A control here is a
 * `<button>`, an `<a>` or an element with a literal `role="button"`
 * (holdsNoFocus). The tags are walked as the twelfth rule walks them, over
 * the masked template with a stack of open elements: a control-flow block is read through, so a
 * button inside an `@if` and a spinner inside a button's `@if` are both read,
 * and inline templates are read as `.html` files are.
 *
 *   - **A template is read where it is stamped** (controlsAround). A spinner
 *     in an `<ng-template #x>` stands in every control that holds an outlet
 *     naming `x`, `[ngTemplateOutlet]` or `*ngTemplateOutlet`, through any
 *     number of templates between, and is one hit at its own line however
 *     many controls stamp it. A name declared by two templates is taken for
 *     both. An outlet on the control itself stamps beside it, not in it.
 *   - **Only that binding passes.** A literal `tabindex`, whatever its
 *     value, still leaves the attribute on, and `[tabindex]` sets the DOM
 *     property, which writes the attribute back.
 *   - **`mat-progress-bar` is read as a spinner is**: Material gives it the
 *     same `tabindex="-1"`. No control in this tree holds one.
 *   - **`app-loading-spinner` is not read.** The shared spinner binds
 *     `[attr.tabindex]="null"` on each `mat-spinner` in its own template
 *     (src/app/shared/components/loading-spinner/loading-spinner.component.ts),
 *     so it takes no focus in a control; what a control must still give it is
 *     the fifteenth rule's, below. That template is read, but no control
 *     stands in it, so this rule passes it with the binding or without; the
 *     component's spec is what holds the binding.
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A spinner another component stamps** inside a control is not read:
 *     its template and the control's are walked apart. Bind the attribute in
 *     that component, as the shared spinner does, with a case in its spec.
 *   - **A template handed on some other way** is read where it is written:
 *     one an `*ngIf`'s `else` names, one a component takes through an input or
 *     a query, and one an outlet reaches by a name that is not the template's
 *     own reference, an `@let` or a member of the class. Bind the attribute
 *     in that template all the same.
 *   - **A role that is bound or set by a host** is not read as a control. The
 *     tenth rule fails a bound role, in a template or on a host; a literal
 *     `role: 'button'` in host metadata is left to the component's spec.
 *   - **A control of another kind** is not read: an element with another
 *     control's literal role, `link`, `tab` or `menuitem` among them, and a
 *     Material host that projects its content into the control it renders, a
 *     `mat-button-toggle`, a chip that acts or a
 *     `mat-expansion-panel-header`. Bind the attribute there all the same.
 *
 * A fourteenth rule holds a hidden flag to a control that opens it. A
 * `mat-icon` with a tooltip and a literal `aria-hidden="true"` is the shape
 * the fifth rule exempts: it takes no focus, and MatTooltip opens for a
 * pointer over its own host and for keyboard focus of its own host, so inside
 * a control its sentence opened for a mouse and a long press and never for
 * the keyboard that reached the control. Five flags had that shape: the
 * review card's date, currency and type flags and the form's two type flags.
 * The rule: such an icon inside a control stands in a control that carries
 * `appOpenFlagTooltip`, the attribute of the directive that opens the
 * tooltip when the keyboard reaches the control
 * (src/app/shared/directives/open-flag-tooltip.directive.ts), and the control
 * read is the innermost one around the icon (readControlFlags,
 * scanUnopenedFlags). A control here is what the sixth and ninth rules count
 * as one, a tag in CONTROL_TAGS, `mat-button-toggle` among them, or a literal
 * role in CONTROL_ROLE, not the thirteenth rule's narrower three. The tags
 * are walked as the thirteenth rule walks them, so an icon in the `@if` arm
 * of a control is read and inline templates are read as `.html` files are.
 *
 *   - **Only a literal `aria-hidden="true"`**, in either quote (FLAG_HIDDEN).
 *     A named tooltip icon, with `aria-hidden="false"`, is the fifth rule's
 *     and takes focus itself.
 *   - **Only the innermost control counts.** The attribute on a control
 *     further out does not open a flag for the control the keyboard lands on,
 *     and on an element that is no control it opens none.
 *   - **Only the whole attribute counts** (OPENS_FLAG): a longer name, or the
 *     name inside another attribute's value, is not it.
 *   - **One tooltip to a control** (scanSecondTooltips). The directive opens
 *     one MatTooltip, the first its query finds at any depth in the control,
 *     so a control with two flags, or with a flag beside another element's
 *     tooltip, opens one sentence and leaves the other shut. Such a flag is
 *     a hit whether its control opens it or not, unless the two stand in
 *     arms that never render at once (exclusiveArms).
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A hidden flag inside no control** is no hit: nothing here says where
 *     its sentence should open. Name it and give it a `tabindex`, as the fifth
 *     rule asks, or put it in the control it marks.
 *   - **A bound `aria-hidden`** is not read, as the first rule does not read
 *     one. Write the attribute literally.
 *   - **An icon with no `aria-hidden` of its own** is not read, though MatIcon
 *     hides it all the same: a tooltip icon with neither a name nor the
 *     attribute passes every rule here, in a control or out of one. Write
 *     `aria-hidden="true"` on a flag that stands in a control.
 *   - **A second tooltip that a repeat stamps, or one on the control
 *     itself**, is not counted: an `@for` around the flag is one tag here,
 *     and a tooltip on the control is no part of what the directive's query
 *     reads in it. Keep one tooltip to a control.
 *   - **The attribute is read, not the component's imports.** A component
 *     that carries `appOpenFlagTooltip` in its template and leaves
 *     OpenFlagTooltipDirective out of its imports passes here with a plain
 *     attribute that opens nothing; the component's spec, rendered with its
 *     own imports, is what holds that.
 *   - **A template stamped elsewhere** is read where it is written: a flag in
 *     an `<ng-template>` outside the control that stamps it is not read, and
 *     the directive's query does not find it there either. Write the flag
 *     inside its control.
 *   - **A role that is bound or set by a host** is not read as a control, as
 *     the thirteenth rule does not read one. Write the role literally, which
 *     the tenth rule asks of a bound one.
 *
 * A fifteenth rule keeps a shared spinner in a control from saying its words
 * twice. `app-loading-spinner` names its arc with its `message` and draws the
 * same words under it, and a control takes its name from all it holds, so the
 * receipt preview and `/data`'s dropzone each said their busy words twice.
 * With `[inControl]="true"` the component hides the arc from assistive
 * technology, and the drawn words alone name the control. The rule: an
 * `app-loading-spinner` inside a control, at any depth, carries exactly
 * `[inControl]="true"` and a `message`, bound or literal
 * (readControlSharedSpinners, scanDoubleNamingSpinners). The controls and the
 * walk are the thirteenth rule's: a `<button>`, an `<a>` and an element with
 * a literal `role="button"`.
 *
 *   - **Only that binding passes.** `false`, another expression, the literal
 *     `inControl` and `bind-inControl` are hits: the gate cannot say the arc
 *     is hidden.
 *   - **A template is read where it is stamped**, as the thirteenth rule
 *     reads one. A spinner stamped in two controls is let through only where
 *     each names itself.
 *   - **A message is needed.** With the arc hidden, the drawn `message` is
 *     all the spinner gives the control's name. A blank literal `message` is
 *     none, and neither is a `[message]` bound to an empty literal: `''`,
 *     `""`, `null` or `undefined`, in any parentheses (isEmptyLiteral).
 *   - **A control that names itself is let through** (namesItself). The rule
 *     is about a name computed from content, and a control with a literal
 *     `aria-label` or `aria-labelledby` that is not blank, or a bound one,
 *     takes none from what it holds: its spinner says nothing twice with
 *     `inControl` or without. A bound label that is an empty literal, or a
 *     ternary with a branch that is one, names nothing in some state, and the
 *     control is held to the rule. Only the innermost control's own label
 *     counts.
 *   - **A spinner outside any control is not this rule's**: its arc keeps its
 *     name.
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A bound message that is empty when drawn** passes: a method, a signal
 *     or a ternary that gives an empty string. Bind a catalog key through
 *     `translate`.
 *   - **A bound label that is empty when drawn** lets the spinner through, as
 *     does an `aria-labelledby` that points at an id nothing declares, which
 *     the seventh rule fails, or at an element inside the control. Bind a
 *     catalog key through `translate`, or give the spinner the binding all
 *     the same.
 *   - **A label nested deeper than one ternary** is not read for an empty
 *     branch, as absentWhen does not read one.
 *   - **A shared spinner another component stamps** inside a control is not
 *     read, as the thirteenth rule does not read one, and neither is a
 *     template handed on some other way than by an outlet. Give it the binding
 *     where it is written, with a case in that component's spec.
 *   - **A control of another kind, or a role bound or set by a host**, is not
 *     read, as the thirteenth rule does not read one.
 *
 * A sixteenth rule keeps a router link on something that is a link. RouterLink
 * takes any element: it listens for a click and writes `tabindex="0"`, and
 * gives no role, no answer to Enter and no address. A `<div routerLink>` is
 * then a stop the keyboard reaches and cannot press, which a screen reader
 * calls nothing. The rule: a `routerLink`, `[routerLink]` or
 * `bind-routerLink` stands on an `<a>`, an `<area>`, an `<svg:a>` or a
 * `<button>` (readRouterLinks, scanLinksOffAnchors). A control's literal role on another element does not
 * clear it, since the role answers no key either.
 *
 * What it cannot see, each limit with what to do about it:
 *
 *   - **A router link a host sets**, through `hostDirectives` or a component
 *     that binds one on its own host, and a click handler that calls
 *     `router.navigate`. Render an `<a>` in the template instead.
 *   - **What the link is for.** A `<button routerLink>` that reads as a link
 *     passes.
 *
 * Reference documentation lives in docs/accessibility.md.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

const SOURCE_DIR = 'src/app';
const DOC = 'docs/accessibility.md';
const SKIP_DIRS = new Set(['node_modules', 'dist', '.angular', 'coverage']);

/** The opening tag, which routinely spans several lines. */
const ICON_TAG = /<mat-icon\b([^>]*)>/g;

/**
 * Any spelling that gives the icon an accessible name: the explicit image
 * role, or an aria-label in literal, property or attribute-binding form.
 */
const NAMED = /role\s*=\s*"img"|aria-label/;

/**
 * A literal `aria-hidden="…"` attribute — the only thing MatIcon's
 * constructor reads. The lookbehind refuses a match that begins inside a
 * longer attribute name, one that only ends in `aria-hidden`:
 * `data-aria-hidden="…"` and the unbracketed `attr.aria-hidden="…"`. The
 * bracketed bound forms, `[attr.aria-hidden]=` and `[aria-hidden]=`, are no
 * match without it, for the `]` before their `=`.
 */
const LITERAL_HIDDEN = /(?<![\w.[-])aria-hidden\s*=\s*"/;

/** The opening tag of any of the three progress indicators. */
const PROGRESS_TAG = /<mat-(spinner|progress-bar|progress-spinner)\b([^>]*)>/g;

/**
 * Any spelling that names the indicator: a literal, property-bound or
 * attribute-bound `aria-label`, or `aria-labelledby` — which contains
 * `aria-label` as a substring, so the one test covers both.
 */
const PROGRESS_NAMED = /aria-label/;

/**
 * A literal `aria-hidden="true"`, and nothing looser than that. Unlike
 * MatIcon's constructor quirk above, nothing reads this attribute specially:
 * a bound `[attr.aria-hidden]` is just as invisible to a screen reader as
 * the literal form, but this gate cannot evaluate it, so it does not count —
 * and `aria-hidden="false"` is a value someone wrote on purpose, which this
 * rule takes at its word and still requires a name for.
 */
const PROGRESS_HIDDEN = /(?<![\w.[-])aria-hidden\s*=\s*"true"/;

/**
 * A tooltip on the tag: `matTooltip="…"` or `[matTooltip]="…"`. The lookbehind
 * rejects a longer name ending in it, and the `=` rejects the options that
 * extend it — `matTooltipPosition`, `matTooltipClass`, `[matTooltipDisabled]`.
 */
const TOOLTIP = /(?<![\w.-])(?:\[matTooltip\]|matTooltip)\s*=/;

/** A literal `aria-hidden="false"`: the icon is meant to be read. */
const LITERAL_VISIBLE = /(?<![\w.[-])aria-hidden\s*=\s*"false"/;

/**
 * A literal `tabindex="…"`. The bound spellings, `[tabindex]` and
 * `[attr.tabindex]`, are not literal and are rejected by the lookbehind.
 */
const LITERAL_TABINDEX = /(?<![\w.[-])tabindex\s*=\s*"/;

/**
 * Blanks comments while preserving every byte offset, so a line number taken
 * from the masked text still points at the real line. Handles `//`, `/* *​/`
 * and `<!-- -->`; a commented-out icon is not an icon.
 * (Copied from check-direction.mjs, which copied it from check-truncation.mjs
 * — each gate script stays runnable on its own.)
 */
export function maskComments(source) {
  let out = '';
  let i = 0;
  let state = 'code';
  let quote = '';
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    const four = source.slice(i, i + 4);
    if (state === 'code') {
      if (quote) {
        if (source[i] === '\\') { out += source.slice(i, i + 2); i += 2; continue; }
        if (source[i] === quote) quote = '';
        out += source[i]; i += 1; continue;
      }
      if (source[i] === '"' || source[i] === "'" || source[i] === '`') {
        quote = source[i]; out += source[i]; i += 1; continue;
      }
      if (two === '//') { state = 'line'; out += '  '; i += 2; continue; }
      if (two === '/*') { state = 'block'; out += '  '; i += 2; continue; }
      if (four === '<!--') { state = 'html'; out += '    '; i += 4; continue; }
      out += source[i]; i += 1; continue;
    }
    if (state === 'line') {
      if (source[i] === '\n') { state = 'code'; out += '\n'; i += 1; continue; }
      out += ' '; i += 1; continue;
    }
    if (state === 'block') {
      if (two === '*/') { state = 'code'; out += '  '; i += 2; continue; }
      out += source[i] === '\n' ? '\n' : ' '; i += 1; continue;
    }
    if (source.slice(i, i + 3) === '-->') { state = 'code'; out += '   '; i += 3; continue; }
    out += source[i] === '\n' ? '\n' : ' '; i += 1;
  }
  return out;
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

/**
 * Every named icon in one file's source that carries no literal
 * `aria-hidden`. Returns `{ line, attrs }` for each.
 */
export function scan(source) {
  const masked = maskComments(source);
  const hits = [];
  ICON_TAG.lastIndex = 0;
  let match;
  while ((match = ICON_TAG.exec(masked)) !== null) {
    const attrs = match[1];
    if (!NAMED.test(attrs)) continue;
    if (LITERAL_HIDDEN.test(attrs)) continue;
    hits.push({ line: lineOf(masked, match.index), attrs: attrs.replace(/\s+/g, ' ').trim() });
  }
  return hits;
}

/**
 * Every progress indicator in one file's source that carries no accessible
 * name and no literal `aria-hidden="true"`. Returns `{ line, tag, attrs }`
 * for each.
 */
export function scanProgress(source) {
  const masked = maskComments(source);
  const hits = [];
  PROGRESS_TAG.lastIndex = 0;
  let match;
  while ((match = PROGRESS_TAG.exec(masked)) !== null) {
    const attrs = match[2];
    if (PROGRESS_NAMED.test(attrs)) continue;
    if (PROGRESS_HIDDEN.test(attrs)) continue;
    hits.push({
      line: lineOf(masked, match.index),
      tag: `mat-${match[1]}`,
      attrs: attrs.replace(/\s+/g, ' ').trim(),
    });
  }
  return hits;
}

/**
 * Any opening or closing tag. The attribute part steps over quoted values
 * whole, so a binding such as `[class.wide]="a > b"` does not end the tag.
 * A name keeps the prefix of its namespace, so `<svg:a>` is no `<svg>`.
 */
const ANY_TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

/** Elements that never close, so they never hold an icon. */
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

/**
 * Every `mat-icon` inside a `mat-option` with an element between the two.
 * Returns `{ line, wrapper }` for each, `wrapper` being the element it sits
 * in.
 */
export function scanOptionIcons(source) {
  const masked = maskComments(source);
  const hits = [];
  let open = null;
  ANY_TAG.lastIndex = 0;
  let match;
  while ((match = ANY_TAG.exec(masked)) !== null) {
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    const selfClosing = /\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name);
    if (open === null) {
      if (!closing && !selfClosing && name === 'mat-option') open = [];
      continue;
    }
    if (closing) {
      if (open.length === 0) open = null;
      else open.pop();
      continue;
    }
    if (name === 'mat-icon' && open.length > 0) {
      hits.push({ line: lineOf(masked, match.index), wrapper: open[open.length - 1] });
    }
    if (!selfClosing) open.push(name);
  }
  return hits;
}

/**
 * A structural directive that stamps its element once per item. A table's
 * header and footer defs render once, so they are not listed.
 */
const REPEAT_DIRECTIVE = /\*(ngFor|cdkVirtualFor|matCellDef|matRowDef|cdkCellDef|cdkRowDef)\b/;

/** MatMenuTrigger's selector, in either spelling. */
const MENU_TRIGGER = /\bmatMenuTriggerFor\b|\bmat-menu-trigger-for\b/;

/**
 * Each `aria-label` in a tag — literal, property-bound or attribute-bound —
 * with its value. `aria-labelledby` is not followed by `=` and never matches.
 */
const ARIA_LABEL = /(?:\[(?:attr\.)?aria-label\]|(?<![\w.[-])aria-label)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** The catalog key that names no item, closed by its quote so `moreActionsFor` is not it. */
const ITEMLESS_KEY = /(['"])common\.moreActions\1/;

/** An `@for` header's item: `(card of cards(); track card)` gives `card`. */
const FOR_ITEM = /^\s*\(\s*([A-Za-z_$][\w$]*)\s+of\b/;

/** An `@switch` header's subject, the expression inside its parentheses. */
const SWITCH_SUBJECT = /^\s*\(([\s\S]*)\)\s*$/;

/**
 * An `@if` header's condition, `(c; as v)` giving `c`, with the parentheses
 * that wrap it whole taken off and each run of blanks read as one
 * (normalCondition); undefined when the header is not one parenthesised
 * expression.
 */
function conditionOf(header) {
  const whole = header.trim();
  if (!whole.startsWith('(') || unwrapParentheses(whole) === whole) return undefined;
  const inner = whole.slice(1, -1);
  const alias = topLevelIndex(inner, (i) => inner[i] === ';');
  return normalCondition(alias < 0 ? inner : inner.slice(0, alias));
}

/** A condition or a conjunct as conditionsExclude compares it: unwrapped, its blanks read as one. */
const normalCondition = (condition) => unwrapParentheses(condition).replace(/\s+/g, ' ');

/**
 * The frame a block opens, from its keyword, its header, the frames open
 * around it and the block frame the same run of text closed last, as
 * readBlocks describes. An `@if` keeps its condition (conditionOf) when no
 * `<ng-template>`, whose `let-` context differs from stamp to stamp and may
 * shadow a member of the component, and no
 * repeat is open around it, since inside one a condition may read the item,
 * which differs from card to card. An `@case` or `@default` opens the body of
 * its `group`, the bodiless heads before it (readBlockHead's `grouped`), each
 * `{ keyword, at }`: a group holding an `@default` is the default, and one of
 * cases only, on the item, lifts the `@for` with every member's `at` in
 * `caseAts`, so the tally counts each of its cases.
 */
function openBlock(keyword, header, frames, { casesApart, at, closed, group = [] }) {
  if (keyword === 'for') {
    return { element: null, repeat: true, at, item: FOR_ITEM.exec(header)?.[1] ?? null };
  }
  if (keyword === 'switch') {
    const subject = SWITCH_SUBJECT.exec(header)?.[1].trim() ?? null;
    const nearest = frames.findLast((frame) => frame.repeat);
    const onItem = nearest?.element === null && nearest.item !== null && nearest.item === subject;
    return { element: null, repeat: false, at, subject, on: onItem ? nearest : null };
  }
  if (keyword === 'if') {
    const condition = frames.some((frame) => frame.repeat || frame.element === 'ng-template') ? undefined : conditionOf(header);
    return { element: null, repeat: false, at, chainAt: at, ...(condition === undefined ? {} : { condition }) };
  }
  if (keyword === 'else') {
    return { element: null, repeat: false, at, chainAt: closed?.chainAt ?? at };
  }
  if (keyword === 'case' || keyword === 'default') {
    const parent = frames.at(-1);
    const switchAt = parent?.subject === undefined ? at : parent.at;
    const onItem = Boolean(parent?.on);
    const members = [...group, { keyword, at }];
    if (casesApart && onItem && members.every((member) => member.keyword === 'case')) {
      const caseAts = members.map((member) => member.at);
      return { element: null, repeat: false, at, switchAt, onItem, lifts: parent.on, caseAts };
    }
    return { element: null, repeat: false, at, switchAt, onItem };
  }
  return { element: null, repeat: false, at };
}

/**
 * The arms a frame puts an element in: `{ chainAt, armAt }`, `chainAt`
 * naming the `@if` or `@switch` by where its `@` sits and `armAt` the branch
 * by its own, for an `@if`, `@else if` or `@else` and for an `@case` or
 * `@default`; and for a `<mat-step>` of a stepper, `chainAt` naming the
 * stepper and `armAt` the step, each by its tag's offset (elementFrame),
 * and for a `<mat-tab>` of a tab group, the group and the tab so.
 * An `@if`'s arm carries its `condition` too, when its frame kept
 * one (openBlock). The cases of a switch on the nearest `@for`'s own item are
 * no arms: every item renders its own case, so two of them show at once on
 * two cards. Null for any other frame.
 */
function armOf(frame) {
  if (frame.chainAt !== undefined) {
    const arm = { chainAt: frame.chainAt, armAt: frame.at };
    return frame.condition === undefined ? arm : { ...arm, condition: frame.condition };
  }
  if (frame.switchAt !== undefined && !frame.onItem) return { chainAt: frame.switchAt, armAt: frame.at };
  return null;
}

/**
 * What follows `@default` in Angular's exhaustive default, `@default never;`,
 * as the compiler spells it: blanks on one line, then `never`.
 */
const DEFAULT_NEVER = /^[^\S\r\n]+never\b/;

/**
 * The elements MatStepper renders as, its selector being `mat-stepper,
 * mat-vertical-stepper, mat-horizontal-stepper, [matStepper]`: the three tags
 * here, the attribute in STEPPER_ATTRIBUTE.
 */
const STEPPER_TAGS = new Set(['mat-stepper', 'mat-vertical-stepper', 'mat-horizontal-stepper']);

/** MatStepper's attribute selector, `matStepper`, written as an attribute's name on an element. */
const STEPPER_ATTRIBUTE = /(?:^|\s)matStepper(?=[\s=/]|$)/;

/**
 * MatStepLabel's selector, `matStepLabel`, and MatTabLabel's, `mat-tab-label`
 * or `matTabLabel`, as an attribute's name on an `<ng-template>` or as a
 * structural one, as `*matStepLabel`: what it marks is a step's label, which
 * the stepper draws in the step's header, or a tab's, which the tab group
 * draws in its header, the name it matches saying which.
 */
const HEADER_LABEL = /(?:^|\s)\*?(matStepLabel|mat-tab-label|matTabLabel)(?=[\s=/]|$)/;

/**
 * The frame an opening tag pushes onto walkTemplate's stack: `{ element,
 * repeat }`, with what the stepper and tab group reading needs. A stepper
 * (STEPPER_TAGS, STEPPER_ATTRIBUTE) records where it opens, `at`. A
 * `<mat-step>` inside one of its template is an arm of it, `chainAt` the
 * innermost stepper open around it and `at` its own offset (armOf):
 * MatStepper stamps each step's content into a container of its own and
 * binds `inert` to every container but the selected step's, which it also
 * hides, so a control in one step never shows beside a control in another.
 * A step's label (HEADER_LABEL) records the step it labels, `labels`: the
 * stepper draws it in that step's header, beside every other step's header,
 * so what it holds is in no arm of that step (walkTemplate). A
 * `<mat-tab-group>`, its `<mat-tab>`s and a tab's label are read so too:
 * MatTabGroup detaches the body of every tab but the selected one unless
 * `preserveContent` keeps it, and binds `inert` and `aria-hidden` to every
 * body it does not show, while its header draws each tab's label beside the
 * others.
 */
function elementFrame(name, attrs, repeat, at, frames) {
  const frame = { element: name, repeat };
  if (STEPPER_TAGS.has(name) || STEPPER_ATTRIBUTE.test(attrs)) return { ...frame, at, stepper: true };
  if (name === 'mat-tab-group') return { ...frame, at, tabs: true };
  if (name === 'mat-step' || name === 'mat-tab') {
    const holder = frames.findLast((open) => (name === 'mat-tab' ? open.tabs : open.stepper));
    return holder ? { ...frame, at, chainAt: holder.at } : frame;
  }
  const label = HEADER_LABEL.exec(attrs)?.[1];
  if (label) return { ...frame, labels: frames.findLast((open) => open.element === (label === 'matStepLabel' ? 'mat-step' : 'mat-tab')) };
  return frame;
}

/** The head that makes the `@case` or `@default` before it bodiless: another `@case` or `@default`. */
const GROUPED_HEAD = /^@(?:case|default)\b/;

/**
 * The head of the block whose `@` sits at `i` in a run with its
 * interpolations set aside: `{ keyword, header, opens, next }`, `opens` being
 * whether a body follows and `next` where reading carries on, or null when no
 * keyword follows the `@`. A head runs to the first `{` outside its
 * parentheses, but two open nothing and end at their `;`: `@let name =
 * expression;`, which declares a value, and the exhaustive `@default never;`,
 * which has no body (the compiler proves that some `@case` matches), its
 * keyword read as the compiler names it, `'default never'`. And an `@case` or
 * `@default` that another `@case` or `@default` follows before any `{`
 * (GROUPED_HEAD) has no body either: Angular groups it with the next head
 * that has one, `@case ('a') @case ('b') { … }` rendering the one body for
 * both, so it ends where that head begins and is marked `grouped`. readBlocks
 * and readTree both read heads through it, and carry a grouped head on to the
 * head that opens the group's body.
 */
function readBlockHead(plain, i) {
  const keyword = /^@(\w+)/.exec(plain.slice(i));
  if (!keyword) return null;
  const from = i + keyword[0].length;
  const exhaustive = keyword[1] === 'default' && DEFAULT_NEVER.test(plain.slice(from));
  if (keyword[1] === 'let' || exhaustive) {
    const end = plain.indexOf(';', from);
    const to = end < 0 ? plain.length : end;
    const name = exhaustive ? 'default never' : keyword[1];
    return { keyword: name, header: plain.slice(from, to), opens: false, next: to + 1 };
  }
  const groups = keyword[1] === 'case' || keyword[1] === 'default';
  let depth = 0;
  let j = from;
  for (; j < plain.length; j++) {
    if (plain[j] === '(') depth++;
    else if (plain[j] === ')') depth--;
    else if (plain[j] === '{' && depth === 0) break;
    else if (groups && depth === 0 && plain[j] === '@' && GROUPED_HEAD.test(plain.slice(j))) {
      return { keyword: keyword[1], header: plain.slice(from, j), opens: false, grouped: true, next: j };
    }
  }
  return { keyword: keyword[1], header: plain.slice(from, j), opens: j < plain.length, next: j + 1 };
}

/**
 * Reads the control-flow syntax in one run of text between two tags, pushing
 * a frame onto `frames` for each block it opens and removing one for each `}`.
 * `@for` opens a repeating block; any other `@name … {` (`@if`, `@else`,
 * `@empty`, `@switch`, `@case`, `@defer`, …) a plain one; an `@let` and an
 * `@default never;` open none (readBlockHead), and a bodiless `@case` or
 * `@default` (readBlockHead's `grouped`) opens none of its own but joins the
 * group whose body the next head opens. Interpolations are blanked first,
 * because their braces are expressions; Angular rejects a bare `{`, `}` or
 * `@` in text, so what remains is block syntax.
 *
 * An `@for` frame records its item's name, and an `@switch` frame its
 * subject, with `on` set to the `@for` frame whose item it is when the
 * nearest repeat around the switch is that `@for`. With `casesApart`, an
 * `@case` under such a switch `lifts` that `@for`: it renders for the one
 * item that matches, so its contents are stamped once. A group of cases
 * lifts it too, its frame listing each member in `caseAts`. `@default`, and
 * a group holding one, lifts nothing, since every other item lands in it.
 * `base` is the run's offset in the template, so `at` names each block by
 * where its `@` sits.
 *
 * Each arm of a conditional records its chain, `chainAt`: an `@if` its own
 * `at`, and an `@else` or `@else if` the chain of the arm this run of text
 * closed last, which is the arm before it. An `@if` outside every repeat
 * and every `<ng-template>` records its `condition` too (conditionOf), for
 * the reasons openBlock gives. Each `@case` and `@default`
 * records its switch's `at` as `switchAt`, and `onItem` when that switch is
 * on the nearest `@for`'s own item. armOf reads them.
 */
function readBlocks(text, frames, { casesApart = false, base = 0 } = {}) {
  const plain = text.replace(/\{\{[\s\S]*?\}\}/g, (body) => ' '.repeat(body.length));
  let closed = null;
  let group = [];
  let i = 0;
  while (i < plain.length) {
    if (plain[i] === '@') {
      const head = readBlockHead(plain, i);
      if (!head) { i += 1; continue; }
      if (head.grouped) group.push({ keyword: head.keyword, at: base + i });
      else {
        if (head.opens) frames.push(openBlock(head.keyword, head.header, frames, { casesApart, at: base + i, closed, group }));
        group = [];
      }
      i = head.next;
      continue;
    }
    if (plain[i] === '}') {
      for (let k = frames.length - 1; k >= 0; k--) {
        if (frames[k].element === null) {
          [closed] = frames.splice(k, 1);
          break;
        }
      }
    }
    i += 1;
  }
}

/**
 * Walks a template's opening tags in order, calling
 * `visit({ name, attrs, line, at, repeated, inTemplate, cases, arms, inMenu,
 * repeatedInMenu })` for each, `at` being the tag's offset in the template
 * (readOwnTexts keys on it). `repeated` is true when the element is stamped
 * once per item within this template: inside an `@for` block, or on or under
 * an element carrying a repeating structural directive. `inTemplate` is true
 * when an `<ng-template>` is open around it.
 *
 * With `casesApart`, an `@case` on the nearest `@for`'s own item holds that
 * `@for` apart (readBlocks), so an element under it is not repeated by it,
 * and `cases` lists each such `@case` around the element, outermost first, as
 * `{ switchAt, caseAt, forAt }`, `forAt` naming the `@for` it lifts by where
 * its `@` sits, each case of a group listed on its own. Without it, `cases`
 * is empty and every `@for` repeats.
 *
 * `arms` is the element's arm ancestry, outermost first: each branch of a
 * conditional or a switch around it, and each `<mat-step>` of a stepper
 * and `<mat-tab>` of a tab group (elementFrame), as `{ chainAt, armAt }`,
 * an `@if`'s with its `condition` when it kept one (armOf). An element in a
 * step's or a tab's label, or one that is the label, takes no arm of the
 * step or tab it labels, since the stepper or the group draws the label in
 * its header, beside every other's. Two elements show at once
 * only if no `@if` condition of one excludes one of the other's and, at the
 * deepest chain both sit in, they sit in the same arm (exclusiveArms).
 *
 * `inMenu` is true when a `<mat-menu>` is open around the element, and
 * `repeatedInMenu` when a repeat inside the innermost such menu, or the
 * element's own repeating directive, stamps it there: every copy then sits in
 * the one panel the menu opens.
 */
export function walkTemplate(source, visit, { casesApart = false } = {}) {
  const masked = maskComments(source);
  const frames = [];
  const tag = new RegExp(ANY_TAG.source, 'g');
  let last = 0;
  let match;
  while ((match = tag.exec(masked)) !== null) {
    readBlocks(masked.slice(last, match.index), frames, { casesApart, base: last });
    last = tag.lastIndex;
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = frames.map((frame) => frame.element).lastIndexOf(name);
      if (at >= 0) frames.length = at;
      continue;
    }
    const repeat = REPEAT_DIRECTIVE.test(attrs);
    const cases = frames.filter((frame) => frame.lifts);
    const lifted = new Set(cases.map((frame) => frame.lifts));
    const menuAt = frames.findLastIndex((frame) => frame.element === 'mat-menu');
    const repeatAt = frames.findLastIndex((frame) => frame.repeat && !lifted.has(frame));
    const own = elementFrame(name, attrs, repeat, match.index, frames);
    const labelled = new Set([...frames, own].map((frame) => frame.labels));
    visit({
      name,
      attrs,
      line: lineOf(masked, match.index),
      at: match.index,
      repeated: repeat || repeatAt >= 0,
      inTemplate: frames.some((frame) => frame.element === 'ng-template'),
      cases: cases.flatMap((frame) =>
        frame.caseAts.map((caseAt) => ({ switchAt: frame.switchAt, caseAt, forAt: frame.lifts.at }))
      ),
      arms: frames
        .filter((frame) => !labelled.has(frame))
        .map(armOf)
        .filter((arm) => arm !== null),
      inMenu: menuAt >= 0,
      repeatedInMenu: menuAt >= 0 && (repeat || repeatAt > menuAt),
    });
    const selfClosing = /\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name);
    if (!selfClosing) frames.push(own);
  }
}

/** An icon the fifth rule is about: a tooltip, a name and a literal `aria-hidden="false"`. */
function isTooltipFlag(name, attrs) {
  return name === 'mat-icon' && TOOLTIP.test(attrs) && NAMED.test(attrs) && LITERAL_VISIBLE.test(attrs);
}

/**
 * Every named, un-hidden `mat-icon` that carries a tooltip and no literal
 * `tabindex`, outside any `<ng-template>`. Returns `{ line, attrs }` for each.
 */
export function scanTooltipIcons(source) {
  const hits = [];
  walkTemplate(source, ({ name, attrs, line, inTemplate }) => {
    if (!isTooltipFlag(name, attrs) || inTemplate) return;
    if (LITERAL_TABINDEX.test(attrs)) return;
    hits.push({ line, attrs: attrs.replace(/\s+/g, ' ').trim() });
  });
  return hits;
}

/** True when one of the tag's `aria-label`s is drawn from the item-less key. */
function itemlessName(attrs) {
  for (const label of attrs.matchAll(ARIA_LABEL)) {
    if (ITEMLESS_KEY.test(label[1] ?? label[2])) return true;
  }
  return false;
}

/**
 * Every menu trigger named by the item-less key that is stamped once per
 * item: inside a repeat in this template, or anywhere in it when
 * `componentRepeated` says another template repeats the component it belongs
 * to. Returns `{ line, tag, attrs }` for each.
 */
export function scanMenuTriggers(source, componentRepeated = false) {
  const hits = [];
  walkTemplate(source, ({ name, attrs, line, repeated }) => {
    if (!MENU_TRIGGER.test(attrs)) return;
    if (!repeated && !componentRepeated) return;
    if (!itemlessName(attrs)) return;
    hits.push({ line, tag: name, attrs: attrs.replace(/\s+/g, ' ').trim() });
  });
  return hits;
}

/**
 * The elements the sixth and ninth rules count as controls by their tag alone.
 * A datepicker's toggle renders the button a screen reader lands on, and its
 * `aria-label` input names that button, so a bare key there is the button's
 * whole name; it takes no name from what it holds (TEXT_NAMED_TAGS). A button
 * toggle, a chip option and a chip row, each chip in either of Material's tag
 * spellings (CHIP_TAGS), render the control a user acts on too, each named by
 * what it projects into it or by its inputs (TOGGLE_NAMES, CHIP_NAMES); a
 * static `mat-chip` is no action and is not among them.
 */
const CONTROL_TAGS = new Set([
  'a', 'button', 'input', 'select', 'textarea',
  'mat-select', 'mat-checkbox', 'mat-slide-toggle', 'mat-radio-button', 'mat-datepicker-toggle',
  'mat-button-toggle', 'mat-chip-option', 'mat-chip-row', 'mat-basic-chip-option', 'mat-basic-chip-row',
]);

/** A literal `role` that makes any element a control, its value in either quote. */
const CONTROL_ROLE = /(?<![\w.[-])role\s*=\s*(["'])(?:button|link|checkbox|switch|radio|menuitem|tab)\1/;

/**
 * Each `aria-label` in a tag with its value, the first group saying how it is
 * written: `[attr.aria-label]` or `[aria-label]` bound, `aria-label` literal.
 */
const LABEL_ATTR = /(\[(?:attr\.)?aria-label\]|(?<![\w.[-])aria-label)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** A quoted catalog key and nothing else, in either quote. */
const QUOTED_KEY = /^(['"])([\w.-]+)\1$/;

/** A literal label's one interpolation, when the label is that and nothing else. */
const ONE_INTERPOLATION = /^\s*\{\{([^{}]*)\}\}\s*$/;

/**
 * The expression reader's one scan: hands `visit(i, depth)` each index of
 * `expression` outside every quoted string, `depth` counting the brackets
 * (`(`, `[`, `{`) open there, a closing bracket's own index read once it has
 * closed. A quote is stepped over whole, escapes included, so a `?`, `:` or
 * `|` inside a string literal is never read. Returns the first index `visit`
 * accepts, or -1.
 */
function scanOutsideQuotes(expression, visit) {
  let depth = 0;
  let quote = '';
  for (let i = 0; i < expression.length; i++) {
    const char = expression[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }
    if (char === '(' || char === '[' || char === '{') depth += 1;
    else if (char === ')' || char === ']' || char === '}') depth -= 1;
    if (visit(i, depth)) return i;
  }
  return -1;
}

/** The first index outside every quote and bracket of `expression` that `found` accepts, or -1. */
const topLevelIndex = (expression, found) => scanOutsideQuotes(expression, (i, depth) => depth === 0 && found(i));

/**
 * An expression with the parentheses that wrap it whole taken off, as often
 * as they are doubled, and trimmed: `(('k' | translate))` gives `'k' |
 * translate`. Parentheses that open and close apart, as in `(a) || (b)`, are
 * no pair around the whole and stay.
 */
function unwrapParentheses(expression) {
  let inner = expression.trim();
  while (inner.startsWith('(') && topLevelIndex(inner, (i) => inner[i] === ')') === inner.length - 1) {
    inner = inner.slice(1, -1).trim();
  }
  return inner;
}

/** Where an expression's first top-level pipe stands, a `||` being none, or -1. */
const topLevelPipe = (expression) =>
  topLevelIndex(expression, (i) => expression[i] === '|' && expression[i + 1] !== '|' && expression[i - 1] !== '|');

/**
 * An expression's top-level conditional, `{ condition, whenTrue, whenFalse }`,
 * each trimmed, or null when it has none: the first `?` outside every quote
 * and bracket that is no `?.` and no half of a `??`, and the `:` that answers
 * it, a ternary nested in the first branch answering its own `:` first. A
 * ternary nested in the last branch is that branch's (the conditional reads
 * right to left), so a nested one is read by splitting each branch again.
 */
function splitTernary(expression) {
  const isQuestion = (i) =>
    expression[i] === '?' && expression[i + 1] !== '.' && expression[i + 1] !== '?' && expression[i - 1] !== '?';
  const question = topLevelIndex(expression, isQuestion);
  if (question < 0) return null;
  let nested = 0;
  const colon = topLevelIndex(expression, (i) => {
    if (i <= question) return false;
    if (isQuestion(i)) nested += 1;
    else if (expression[i] === ':') {
      if (nested === 0) return true;
      nested -= 1;
    }
    return false;
  });
  if (colon < 0) return null;
  return {
    condition: expression.slice(0, question).trim(),
    whenTrue: expression.slice(question + 1, colon).trim(),
    whenFalse: expression.slice(colon + 1).trim(),
  };
}

/**
 * The keys an expression that a single pipe translates consists of: one
 * quoted key, or a ternary of such keys nested to any depth, in any
 * parentheses that wrap it or a branch whole (unwrapParentheses,
 * splitTernary), its keys joined `k1 : k2 : …` in the order they stand. Null
 * when any branch is something else.
 */
function quotedKeysOf(expression) {
  const whole = unwrapParentheses(expression);
  const key = QUOTED_KEY.exec(whole)?.[2];
  if (key) return key;
  const ternary = splitTernary(whole);
  if (!ternary) return null;
  const whenTrue = quotedKeysOf(ternary.whenTrue);
  const whenFalse = quotedKeysOf(ternary.whenFalse);
  return whenTrue && whenFalse ? `${whenTrue} : ${whenFalse}` : null;
}

/**
 * The key a bound expression consists of when it names no item, read by one
 * expression reader: parentheses that wrap the expression or a branch whole
 * are taken off (unwrapParentheses), and a top-level ternary is split at its
 * own `?` and `:` (splitTernary). Bare is one quoted key piped through
 * translate with no parameters, `'k' | translate`; a ternary each of whose
 * branches is bare, nested to any depth, `c ? ('a' | translate) : d ? ('b' |
 * translate) : ('c' | translate)`; and a ternary of quoted keys, nested to any
 * depth, piped once after it, `(c ? 'a' : 'b') | translate` (quotedKeysOf).
 * Each gives every copy one of its names and is no better than one key. The
 * keys are reported together in the order they stand, `k1 : k2 : …`. A pipe
 * in the condition is a parse error in Angular and is read as not bare; one
 * after the `:` pipes only the last branch: `c ? 'a' : 'b' | translate`
 * leaves its first branch a raw key, which is not bare. A first
 * branch piped without parentheses is not read, since Angular takes the `:`
 * after its pipe for a parameter and rejects the spelling. A key or a pipe
 * with parameters has a slot for the item, so is not bare. Null otherwise.
 */
function bareKeyOf(expression) {
  const whole = unwrapParentheses(expression);
  const ternary = splitTernary(whole);
  if (ternary && topLevelPipe(ternary.condition) < 0) {
    if (topLevelPipe(ternary.whenTrue) >= 0) return null;
    const whenTrue = bareKeyOf(ternary.whenTrue);
    const whenFalse = bareKeyOf(ternary.whenFalse);
    return whenTrue && whenFalse ? `${whenTrue} : ${whenFalse}` : null;
  }
  const pipe = topLevelPipe(whole);
  if (pipe < 0 || !/^\s*translate\s*$/.test(whole.slice(pipe + 1))) return null;
  return quotedKeysOf(whole.slice(0, pipe));
}

/**
 * The key a tag's `aria-label` consists of when it names no item, with the
 * label's offset in `attrs`; null otherwise. Bare is one quoted key piped
 * with no parameters, or a ternary of such keys, nested to any depth, piped
 * once after it or in each branch, in any parentheses that wrap it or a
 * branch whole (bareKeyOf), either bound or as a literal that is one
 * interpolation. A ternary with parameters on any branch, or on the pipe
 * after it, is not bare.
 */
function bareKeyLabel(attrs) {
  for (const label of attrs.matchAll(LABEL_ATTR)) {
    const value = label[2] ?? label[3];
    const expression = label[1].startsWith('[') ? value : ONE_INTERPOLATION.exec(value)?.[1];
    const key = expression === undefined ? null : bareKeyOf(expression);
    if (key) return { key, index: label.index };
  }
  return null;
}

/**
 * The controls whose name can come from what they hold. An input, a select
 * and a textarea are named by a label or an attribute, never by their content;
 * an element with a control's literal `role` (CONTROL_ROLE) is read too.
 */
const TEXT_NAMED_TAGS = new Set([
  'a', 'button', 'mat-checkbox', 'mat-slide-toggle', 'mat-radio-button',
  'mat-button-toggle', 'mat-chip-option', 'mat-chip-row', 'mat-basic-chip-option', 'mat-basic-chip-row',
]);

/** A literal `aria-hidden="true"` among a tag's attributes, read as an attribute and never inside another's value. */
const literallyHidden = (attrs) =>
  attributesOf(attrs).some(({ name, value }) => name === 'aria-hidden' && value === 'true');

/**
 * An `aria-hidden` bound to an expression, in brackets or with `bind-`, which
 * hides the element in some states and not in others.
 */
const BOUND_HIDDEN = new Set(['[attr.aria-hidden]', '[aria-hidden]', 'bind-attr.aria-hidden', 'bind-aria-hidden']);

/**
 * True when a tag's `aria-hidden` is bound: in brackets or with `bind-`
 * (BOUND_HIDDEN), or a literal that interpolates
 * (`aria-hidden="{{ hidden() }}"`), which Angular binds the same way, as
 * bareKeyLabel reads an interpolated `aria-label`. Which states the expression
 * hides the element in is not read, a constant `"true"` included.
 */
const hiddenWhenBound = (attrs) =>
  attributesOf(attrs).some(
    ({ name, value }) =>
      value !== undefined && (BOUND_HIDDEN.has(name) || (name === 'aria-hidden' && value.includes('{{')))
  );

/**
 * The expression a tag's one bound `aria-hidden` (hiddenWhenBound) hides it
 * on: the binding's value, or a literal's one interpolation. Null when the tag
 * carries none, or more than one, or a literal with more than that in it.
 */
const hiddenOn = (attrs) => {
  const bound = attributesOf(attrs).filter(
    ({ name, value }) =>
      value !== undefined && (BOUND_HIDDEN.has(name) || (name === 'aria-hidden' && value.includes('{{')))
  );
  if (bound.length !== 1) return null;
  const [{ name, value }] = bound;
  return BOUND_HIDDEN.has(name) ? value : (ONE_INTERPOLATION.exec(value)?.[1] ?? null);
};

/** Elements with a hyphen that are no component: what they hold is read, or nothing is. */
const NOT_COMPONENTS = new Set(['ng-container', 'ng-template', 'mat-icon']);

/**
 * True when an `<img>`'s alt, `name` being how it is spelled, reads alike on
 * every copy of its control: a literal with no interpolation, or one bare key
 * (bareKeyOf), bound or as a literal that is one interpolation. Such an alt
 * is no more than literal words beside the control's text.
 */
const constantAlt = (name, value) => {
  const expression = name.startsWith('[') ? value : value.includes('{{') ? ONE_INTERPOLATION.exec(value)?.[1] : null;
  return expression === null || (expression !== undefined && bareKeyOf(expression) !== null);
};

/**
 * True when an element adds to the name of the control it sits in, beside any
 * text, with something that may tell one copy from another: an `<img>` whose
 * alt is not empty and not constant (constantAlt); an element that a binding
 * or a template outlet fills (filledBy), an `<ng-container>` among them, as
 * the eighth rule reads one (heldBy), but a `mat-icon`, which MatIcon hides
 * with what fills it; and a component, any tag with a hyphen but those
 * NOT_COMPONENTS lists, an `<ng-content>` among them. Each holds words this
 * template does not. None adds when it carries a literal `aria-hidden="true"`.
 */
const addsToName = (name, attrs) =>
  !literallyHidden(attrs) &&
  (name === 'img'
    ? attributesOf(attrs).some(({ name: attr, value }) => ALT_NAMES.has(attr) && value && !constantAlt(attr, value))
    : (filledBy(attrs) && name !== 'mat-icon') || (name.includes('-') && !NOT_COMPONENTS.has(name)));

/**
 * What readOwnTexts adds to a control's runs where an element adds to its
 * name (addsToName): a mark no template text holds, so ownTextKey reads the
 * keys beside it as not the control's whole text.
 */
const BESIDE_THE_TEXT = ' \u0001 ';

/**
 * The classes that hide an element from sight and leave its words in the
 * name, the CDK's and Tailwind's: what such an element holds stands in a name
 * read from it and on no screen.
 */
const SIGHT_HIDING_CLASSES = new Set(['cdk-visually-hidden', 'sr-only']);

/**
 * True when a tag's literal `class` lists one of SIGHT_HIDING_CLASSES. A
 * class bound to an expression, or written as a variant (`md:sr-only`), is
 * not read.
 */
const hiddenFromSight = (attrs) =>
  attributesOf(attrs).some(
    ({ name, value }) =>
      name === 'class' && value !== undefined && value.split(/\s+/).some((token) => SIGHT_HIDING_CLASSES.has(token))
  );

/** The chips Material renders as a row, with a leading cell for an edit button. */
const CHIP_ROW_TAGS = new Set(['mat-chip-row', 'mat-basic-chip-row']);

/**
 * True when an element written directly inside a chip (CHIP_TAGS), `parent`
 * being the tag it is read as (controlTag), is one the chip projects into a cell of its own,
 * outside the action its name lands on, as Material's chips select them
 * (chips.mjs): a `<mat-chip-trailing-icon>`, a `matChipRemove` or a
 * `matChipTrailingIcon` into its trailing cell, and a `matChipEdit` into a
 * chip row's leading cell. One written deeper is projected with the chip's
 * own words, and is not.
 */
const inChipCell = (parent, name, attrs) =>
  CHIP_TAGS.has(parent) &&
  (name === 'mat-chip-trailing-icon' ||
    attributesOf(attrs).some(
      ({ name: attr }) =>
        attr === 'matChipRemove' || attr === 'matChipTrailingIcon' || (attr === 'matChipEdit' && CHIP_ROW_TAGS.has(parent))
    ));

/**
 * The keys a control's own text consists of when it names no item, or null.
 * `runs` are the runs of template text the control holds. Control-flow syntax
 * is taken out, with each interpolation set aside first, since its braces
 * are an expression's, as readTree sets them aside; the text is bare when it
 * holds at least one interpolation, every one is a key with no parameters or
 * a ternary of such keys, piped through translate (bareKeyOf), and nothing
 * beside them adds to the name (BESIDE_THE_TEXT). Literal words may stand
 * beside them, alike on every copy. The keys of every interpolation, in any
 * branch, are reported together in the order they stand, each once,
 * `k1 : k2 : …`, as a ternary's are (keysOf).
 */
function ownTextKey(runs) {
  const interpolations = [];
  const plain = runs
    .join(' ')
    .replace(/\{\{([\s\S]*?)\}\}/g, (_, body) => {
      interpolations.push(body);
      return ` \u0000${interpolations.length - 1}\u0000 `;
    })
    .replace(/@(?:let\b|default[^\S\r\n]+never\b)[^;]*;/g, ' ')
    .replace(/@\w+[^{]*\{/g, ' ')
    .replace(/[{}]/g, ' ')
    .trim();
  if (interpolations.length === 0 || plain.includes(BESIDE_THE_TEXT.trim())) return null;
  const keys = [];
  for (const [, index] of plain.matchAll(/\u0000(\d+)\u0000/g)) {
    const key = bareKeyOf(interpolations[Number(index)]);
    if (!key) return null;
    keys.push(...keysOf(key));
  }
  return [...new Set(keys)].join(' : ');
}

/**
 * The sixth rule's text pass: each control in a template that takes its name
 * from its own text, and whose text is keys with no parameters, or ternaries
 * of such keys, with literal words beside them or none (ownTextKey), by its
 * opening tag's offset, mapped to those keys. walkTemplate reads opening tags
 * only, so this pass keeps its own stack of open elements.
 *
 * A control takes its name from its text when no `aria-label` or
 * `aria-labelledby` names it in every state, in any spelling (THUMB_NAMES,
 * thumbNamed): one null in some state leaves the text the name there. Its
 * text is every run of text it holds, its descendants' included, outside a
 * `mat-icon` (whose ligature MatIcon hides) and outside an element with a
 * literal `aria-hidden="true"`, with BESIDE_THE_TEXT where a component, an
 * element a binding or an outlet fills, or an `<img>` whose alt is not
 * constant adds to the name (addsToName), so that a bare key beside one is
 * not read as bare. An `aria-describedby`, bound or literal, exempts
 * nothing, since a description is no part of the name. The one exemption,
 * a control inside a `<mat-menu>`, is readHeldApart's, which knows from
 * walkTemplate whether a repeat inside the menu stamps it.
 *
 * Each `<mat-label>` is read the same way, by its own offset, since its text
 * names the field it labels (readFieldLabels).
 *
 * Given a Map as `shown`, it also keeps, by its opening tag's offset, what
 * every control that can take its name from its text shows (TEXT_NAMED_TAGS,
 * CONTROL_ROLE), whether or not a label names it, and what every
 * `<mat-label>` shows: its `seen`, the runs a sighted user reads, outside a
 * `mat-icon`, whose ligature MatIcon draws as an icon, and outside an element
 * a class hides from sight (hiddenFromSight), whose words stand in the name
 * and on no screen, but inside an element a literal `aria-hidden="true"`
 * takes out of the name, whose words stand on the screen all the same; a
 * chip's `seen` leaves out what it projects into a cell of its own
 * (inChipCell), which that cell's own control still reads. These are the
 * words the eleventh rule holds a name to (readLabelInName). One such an
 * `aria-hidden` hides, on itself or around it, has no name and is not kept.
 * Given a Map as `targets`, it keeps the runs of every element that declares
 * a literal `id` (literalId) by that id, as a name read from it holds them,
 * none for an element with no content, or null for an id two elements
 * declare and for one declared on or inside an `<ng-template>`, which
 * renders where an outlet stamps it, if anywhere: the words an
 * `aria-labelledby` that points there names its control with
 * (pointerStates). What the sixth and ninth rules read is the same either
 * way. The pass keeps its open elements
 * innermost last, each `{ name, kind, hidden, unseen, cell, control }`,
 * `kind` the tag it is read as (controlTag), `unseen` when a class hides it from sight, `cell` when a chip projects it into a
 * cell of its own, and `control` being what a control, a `<mat-label>` or an
 * element with such an id has gathered (`{ at, runs, seen, textNamed, kept,
 * exposed, id, stamped }`, `kept` when `shown` keeps it, `exposed` when no
 * literal `aria-hidden="true"` hides it and `stamped` when an
 * `<ng-template>` holds it) or null.
 */
function readOwnTexts(source, shown = null, targets = null) {
  const masked = maskComments(source);
  const found = new Map();
  const open = [];
  const tag = new RegExp(ANY_TAG.source, 'g');
  let last = 0;
  let match;
  const declare = (id, runs) => targets.set(id, targets.has(id) ? null : runs);
  while ((match = tag.exec(masked)) !== null) {
    const run = masked.slice(last, match.index);
    if (!open.some((frame) => frame.hidden)) {
      for (const frame of open) frame.control?.runs.push(run);
    }
    if (!open.some((frame) => frame.name === 'mat-icon' || frame.unseen)) {
      for (const frame of open.slice(Math.max(open.findLastIndex((frame) => frame.cell), 0))) {
        frame.control?.seen.push(run);
      }
    }
    last = tag.lastIndex;
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((frame) => frame.name).lastIndexOf(name);
      if (at >= 0) {
        for (const { control } of open.slice(at)) {
          if (control?.textNamed) {
            const key = ownTextKey(control.runs);
            if (key) found.set(control.at, key);
          }
          if (control?.kept && control.exposed) shown?.set(control.at, control.seen);
          if (control?.id !== undefined) declare(control.id, control.stamped ? null : control.runs);
        }
        open.length = at;
      }
      continue;
    }
    const selfClosing = /\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name);
    if (addsToName(name, attrs) && !open.some((frame) => frame.hidden)) {
      for (const frame of open) frame.control?.runs.push(BESIDE_THE_TEXT);
    }
    const id = targets ? literalId(attrs) : undefined;
    const stamped = name === 'ng-template' || open.some((frame) => frame.name === 'ng-template');
    if (selfClosing) {
      if (id !== undefined) declare(id, stamped ? null : []);
      continue;
    }
    const kind = controlTag(name, attrs);
    const shows = TEXT_NAMED_TAGS.has(kind) || CONTROL_ROLE.test(attrs);
    const textNamed = name === 'mat-label' || (shows && !thumbNamed(attrs));
    const kept = shows || name === 'mat-label';
    const hidden = name === 'mat-icon' || literallyHidden(attrs);
    const exposed = !hidden && !open.some((frame) => frame.hidden);
    open.push({
      name,
      kind,
      hidden,
      unseen: hiddenFromSight(attrs),
      cell: open.length > 0 && inChipCell(open.at(-1).kind, name, attrs),
      control:
        textNamed || shows || id !== undefined
          ? { at: match.index, runs: [], seen: [], textNamed, kept, exposed, id, stamped }
          : null,
    });
  }
  return found;
}

/**
 * The controls a `<mat-form-field>` names by its `<mat-label>`: an input, a
 * textarea, a select and a mat-select, at any depth under it, as a chip grid's
 * input is (the grid hands the input's id to the label's `for`).
 */
const FORM_FIELD_CONTROLS = new Set(['input', 'textarea', 'select', 'mat-select']);

/**
 * Each field in a template whose innermost `<mat-form-field>` holds one
 * `<mat-label>` and one control (FORM_FIELD_CONTROLS), a date range's two
 * inputs being no such field: `{ label, line, control: { at, attrs } }`,
 * `label` the label's opening-tag offset, `line` its line and `at` the
 * control's offset. MatFormField renders such a label as the control's
 * `<label for>`, above it, so it names the control unless a name of the
 * control's own wins, and it is the words the field shows.
 */
function readFields(source) {
  const masked = maskComments(source);
  const fields = [];
  const open = [];
  const tag = new RegExp(ANY_TAG.source, 'g');
  let match;
  while ((match = tag.exec(masked)) !== null) {
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((frame) => frame.name).lastIndexOf(name);
      if (at < 0) continue;
      for (const { field } of open.slice(at)) {
        if (field?.labels.length !== 1 || field.controls.length !== 1) continue;
        const [label] = field.labels;
        fields.push({ label, line: lineOf(masked, label), control: field.controls[0] });
      }
      open.length = at;
      continue;
    }
    const field = open.findLast((frame) => frame.field)?.field;
    if (name === 'mat-label') field?.labels.push(match.index);
    if (FORM_FIELD_CONTROLS.has(name)) field?.controls.push({ at: match.index, attrs });
    if (/\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name)) continue;
    open.push(name === 'mat-form-field' ? { name, field: { labels: [], controls: [] } } : { name });
  }
  return fields;
}

/**
 * Each field in a template named by its `<mat-label>` alone, by the control's
 * opening-tag offset, mapped to `{ key, line }`: the keys the label's text
 * consists of when it names no item (readOwnTexts' `texts`, ownTextKey) and
 * the label's own line. Read only where the innermost `<mat-form-field>`
 * holds one label and one control (readFields) and the control carries no
 * `aria-label` or `aria-labelledby` that names it in every state, in any
 * spelling (thumbNamed): such a name is the control's, and the label's text
 * is not.
 */
function readFieldLabels(source, texts) {
  const found = new Map();
  for (const { label, line, control } of readFields(source)) {
    const key = texts.get(label);
    if (key && !thumbNamed(control.attrs)) found.set(control.at, { key, line });
  }
  return found;
}

/**
 * One template read for the sixth rule, an `@case` on the `@for`'s own item
 * held apart: each control named by a bare key (`{ line, tag, key, via,
 * repeated, cases, arms, action }`), and, when `selectors` is given, each use
 * of one of them (`{ name, at, repeated, cases, arms, outputs }`, `outputs`
 * the handlers it binds to the component's outputs, outputsOf). `via` says
 * where the name comes from: `'label'`, its `aria-label`, `line` being the
 * label's own; or `'text'`, its own text (readOwnTexts), `line` being the
 * opening tag's. Both kinds feed the same tally across templates
 * (heldApartAcross): a key is one name, however a control comes by it.
 * `arms` is walkTemplate's, and `action` what the control does when pressed
 * (actionOf), read against the names the template declares (localNames); the
 * ninth rule reads both, and a stamp's `arms` and `outputs` too (reachOnce).
 *
 * A control named by its text inside a `<mat-menu>` is left out, since the
 * menu's panel opens for the one trigger that names the item, unless a repeat
 * inside the menu stamps it (walkTemplate's `repeatedInMenu`): its copies then
 * share the one panel, and the trigger's name tells none of them apart.
 *
 * A menu trigger named by `common.moreActions` is read as any label is and
 * marked `menuItemless`: the fourth rule reports the ones stamped per item,
 * so the sixth leaves them all to it, and the ninth reads the ones rendered
 * once. A field named by its `<mat-label>` alone (readFieldLabels) is read
 * `via: 'field'`, `line` being the label's: the sixth rule reads the ones
 * stamped once per item, and the ninth sets the ones rendered once beside
 * the other fields of their template.
 */
function readHeldApart(source, selectors = null) {
  const controls = [];
  const stamps = [];
  const texts = readOwnTexts(source);
  const fields = readFieldLabels(source, texts);
  const locals = localNames(source);
  walkTemplate(
    source,
    ({ name: written, attrs, line, at, repeated, cases, arms, inMenu, repeatedInMenu }) => {
      if (selectors?.has(written)) stamps.push({ name: written, at, repeated, cases, arms, outputs: outputsOf(attrs, locals) });
      const name = controlTag(written, attrs);
      if (!CONTROL_TAGS.has(name) && !CONTROL_ROLE.test(attrs)) return;
      const action = actionOf(name, attrs, locals);
      const label = bareKeyLabel(attrs);
      if (label) {
        const before = attrs.slice(0, label.index);
        controls.push({
          line: line + before.split('\n').length - 1,
          tag: name,
          key: label.key,
          via: 'label',
          ...(MENU_TRIGGER.test(attrs) && itemlessName(attrs) ? { menuItemless: true } : {}),
          repeated,
          cases,
          arms,
          action,
        });
        return;
      }
      const field = fields.get(at);
      if (field) {
        controls.push({ line: field.line, tag: name, key: field.key, via: 'field', repeated, cases, arms, action });
        return;
      }
      const key = texts.get(at);
      if (key && (!inMenu || repeatedInMenu)) controls.push({ line, tag: name, key, via: 'text', repeated, cases, arms, action });
    },
    { casesApart: true }
  );
  return { controls, stamps };
}

/** Each element selector the templates' components carry, with the templates that carry it. */
function selectorIndex(templates) {
  const bySelector = new Map();
  for (const { key, selector } of templates) {
    if (!selector) continue;
    if (!bySelector.has(selector)) bySelector.set(selector, []);
    bySelector.get(selector).push(key);
  }
  return bySelector;
}

/**
 * Of the held-apart cases around a control or a stamp (walkTemplate's
 * `cases`), the ones heldApartAcross counts: the innermost per `@for` they
 * lift. A case nested in another on the same item renders for that one item
 * too, so counting both would read one copy as two. The cases of one switch
 * never nest in each other, so the innermost for a `@for` are those of the
 * switch named last for it.
 */
function innermostCases(cases) {
  const innermost = new Map(cases.map(({ forAt, switchAt }) => [forAt, switchAt]));
  return cases.filter(({ forAt, switchAt }) => innermost.get(forAt) === switchAt);
}

/**
 * The one exception to the hold-apart. A held-apart `@case` reaches what it
 * writes and what every component it stamps reaches, to any depth: their
 * selectors, and the bare keys their controls are named by. A selector or key
 * that two or more cases lifting one `@for` reach, in one switch on its item
 * or in two, renders once per item reaching any of them, whichever template
 * holds it, so it stays repeated. The tally is per `@for` and per selector or
 * key, each control or stamp counting only its innermost case that lifts that
 * `@for` (innermostCases), and a ternary's keys tallied each on its own
 * (keysOf), so a plain key in one case and a ternary holding it in another
 * are one key reached twice. `templates` is a list of
 * `{ key, selector, source }`. Returns `{ selectors, keys, slots }`: the
 * selectors so reached; by template, the keys so reached that its own
 * controls carry; and, by the template holding the `@for`, each
 * `forAt key` so reached, written in its cases or below them.
 */
export function heldApartAcross(templates) {
  const bySelector = selectorIndex(templates);
  const reads = new Map(templates.map(({ key, source }) => [key, readHeldApart(source, bySelector)]));
  const reachOf = new Map();
  for (const { key } of templates) {
    const found = { selectors: new Set(), keys: new Map() };
    for (const control of reads.get(key).controls) {
      for (const label of keysOf(control.key)) {
        if (!found.keys.has(label)) found.keys.set(label, new Set());
        found.keys.get(label).add(key);
      }
    }
    reachOf.set(key, found);
  }
  const sizeOf = ({ selectors, keys }) =>
    [...keys.values()].reduce((n, holders) => n + holders.size, selectors.size);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [key, found] of reachOf) {
      const was = sizeOf(found);
      for (const { name } of reads.get(key).stamps) {
        found.selectors.add(name);
        for (const target of bySelector.get(name)) {
          const below = reachOf.get(target);
          for (const selector of below.selectors) found.selectors.add(selector);
          for (const [label, holders] of below.keys) {
            if (!found.keys.has(label)) found.keys.set(label, new Set());
            for (const holder of holders) found.keys.get(label).add(holder);
          }
        }
      }
      if (sizeOf(found) > was) grew = true;
    }
  }
  const selectors = new Set();
  const keys = new Map();
  const slots = new Map();
  const add = (map, key, value) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(value);
  };
  for (const { key } of templates) {
    const { controls, stamps } = reads.get(key);
    const tally = new Map();
    const reached = (forAt, caseAt, kind, id, holders = []) => {
      const slot = `${forAt} ${kind} ${id}`;
      if (!tally.has(slot)) tally.set(slot, { forAt, kind, id, cases: new Set(), holders: new Set() });
      tally.get(slot).cases.add(caseAt);
      for (const holder of holders) tally.get(slot).holders.add(holder);
    };
    for (const control of controls) {
      for (const { forAt, caseAt } of innermostCases(control.cases)) {
        for (const label of keysOf(control.key)) reached(forAt, caseAt, 'key', label);
      }
    }
    for (const stamp of stamps) {
      for (const { forAt, caseAt } of innermostCases(stamp.cases)) {
        reached(forAt, caseAt, 'selector', stamp.name);
        for (const target of bySelector.get(stamp.name)) {
          const below = reachOf.get(target);
          for (const selector of below.selectors) reached(forAt, caseAt, 'selector', selector);
          for (const [label, holders] of below.keys) reached(forAt, caseAt, 'key', label, holders);
        }
      }
    }
    for (const { forAt, kind, id, cases, holders } of tally.values()) {
      if (cases.size < 2) continue;
      if (kind === 'selector') {
        selectors.add(id);
        continue;
      }
      add(slots, key, `${forAt} ${id}`);
      for (const holder of holders) add(keys, holder, id);
    }
  }
  return { selectors, keys, slots };
}

/**
 * Every control stamped once per item whose `aria-label` is one catalog key
 * with no parameters, or a ternary of such keys (see bareKeyLabel): inside a
 * repeat in this template, an `@case` on the `@for`'s own item held apart
 * (walkTemplate's `casesApart`) unless two or more cases lifting that `@for`,
 * in one switch or two, reach one of its keys, a ternary's every branch
 * (heldApartAcross, keysOf), or anywhere in it when `componentRepeated`
 * says another template stamps the component it belongs to once per item.
 * `across` is heldApartAcross's verdict for this template, read over every
 * template by the run: `keys`, the keys of its controls that two held-apart
 * cases elsewhere reach through what they stamp, and `slots`, each
 * `forAt key` that two cases lifting one of its own `@for`s reach. Without
 * it, this template is read alone. A control with no `aria-label` is read by
 * its own text (readOwnTexts) and judged the same way, and so is a form
 * field's control with neither, read by a `<mat-label>` of bare keys
 * (readFieldLabels). `line` is where a finding is reported: the label's own
 * line for a control named by its label, the opening tag's for one named by
 * its text, the `<mat-label>`'s for a field. A menu trigger named by
 * `common.moreActions` is left to the fourth rule. Returns
 * `{ line, tag, key, via }` for each, `via` being `'label'`, `'text'` or
 * `'field'`.
 */
export function scanItemlessLabels(source, componentRepeated = false, across = null) {
  return readPerItem(source, componentRepeated, across)
    .filter((control) => control.perItem && !control.menuItemless)
    .map(({ line, tag, key, via }) => ({ line, tag, key, via }));
}

/**
 * A template's controls named by a bare key (readHeldApart), each with
 * `perItem` set when the sixth rule reads it as stamped once per item, as
 * scanItemlessLabels describes `componentRepeated` and `across`.
 */
function readPerItem(source, componentRepeated, across) {
  const { controls } = readHeldApart(source);
  const apart = across ?? {
    keys: new Set(),
    slots: heldApartAcross([{ key: '', selector: null, source }]).slots.get('') ?? new Set(),
  };
  const reachedApart = (control) =>
    keysOf(control.key).some(
      (key) => apart.keys.has(key) || control.cases.some(({ forAt }) => apart.slots.has(`${forAt} ${key}`))
    );
  return controls.map((control) => ({
    ...control,
    perItem: control.repeated || componentRepeated || reachedApart(control),
  }));
}

/**
 * A condition's top-level `&&` conjuncts, each as normalCondition reads it.
 * A condition that holds an operator looser than `&&` at its top level, a
 * `||`, a ternary's `?` or a pipe, is one conjunct, read whole. A `??` is
 * not one: Angular binds it tighter than `&&`, so `!a && b ?? c` is `!a`
 * and `b ?? c`.
 */
function conjunctsOf(condition) {
  const whole = normalCondition(condition);
  const ternary = (i) => whole[i] === '?' && !['.', '?'].includes(whole[i + 1]) && whole[i - 1] !== '?';
  const looser = topLevelIndex(whole, (i) => whole[i] === '|' || ternary(i));
  if (looser >= 0) return [whole];
  const parts = [];
  let from = 0;
  topLevelIndex(whole, (i) => {
    if (whole[i] === '&' && whole[i + 1] === '&') {
      parts.push(whole.slice(from, i));
      from = i + 2;
    }
    return false;
  });
  parts.push(whole.slice(from));
  return parts.map(normalCondition);
}

/**
 * What a conjunct negates, `!x` or `!(x)` giving `x` as normalCondition
 * reads it, or null. A `!` reads only the operand beside it, so `!a == b`
 * negates `a` and is read as no negation: its operand must be wrapped whole
 * in parentheses or hold no binary operator at its top level.
 */
function negatedBy(conjunct) {
  if (!conjunct.startsWith('!') || conjunct.startsWith('!=')) return null;
  const operand = conjunct.slice(1).trim();
  if (unwrapParentheses(operand) !== operand) return normalCondition(operand);
  const binary = topLevelIndex(
    operand,
    (i) => i > 0 && (/[=<>+\-*/%&|^,:]/.test(operand[i]) || (operand[i] === '?' && operand[i + 1] !== '.'))
  );
  return binary < 0 ? normalCondition(operand) : null;
}

/**
 * What a conjunct holds strictly equal to a string, `x === 'a'` or
 * `'a' === x` giving `{ operand: 'x', value: 'a' }`, the operand as
 * normalCondition reads it and the string in either quote, or null. Only a
 * `===` beside a string literal (STRING_LITERAL) is read, with nothing at
 * either side's top level that binds looser than it or compares again: a
 * `??`, a ternary, a `||`, an `&&`, a pipe, another `==`, `!=` or `===`. An
 * optional `?.` is no such operator. A loose `==`, a `!==` and a number are
 * not read.
 */
function equalsOf(conjunct) {
  const at = topLevelIndex(conjunct, (i) => conjunct.startsWith('===', i));
  if (at < 0) return null;
  const sides = [conjunct.slice(0, at), conjunct.slice(at + 3)].map(unwrapParentheses);
  const looser = (side) =>
    topLevelIndex(side, (i) => /[=|&]/.test(side[i]) || (side[i] === '?' && side[i + 1] !== '.')) >= 0;
  if (sides.some(looser)) return null;
  const literals = sides.map((side) => STRING_LITERAL.exec(side));
  const literalAt = literals.findIndex((literal) => literal !== null);
  if (literalAt < 0 || literals[1 - literalAt] !== null) return null;
  const [, single, double, backtick] = literals[literalAt];
  return { operand: normalCondition(sides[1 - literalAt]), value: single ?? double ?? backtick };
}

/**
 * True when two `@if` conditions cannot hold at once: a conjunct of one is
 * `!x` (negatedBy) and a conjunct of the other is `x` (conjunctsOf), so
 * `!m()` and `m() && x()` exclude each other and `!m()` and `n()` do not; or
 * a conjunct of each holds one operand strictly equal to two different
 * strings (equalsOf), so `s() === 'prev'` and `s() === 'next'` exclude each
 * other and `s() === 'prev'` and `t() === 'next'` do not.
 */
function conditionsExclude(x, y) {
  if (x === undefined || y === undefined) return false;
  const xs = conjunctsOf(x);
  const ys = conjunctsOf(y);
  const equals = (parts) => parts.map(equalsOf).filter((equal) => equal !== null);
  const differ = equals(xs).some(({ operand, value }) =>
    equals(ys).some((other) => other.operand === operand && other.value !== value)
  );
  return differ || xs.some((part) => ys.includes(negatedBy(part))) || ys.some((part) => xs.includes(negatedBy(part)));
}

/**
 * Whether two arm ancestries (walkTemplate's `arms`) never render at once:
 * an `@if` arm of one and an `@if` arm of the other whose conditions exclude
 * each other (conditionsExclude), both read in one `scope`, or, at the
 * deepest chain both sit in, different arms. Below a chain where they part,
 * nothing is shared, so that chain is the deepest. An arm of one template
 * carries no scope; reachOnce gives each component it reads a scope of its
 * own, since two components' conditions read two components' members.
 */
function exclusiveArms(a, b) {
  if (a.some((x) => b.some((y) => x.scope === y.scope && conditionsExclude(x.condition, y.condition)))) return true;
  const armIn = new Map(b.map(({ chainAt, armAt }) => [chainAt, armAt]));
  for (let i = a.length - 1; i >= 0; i--) {
    const { chainAt, armAt } = a[i];
    if (armIn.has(chainAt)) return armIn.get(chainAt) !== armAt;
  }
  return false;
}

/** The keys a bare key names its control by: one, or each of a ternary's, nested or not (bareKeyOf). */
const keysOf = (key) => key.split(' : ');

/**
 * The controls of one template the ninth rule reads (readPerItem): each one
 * named by a bare `aria-label` or by its own text, or a field by its
 * `<mat-label>`, that the sixth rule leaves as rendered once. A control
 * named by its text inside a `<mat-menu>` is not among them, as readHeldApart
 * leaves it out. Of the menu triggers named by
 * `common.moreActions` (readHeldApart's `menuItemless`), only those the
 * fourth rule does not report: none in a case of a switch on an `@for`'s
 * item, which that rule reads as repeated (walkTemplate's `cases`), and none
 * at all when `menuRepeated` says that rule reads the component as repeated.
 */
function readOnce(source, componentRepeated, across, menuRepeated) {
  return readPerItem(source, componentRepeated, across).filter(
    (control) => !control.perItem && !(control.menuItemless && (menuRepeated || control.cases.length > 0))
  );
}

/**
 * Whether the ninth rule sets two controls beside each other by their kind: a
 * field named by its `<mat-label>` stands beside another field only, however
 * that one is named, since a field and a button that share words, a Search
 * field and the Search button beside it, are told apart by their role.
 */
const comparable = (a, b) =>
  (a.via !== 'field' && b.via !== 'field') || (FORM_FIELD_CONTROLS.has(a.tag) && FORM_FIELD_CONTROLS.has(b.tag));

/** The bindings that run when a control is pressed: `(click)` and its `on-click` spelling. */
const CLICK_BINDINGS = new Set(['(click)', 'on-click']);

/** An event's binding, `(x)` or `on-x`, giving `x`: a control's beside its press (actionOf), a stamp's output (outputsOf). */
const EVENT_BINDING = /^(?:\(([\w.-]+)\)|on-([\w.-]+))$/;

/**
 * The directives that act when their control is pressed, beside its handler
 * (CLICK_BINDINGS) and its dialog result (DIALOG_CLOSE), by the name each is
 * set or bound under (actsOtherwise): a route or an address followed
 * (`routerLink`, `href`), a menu opened (`matMenuTriggerFor` and
 * `mat-menu-trigger-for`, the two spellings of MatMenuTrigger's selector, and
 * `cdkMenuTriggerFor`), the stepper moved (`matStepperNext`,
 * `matStepperPrevious`, `cdkStepperNext`, `cdkStepperPrevious`), and a text
 * copied (`cdkCopyToClipboard`).
 */
const ACTING_DIRECTIVE =
  /^(?:routerLink|href|matMenuTriggerFor|mat-menu-trigger-for|cdkMenuTriggerFor|matStepperNext|matStepperPrevious|cdkStepperNext|cdkStepperPrevious|cdkCopyToClipboard)$/;

/**
 * MatDialogClose in each spelling of its selector, `[mat-dialog-close],
 * [matDialogClose]`, and of its inputs: a literal closes the dialog with the
 * attribute's text as its result, the empty text when none is written, and a
 * binding with its expression's value.
 */
const DIALOG_CLOSE = new Set(['mat-dialog-close', 'matDialogClose', '[mat-dialog-close]', '[matDialogClose]']);

/**
 * The names an `@for` declares for each pass beside its item, which differ
 * from item to item: `$index`, `$first`, `$last`, `$even`, `$odd`, `$count`,
 * and a template context's `$implicit`. `$event`, the event itself, and
 * `$any`, a cast, are none of them.
 */
const IMPLICIT_NAMES = new Set(['$index', '$first', '$last', '$even', '$odd', '$count', '$implicit']);

/**
 * The names a template declares for what a block, a pass or a stamp holds:
 * an `@for`'s item and the names its `let` gives (`let i = $index, e =
 * $even`), an `@let`, a `let-` on an `<ng-template>` or a structural
 * directive's `let`, an `as` alias, and a reference, `#x` or `ref-x`, that
 * two elements declare. Each may hold one thing in one block and another in
 * the next. A reference declared once names its one element wherever it can
 * be read, so two handlers that read it act on one thing. Read by pattern
 * over the whole template, words of its text included, which can only add
 * names and so errs toward a pair. For the ninth rule an `@for`'s names,
 * its item, what its `let` gives and IMPLICIT_NAMES, only err so: only a
 * control or a stamp under the `@for` can read them, and each such control
 * is the sixth rule's (readPerItem) and each such stamp left out
 * (reachOnce), so a handler outside it that reads a member of one of their
 * names is read as saying nothing.
 */
function localNames(source) {
  const masked = maskComments(source);
  const names = new Set();
  const patterns = [
    /@for\s*\(\s*([A-Za-z_$][\w$]*)/g,
    /\blet[-\s]+([A-Za-z_$][\w$]*)/g,
    /,\s*([A-Za-z_$][\w$]*)\s*=\s*\$\w+/g,
    /\bas\s+([A-Za-z_$][\w$]*)/g,
  ];
  for (const pattern of patterns) {
    for (const match of masked.matchAll(pattern)) names.add(match[1]);
  }
  const references = Array.from(masked.matchAll(/(?:^|\s)(?:#|ref-)([A-Za-z_$][\w$]*)/g), (match) => match[1]);
  for (const name of references) if (references.indexOf(name) !== references.lastIndexOf(name)) names.add(name);
  return names;
}

/**
 * The names an expression reads outside its quoted strings: each identifier
 * that no `.` or `?.` puts after another, so `remove(v)` reads `remove` and
 * `v`, and `row.id` reads `row`.
 */
function namesRead(expression) {
  let unquoted = '';
  scanOutsideQuotes(expression, (i) => {
    unquoted = unquoted.padEnd(i) + expression[i];
    return false;
  });
  return Array.from(unquoted.matchAll(/(?<![\w$.])(?<!\.\s+)[A-Za-z_$][\w$]*/g), (match) => match[0]);
}

/**
 * Whether an expression reads a name the template declares (`locals`,
 * localNames) or one an `@for` declares for each pass (IMPLICIT_NAMES), and
 * so acts on what that name holds in its own block.
 */
const readsDeclared = (expression, locals) =>
  namesRead(expression).some((name) => locals.has(name) || IMPLICIT_NAMES.has(name));

/**
 * An expression as actionOf compares it: a trailing `;` dropped, then
 * unwrapped and its blanks read as one (normalCondition).
 */
const normalHandler = (expression) => normalCondition(expression.trim().replace(/;\s*$/, ''));

/**
 * Whether an attribute makes its control act on a press some other way than
 * its handler and its dialog result do (actionOf): a directive that acts
 * (ACTING_DIRECTIVE), set, or bound under its brackets, a `bind-` or an
 * `attr.`, so `href`, `[attr.href]` and `bind-href` are one; or a `type`
 * other than `button`, in any case, which submits or resets its form. A
 * bound `type` is read by its string (STRING_LITERAL), and one that is no
 * string acts, since what it holds is not read. A two-way binding, `[(x)]`
 * or `bindon-x`, acts too: it sets what it binds when its control says so.
 */
function actsOtherwise(name, value) {
  const bound = /^\[([^\]]+)\]$/.exec(name)?.[1] ?? /^bind-(.+)$/.exec(name)?.[1];
  if (/^\(.+\)$/.test(bound ?? '') || name.startsWith('bindon-')) return true;
  const set = (bound ?? name).replace(/^attr\./, '');
  if (set !== 'type') return ACTING_DIRECTIVE.test(set);
  const type =
    bound === undefined ? (value ?? '') : STRING_LITERAL.exec((value ?? '').trim())?.slice(1).find((text) => text !== undefined);
  return type === undefined || !/^button$/i.test(type.trim());
}

/**
 * What a control does when it is pressed, as far as its own attributes say:
 * `{ click, close, closeBound }`, `click` its handler (CLICK_BINDINGS) as
 * normalHandler reads it, and `close` the result it closes its dialog with
 * through MatDialogClose (DIALOG_CLOSE), each null when it has none. A result
 * is a literal's text, quoted, or a bound expression, `closeBound` saying
 * which, a bound string reading as the literal of its text, so
 * `mat-dialog-close` and `[mat-dialog-close]="''"` close with one result.
 * Null when it has neither, or when what it does is not read: a handler or a
 * result that reads a name the template declares (readsDeclared), which acts
 * on what that name holds in its own block, an interpolated result, or a
 * binding written twice. Null too when it acts some other way as well, so
 * that two which share a handler and act apart are not read as one: a
 * directive, a `type` or a two-way binding that acts (actsOtherwise), or
 * another event (EVENT_BINDING) whose handler reads otherwise than its
 * press's, a `(keydown.enter)` that runs its `(click)`'s handler doing what
 * a press does. Null for every control but a `button`, an `a` and a native
 * element that a `role` alone makes one (CONTROL_ROLE), since each other
 * acts on a press by itself (`tag`, CONTROL_TAGS): a field on its value, a
 * checkbox, a toggle, a radio button or a chip on its own state, a
 * datepicker's toggle on its picker, and a component, a tag with a hyphen,
 * on what its host listens for.
 */
function actionOf(tag, attrs, locals) {
  if (tag !== 'a' && tag !== 'button' && (CONTROL_TAGS.has(tag) || tag.includes('-'))) return null;
  let click = null;
  let close = null;
  let closeBound = false;
  const events = [];
  for (const { name, value } of attributesOf(attrs)) {
    if (CLICK_BINDINGS.has(name)) {
      if (click !== null || value === undefined || readsDeclared(value, locals)) return null;
      click = normalHandler(value);
    } else if (DIALOG_CLOSE.has(name)) {
      if (close !== null) return null;
      if (!name.startsWith('[')) {
        if (value?.includes('{{')) return null;
        close = JSON.stringify(value ?? '');
        continue;
      }
      if (value === undefined || readsDeclared(value, locals)) return null;
      const literal = STRING_LITERAL.exec(value.trim());
      closeBound = !literal;
      close = literal ? JSON.stringify(literal[1] ?? literal[2] ?? literal[3]) : normalCondition(value);
    } else if (EVENT_BINDING.test(name)) {
      if (value === undefined || readsDeclared(value, locals)) return null;
      events.push(normalHandler(value));
    } else if (actsOtherwise(name, value)) {
      return null;
    }
  }
  if (events.some((handler) => handler !== click)) return null;
  return click === null && close === null ? null : { click, close, closeBound };
}

/** A handler that only hands the press to its stamp: `x.emit()`, with no argument, giving the output `x`. */
const EMIT = /^([A-Za-z_$][\w$]*)\.emit\(\s*\)$/;

/**
 * The handlers a stamp binds to its component's outputs (EVENT_BINDING), as
 * a Map from each output's name to its handler as normalHandler reads it, or
 * to null when the handler reads a name the template declares
 * (readsDeclared), as actionOf reads a control's.
 */
function outputsOf(attrs, locals) {
  const outputs = new Map();
  for (const { name, value } of attributesOf(attrs)) {
    const output = EVENT_BINDING.exec(name);
    if (!output || value === undefined) continue;
    outputs.set(output[1] ?? output[2], readsDeclared(value, locals) ? null : normalHandler(value));
  }
  return outputs;
}

/**
 * Whether two controls are one action offered twice (actionOf): both say
 * what they do, and it reads alike, handler and dialog result. A handler on
 * one side only, or a dialog closed by one side only, is two actions.
 */
function oneAction(a, b) {
  if (!a.action || !b.action) return false;
  return a.action.click === b.action.click && a.action.close === b.action.close;
}

/**
 * The ninth rule over one template: each control named by its `aria-label`
 * with a bare key (bareKeyLabel) or by its own text of bare keys
 * (readOwnTexts), or a field by its `<mat-label>`, that shares one of its
 * keys, a ternary's every branch, with another such control of the template
 * that can render beside it (readOnce, comparable), so the two read one name
 * side by side, however each comes by it. Two controls render
 * beside each other unless they sit in different arms of one `@if` chain,
 * one switch or one stepper, or under two `@if`s whose conditions exclude
 * each other (exclusiveArms); and two that are one action offered twice,
 * ending in one handler or closing their dialog with one result, are no
 * pair (oneAction). A control the sixth rule reads as stamped once
 * per item is its, not this rule's (readPerItem, with `componentRepeated`
 * and `across` as scanItemlessLabels takes them), and a "More actions"
 * trigger the fourth rule reports is its (`menuRepeated` being that rule's
 * verdict on the component, its own by default). Returns `{ line, tag, key,
 * via, beside }` for each, `line` the label's own, or the opening tag's for a
 * control named by its text, `via` where its name comes from (`'label'`,
 * `'text'` or `'field'`, as readHeldApart reads it) and `beside` the lines of
 * the controls it shares a key with.
 */
export function scanSiblingLabels(source, componentRepeated = false, across = null, menuRepeated = componentRepeated) {
  const once = readOnce(source, componentRepeated, across, menuRepeated);
  const hits = [];
  for (const control of once) {
    const keys = new Set(keysOf(control.key));
    const beside = once.filter(
      (other) =>
        other !== control &&
        keysOf(other.key).some((key) => keys.has(key)) &&
        comparable(control, other) &&
        !exclusiveArms(control.arms, other.arms) &&
        !oneAction(control, other)
    );
    if (beside.length > 0) {
      hits.push({
        line: control.line,
        tag: control.tag,
        key: control.key,
        via: control.via,
        beside: beside.map((other) => other.line),
      });
    }
  }
  return hits;
}

/**
 * The binding the sixth rule's fix hint gives as its model: the upload
 * area's own, which names a photo by its place among the photos and its
 * name. The self-test holds it to file-dropzone.component.html, so the hint
 * never quotes a binding the tree no longer has.
 */
export const ITEMLESS_MODEL = "'import.movePhotoMenuLabel' | translate: { position: photoNumber(file), name: file.name }";

/** The fix the sixth rule prints under each hit, ITEMLESS_MODEL its example. */
export function itemlessHint() {
  return `give the key a slot for the item and fill it, as ${ITEMLESS_MODEL}`;
}

/**
 * The binding the sixth rule's hint for a text-named control gives as its
 * model: the goal card's View Transactions, whose name holds the words it
 * shows and the goal. The self-test holds it to goal-progress-card's
 * template, as it holds ITEMLESS_MODEL to the upload area's.
 */
export const ITEMLESS_TEXT_MODEL = "'goal.viewTransactionsNamed' | translate: { name: goal().name }";

/**
 * The fix the sixth rule prints under a hit named by its own text,
 * ITEMLESS_TEXT_MODEL its example. The name a screen reader hears has to hold
 * the words a sighted user sees, so a speech user can say them (WCAG 2.5.3).
 */
export function itemlessTextHint() {
  return (
    'keep the visible words, add the item: bind [attr.aria-label] to a key whose sentence holds ' +
    `the control's own text and a slot for the item, as ${ITEMLESS_TEXT_MODEL}`
  );
}

/**
 * The binding the sixth rule's hint for a field named by its `<mat-label>`
 * gives as its model: the goal form's checklist amount, which shows "Amount"
 * and is named "Amount of item" and its place. The self-test holds it to the
 * goal form's template, as it holds ITEMLESS_MODEL to the upload area's.
 */
export const ITEMLESS_FIELD_MODEL = "'goal.itemAmountLabel' | translate: { position: i + 1 }";

/**
 * The fix the sixth rule prints under a field named by its `<mat-label>`
 * alone, ITEMLESS_FIELD_MODEL its example. The label stays, since it is what
 * a sighted user reads, and the name that adds the item holds the label's
 * words, so a speech user can say them (WCAG 2.5.3); the eleventh rule holds
 * the one to the other. A `mat-select` takes the name through Material's
 * `[aria-label]` input, which its host binding would otherwise overwrite.
 */
export function itemlessFieldHint() {
  return (
    'keep the mat-label, add the item: bind [attr.aria-label] on the field\'s control, or [aria-label] on a ' +
    `mat-select, to a key whose sentence holds the label's words and a slot for the item, as ${ITEMLESS_FIELD_MODEL}`
  );
}

/**
 * The binding the ninth rule's fix hint gives as its model: the AI page's
 * remove, which names the key it removes by its provider. The self-test holds
 * it to ai-settings-page's template, as it holds ITEMLESS_MODEL to the upload
 * area's.
 */
export const SIBLING_MODEL = "'settings.removeApiKey' | translate: { provider: providerName('gemini') }";

/** The fix the ninth rule prints under a hit named by its `aria-label`, or a field's, SIBLING_MODEL its example. */
export function siblingHint() {
  return `name each by what it acts on, with a key of its own or a slot for it filled, as ${SIBLING_MODEL}`;
}

/**
 * The binding the ninth rule's hint for a control named by its own text
 * gives as its model: the AI page's Test Key, which shows "Test Key" and is
 * named "Test Key for" its provider. The self-test holds it to the AI page's
 * template, as it holds SIBLING_MODEL.
 */
export const SIBLING_TEXT_MODEL = "'settings.testApiKeyFor' | translate: { provider: providerName('gemini') }";

/**
 * The fix the ninth rule prints under a hit named by its own text,
 * SIBLING_TEXT_MODEL its example. The name a screen reader hears has to hold
 * the words a sighted user sees, so a speech user can say them (WCAG 2.5.3),
 * as itemlessTextHint asks of a control stamped once per item.
 */
export function siblingTextHint() {
  return (
    'keep the words it shows, add what it acts on: bind [attr.aria-label] to a key whose sentence holds ' +
    `the control's own text and says what it acts on, as ${SIBLING_TEXT_MODEL}`
  );
}

/**
 * Per-item controls named by a key with no parameters that the sixth rule
 * found when it landed, outside what that change fixed. Each row is a file, a
 * key, how many controls in that file carry it, and what repeats them. Empty
 * is the goal: a row is a debt with a name, and it goes when its controls name
 * their item.
 */
export const ITEMLESS_FROZEN = [];

/**
 * Sets one rule's hits (`{ site, tag, key }`, `site` a repo-relative
 * `file:line`) against its frozen rows. A hit and a row match on the hit's
 * file and their key, so a frozen control that only moves still matches.
 * Hits are tallied per row: `fresh` are the hits no row names, and `drift` the
 * rows whose tally is not their count (a tally of 0 is a row with nothing left
 * to freeze), each with the sites it matched. Both fail.
 */
export function againstFrozen(hits, frozen) {
  const fileOf = (site) => site.slice(0, site.lastIndexOf(':'));
  const matched = frozen.map(() => []);
  const fresh = [];
  for (const hit of hits) {
    const index = frozen.findIndex((row) => row.file === fileOf(hit.site) && row.key === hit.key);
    if (index === -1) fresh.push(hit);
    else matched[index].push(hit.site);
  }
  const drift = frozen
    .map((row, index) => ({ file: row.file, key: row.key, count: row.count, sites: matched[index] }))
    .filter((row) => row.sites.length !== row.count);
  return { fresh, drift };
}

/** The attributes that name other elements by id, each a list of one or more. */
const IDREF_ATTRS = new Set(['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'for']);

/**
 * Each attribute in a tag, with its value when it has one, quoted or not. A
 * quoted value is stepped over whole, so a word inside an expression is never
 * read as an attribute. A bound attribute keeps its brackets in its name, so
 * `[attr.aria-labelledby]` and `[for]` are not the literal ones.
 */
const ATTRIBUTE = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/**
 * The literal ids a template declares, and each id its literal references
 * name, `{ line, tag, attr, id }` with the attribute's own line. A value
 * holding an interpolation is neither.
 */
export function readIds(source) {
  const declared = new Set();
  const references = [];
  walkTemplate(source, ({ name, attrs, line }) => {
    for (const attribute of attrs.matchAll(ATTRIBUTE)) {
      const attr = attribute[1].toLowerCase();
      const value = attribute[2] ?? attribute[3] ?? attribute[4];
      if (value === undefined || value.includes('{{')) continue;
      if (attr === 'id') {
        declared.add(value);
        continue;
      }
      if (!IDREF_ATTRS.has(attr)) continue;
      const at = line + attrs.slice(0, attribute.index).split('\n').length - 1;
      for (const id of value.split(/\s+/).filter(Boolean)) references.push({ line: at, tag: name, attr, id });
    }
  });
  return { declared, references };
}

/**
 * The id a tag declares as readIds reads one, a literal `id` holding no
 * interpolation, or undefined.
 */
const literalId = (attrs) =>
  attributesOf(attrs).find(
    ({ name, value }) => name.toLowerCase() === 'id' && value !== undefined && !value.includes('{{')
  )?.value;

/**
 * Every id a literal reference names that no literal `id` in the same
 * template declares, before or after it. Returns `{ line, tag, attr, id }`
 * for each.
 */
export function scanDanglingIds(source) {
  const { declared, references } = readIds(source);
  return references.filter((reference) => !declared.has(reference.id));
}

/**
 * The Material toggles that render their own control and name it from their
 * label or their inputs: a button toggle renders a button, projects what it
 * holds into it and hands it its `aria-label` and `aria-labelledby` inputs.
 */
const TOGGLE_TAGS = new Set(['mat-checkbox', 'mat-slide-toggle', 'mat-radio-button', 'mat-button-toggle']);

/**
 * The Material chips a user acts on, each rendering the control it lands on
 * inside itself and projecting what it holds into it, in both tag spellings
 * Material's selectors give each: `mat-chip-option` or
 * `mat-basic-chip-option`, `mat-chip-row` or `mat-basic-chip-row`. A static
 * `mat-chip` is no action and is not read. Material takes each of the four as
 * an attribute too, `<span mat-chip-option>`, which controlTag reads.
 */
const CHIP_TAGS = new Set(['mat-chip-option', 'mat-chip-row', 'mat-basic-chip-option', 'mat-basic-chip-row']);

/**
 * The tag an element is read as: the chip an attribute makes it, spelled as
 * one of CHIP_TAGS whole, `<div mat-basic-chip-row>` being a
 * `mat-basic-chip-row`, or else its own.
 */
const controlTag = (name, attrs) =>
  attributesOf(attrs).find(({ name: attr }) => CHIP_TAGS.has(attr))?.name ?? name;

/**
 * The attributes of a tag as ATTRIBUTE reads them, `{ name, value }`, the
 * value undefined where none is written. A word inside another attribute's
 * value is never one of them.
 */
function attributesOf(attrs) {
  return Array.from(attrs.matchAll(ATTRIBUTE), (attribute) => ({
    name: attribute[1],
    value: attribute[2] ?? attribute[3] ?? attribute[4],
  }));
}

/** A label's branch that leaves no name: `null`, `undefined` or an empty string, in any quote. */
const NO_NAME = /^(?:null|undefined|''|""|``)$/;

/**
 * The state in which a label's expression names nothing: its top-level
 * ternary (splitTernary), in any parentheses that wrap it whole, with one
 * branch that leaves no name (NO_NAME), as `{ condition, holds }`, the
 * condition as normalCondition reads it and `holds` its value in that state:
 * false for `c ? x : null`, true for `c ? null : x`. Null when the expression
 * names something in every state as far as this reads it: a branch that
 * leaves no name nested deeper, and a condition with a pipe at its top level,
 * are not read.
 */
function absentWhen(expression) {
  const ternary = splitTernary(unwrapParentheses(expression));
  if (!ternary || topLevelPipe(ternary.condition) >= 0) return null;
  const whenTrue = NO_NAME.test(unwrapParentheses(ternary.whenTrue));
  const whenFalse = NO_NAME.test(unwrapParentheses(ternary.whenFalse));
  return whenTrue === whenFalse ? null : { condition: normalCondition(ternary.condition), holds: whenTrue };
}

/**
 * Where none of a tag's attributes among `names` names it: null when one
 * names it in every state, or else a Map from each condition known in that
 * state to the value it holds there, empty when nothing names the tag at all.
 * An empty or blank value names nothing: the name is then computed from what
 * the control holds, as though the attribute were not written, so it is read
 * as not written; an `<img>` with an empty alt is silent the same way
 * (shownBy). A value that is not blank names the tag in every state, unless
 * it is bound, or a literal that is one interpolation, and its expression
 * leaves no name in one state (absentWhen): it names the tag in the other
 * state only. Two such labels, one null while a condition holds and one while
 * it does not, name the tag in every state.
 */
function unnamedState(attrs, names) {
  const state = new Map();
  for (const { name, value } of attributesOf(attrs)) {
    if (!names.has(name) || value === undefined || value.trim() === '') continue;
    const expression = name.startsWith('[') ? value : ONE_INTERPOLATION.exec(value)?.[1];
    const absent = expression === undefined ? null : absentWhen(expression);
    if (!absent || state.get(absent.condition) === !absent.holds) return null;
    state.set(absent.condition, absent.holds);
  }
  return state;
}

/** True when one of a tag's attributes among `names` names it in every state (unnamedState). */
const namedBy = (names) => (attrs) => unnamedState(attrs, names) === null;

/**
 * The names a toggle hands to the control inside it: `aria-label` or
 * `aria-labelledby`, literal, interpolated or bound to the input
 * (`[aria-label]`, `[aria-labelledby]`), each with a value that is not blank.
 * `[attr.aria-label]` and `[attr.aria-labelledby]` are not among them, since
 * they land on the host, and neither is any other spelling that ends in the
 * name, such as `bind-attr.aria-label`.
 */
const TOGGLE_NAMES = new Set(['aria-label', 'aria-labelledby', '[aria-label]', '[aria-labelledby]']);

/**
 * The names a chip hands to the control inside it: its `aria-label` input
 * alone, literal, interpolated or bound (`[aria-label]`). A chip takes no
 * `aria-labelledby`, and its host binding clears the host's own `aria-label`,
 * so `[attr.aria-label]` names nothing.
 */
const CHIP_NAMES = new Set(['aria-label', '[aria-label]']);

/** MatSlider's thumb input, in each of its three spellings. */
const SLIDER_THUMBS = new Set(['matSliderThumb', 'matSliderStartThumb', 'matSliderEndThumb']);

const isSliderThumb = (attrs) => attributesOf(attrs).some(({ name }) => SLIDER_THUMBS.has(name));

/**
 * The names a slider's thumb carries itself. The thumb is a plain input, so
 * the attribute bindings land on it too; each needs a value that is not
 * blank (namedBy).
 */
const THUMB_NAMES = new Set([...TOGGLE_NAMES, '[attr.aria-label]', '[attr.aria-labelledby]']);

const thumbNamed = namedBy(THUMB_NAMES);

/**
 * The block keywords that carry on the block before them rather than open
 * one of their own: an `@if`'s `@else` and `@else if`, an `@for`'s `@empty`,
 * and a `@defer`'s `@placeholder`, `@loading` and `@error`.
 */
const CHAIN_CONTINUES = new Set(['else', 'empty', 'placeholder', 'loading', 'error']);

/**
 * Opens one block in the tree readTree builds: a new chain, a further branch
 * of the chain just closed, or a case of the open switch. `open` is the stack
 * of open frames, innermost last; the branch opened goes on top of it.
 * `group` holds the keywords of the bodiless heads grouped with this one
 * (readBlockHead): the group is one branch, and one holding an `@default`
 * completes its switch as the `@default` alone does. The branch of an `@if`
 * and of an `@else if` keeps its condition (conditionOf).
 */
function openTreeBlock(keyword, header, open, group = []) {
  const parent = open.at(-1);
  const elseIf = keyword === 'else' && /^\s*if\b/.test(header);
  const condition = keyword === 'if' || elseIf ? conditionOf(header.replace(/^\s*if\b/, '')) : undefined;
  const branch = { type: 'branch', children: [], ...(condition === undefined ? {} : { condition }) };
  const previous = parent.children.at(-1);
  if (CHAIN_CONTINUES.has(keyword) && previous?.type === 'chain') {
    previous.branches.push(branch);
    if (keyword === 'empty' || (keyword === 'else' && !/^\s*if\b/.test(header))) previous.complete = true;
  } else if ((keyword === 'case' || keyword === 'default') && parent.type === 'chain') {
    parent.branches.push(branch);
    if (keyword === 'default' || group.includes('default')) parent.complete = true;
  } else if (keyword === 'switch') {
    const chain = { type: 'chain', kind: keyword, branches: [], complete: false, children: [] };
    parent.children.push(chain);
    open.push(chain);
    return;
  } else {
    parent.children.push({ type: 'chain', kind: keyword, branches: [branch], complete: false });
  }
  open.push(branch);
}

/**
 * A template read as a tree, for the eighth rule. An element is
 * `{ type: 'element', name, attrs, line, children }`; a run of text that
 * renders something, an interpolation or anything left once block syntax is
 * taken out, is `{ type: 'text' }`; a block is a chain of its branches,
 * `{ type: 'chain', kind, branches, complete }`, `kind` being the keyword
 * that opened it and each branch `{ type: 'branch', children }`, an `@if`'s
 * and an `@else if`'s carrying its `condition` too (conditionOf). A chain is
 * complete when, whatever its condition, one of its branches renders: an `@if`
 * that ends in a plain `@else`, an `@switch` with an `@default`, alone or in
 * a group of bodiless heads (readBlockHead), or closed by the exhaustive
 * `@default never;`, which the compiler holds to a `@case` for every value
 * its subject's type takes, an `@for` with an `@empty`. A `@defer`
 * never is, whatever follows it. Returns the root, a branch holding the
 * template's top level.
 *
 * Interpolations are set aside before block syntax is read, as readBlocks
 * sets them aside, since their braces are an expression's; an `@let`
 * declares a value and renders nothing (readBlockHead).
 */
function readTree(source) {
  const masked = maskComments(source);
  const root = { type: 'branch', children: [] };
  const open = [root];
  const readRun = (run) => {
    const plain = run.replace(/\{\{[\s\S]*?\}\}/g, (body) => 'x'.padEnd(body.length));
    let from = 0;
    const text = (to) => {
      if (/\S/.test(plain.slice(from, to))) open.at(-1).children.push({ type: 'text' });
    };
    let group = [];
    let i = 0;
    while (i < plain.length) {
      if (plain[i] === '}') {
        text(i);
        const block = open.findLastIndex((frame) => frame.type !== 'element');
        if (block > 0) open.length = block;
        i += 1;
        from = i;
        continue;
      }
      const head = plain[i] === '@' ? readBlockHead(plain, i) : null;
      if (!head) {
        i += 1;
        continue;
      }
      text(i);
      if (head.grouped) group.push(head.keyword);
      else {
        if (head.opens) openTreeBlock(head.keyword, head.header, open, group);
        else if (head.keyword === 'default never' && open.at(-1).type === 'chain') open.at(-1).complete = true;
        group = [];
      }
      i = head.next;
      from = i;
    }
    text(plain.length);
  };
  const tag = new RegExp(ANY_TAG.source, 'g');
  let last = 0;
  let match;
  while ((match = tag.exec(masked)) !== null) {
    readRun(masked.slice(last, match.index));
    last = tag.lastIndex;
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((frame) => (frame.type === 'element' ? frame.name : null)).lastIndexOf(name);
      if (at > 0) open.length = at;
      continue;
    }
    const element = { type: 'element', name, attrs, line: lineOf(masked, match.index), children: [] };
    open.at(-1).children.push(element);
    if (!/\/\s*$/.test(attrs) && !VOID_ELEMENTS.has(name)) open.push(element);
  }
  readRun(masked.slice(last));
  return root;
}

/**
 * What renders nothing that names a control, and what names it in every
 * state. Each reading below also says what `always` would be were no bound
 * `aria-hidden` to hide anything (`unhidden`).
 */
const SILENT = { ever: false, always: false, unhidden: false };
const SPOKEN = { ever: true, always: true, unhidden: true };

/** The spellings of an image's alternative text. */
const ALT_NAMES = new Set(['alt', '[alt]', '[attr.alt]']);

/**
 * Attributes that fill an element with something the template does not hold
 * as a child: text a property binding writes, or a template an outlet stamps.
 */
const FILLED_BY = new Set(['[textContent]', '[innerText]', '[innerHTML]', '*ngTemplateOutlet', '[ngTemplateOutlet]']);

/** True when one of FILLED_BY fills an element, so what it renders is not its children. */
const filledBy = (attrs) => attributesOf(attrs).some(({ name }) => FILLED_BY.has(name));

/** The state the readers below read a control in when no condition is known: every state. */
const EVERY_STATE = new Map();

/**
 * What a list of nodes renders that can name the control holding them:
 * `ever`, in at least one state of their blocks; `always`, in every state.
 * One node that renders in every state is enough, and so are two hidden in
 * turn (shownInTurn); with nothing hidden, one node that would is enough
 * (`unhidden`). `given` narrows the states read to those where each
 * condition it holds has the value it maps to, as unnamedState gives them:
 * an `@if` on one of them is read as it renders there (spokenBy).
 */
function spokenIn(nodes, given = EVERY_STATE) {
  const parts = nodes.map((node) => spokenBy(node, given));
  return {
    ever: parts.some((part) => part.ever),
    always: parts.some((part) => part.always) || shownInTurn(nodes, given),
    unhidden: parts.some((part) => part.unhidden),
  };
}

/**
 * True when two of the nodes are hidden in turn: elements with one bound
 * `aria-hidden` each (hiddenOn) whose expressions cannot both hold, read as
 * two `@if` conditions are (conditionsExclude), `x` and `!x` say. Only a value
 * that is true hides, so one of the two shows in every state, and when each
 * renders words wherever it shows (shownBy), words render in every state. A
 * `mat-icon`, an `<ng-template>` and an element with a literal
 * `aria-hidden="true"` take no turn, as spokenBy reads them.
 */
function shownInTurn(nodes, given = EVERY_STATE) {
  const inTurn = nodes.filter(
    (node) =>
      node.type === 'element' &&
      node.name !== 'mat-icon' &&
      node.name !== 'ng-template' &&
      !literallyHidden(node.attrs) &&
      hiddenOn(node.attrs) !== null &&
      shownBy(node, given).always
  );
  return inTurn.some((a, i) => inTurn.slice(i + 1).some((b) => conditionsExclude(hiddenOn(a.attrs), hiddenOn(b.attrs))));
}

/** What an element renders inside itself (spokenIn), or SPOKEN when FILLED_BY fills it. */
function heldBy(element, given = EVERY_STATE) {
  return filledBy(element.attrs) ? SPOKEN : spokenIn(element.children, given);
}

/**
 * The value a condition takes in every state `given` narrows to: the value
 * given for it, or the opposite of the one given for its negation, either way
 * round (negatedBy), so `!c` is false where `c` holds and `c` where `!c` does;
 * undefined when neither is given.
 */
function holdsIn(given, condition) {
  if (given.has(condition)) return given.get(condition);
  const negated = negatedBy(condition);
  if (negated !== null && given.has(negated)) return !given.get(negated);
  for (const [known, holds] of given) {
    if (negatedBy(known) === condition) return !holds;
  }
  return undefined;
}

/**
 * The branches of a chain that render in some state `given` narrows to, and
 * whether one of them renders in every such state, read as Angular renders an
 * `@if` chain: a branch whose condition does not hold there (holdsIn) is
 * passed over, and one whose condition holds renders wherever no branch before
 * it does, so no branch after it is read and the chain is complete there. A
 * branch whose condition `given` does not decide, and every branch of any
 * other chain, is read as before, complete as the chain is.
 */
function branchesWhere(chain, given) {
  const branches = [];
  for (const branch of chain.branches) {
    const holds = branch.condition === undefined ? undefined : holdsIn(given, branch.condition);
    if (holds === false) continue;
    branches.push(branch);
    if (holds === true) return { branches, complete: true };
  }
  return { branches, complete: chain.complete };
}

/**
 * What one node renders that can name its control (spokenIn). Text does. A
 * chain renders in every state when it is complete and each of its branches
 * does, an `@if` chain read as it renders where `given` decides a branch's
 * condition, or its negation (branchesWhere). Of the elements, a
 * `mat-icon` renders its name only when it is written to be read, named with a
 * literal `aria-hidden="false"` (the first rule's shape), since MatIcon hides
 * it and its ligature otherwise; one with a literal `aria-hidden="true"` and
 * an `<ng-template>`, stamped elsewhere if at all, render nothing; one with a
 * bound `aria-hidden` (hiddenWhenBound) renders what it would render unhidden
 * (shownBy) in some states only, so never in every state on its own, though
 * two hidden in turn do (shownInTurn), and its `unhidden` is shownBy's; any
 * other element renders what shownBy says.
 */
function spokenBy(node, given = EVERY_STATE) {
  if (node.type === 'text') return SPOKEN;
  if (node.type === 'chain') {
    const { branches, complete } = branchesWhere(node, given);
    const parts = branches.map((branch) => spokenIn(branch.children, given));
    return {
      ever: parts.some((part) => part.ever),
      always: complete && parts.every((part) => part.always),
      unhidden: complete && parts.every((part) => part.unhidden),
    };
  }
  if (node.name === 'mat-icon') return NAMED.test(node.attrs) && LITERAL_VISIBLE.test(node.attrs) ? SPOKEN : SILENT;
  if (node.name === 'ng-template' || literallyHidden(node.attrs)) return SILENT;
  if (hiddenWhenBound(node.attrs)) {
    const shown = shownBy(node, given);
    return { ever: shown.ever, always: false, unhidden: shown.unhidden };
  }
  return shownBy(node, given);
}

/**
 * What an element that nothing hides renders that can name its control: an
 * `<img>` its alt when that is not empty; an `<ng-content>` and a component,
 * any other tag with a hyphen but an `<ng-container>`, words, since what they
 * render is not in this template; any other element what it holds (heldBy).
 */
function shownBy(node, given = EVERY_STATE) {
  if (node.name === 'img') {
    return attributesOf(node.attrs).some(({ name, value }) => ALT_NAMES.has(name) && value) ? SPOKEN : SILENT;
  }
  if (node.name === 'ng-content' || (node.name.includes('-') && node.name !== 'ng-container')) return SPOKEN;
  return heldBy(node, given);
}

/** True when a list of nodes holds a control-flow block, at any depth. */
function holdsBlock(nodes) {
  return nodes.some((node) => node.type === 'chain' || (node.type === 'element' && holdsBlock(node.children)));
}

/** Controls named by a label or an attribute, never by what they hold, whatever role they carry. */
const FIELD_TAGS = new Set(['select', 'textarea', 'mat-select']);

/**
 * Every control in a template the eighth rule reads, in the order its opening
 * tags come: `{ line, tag, kind, named, ever, always, unhidden, blocks }`. `kind` is
 * `'toggle'` for a checkbox, a slide toggle, a radio button or a button
 * toggle (TOGGLE_TAGS), `'chip'` for a chip option or a chip row
 * (CHIP_TAGS), `'slider'` for a slider, and `'plain'` for a button, a link or
 * an element with a control's literal role (CONTROL_ROLE), a void element or
 * a field (FIELD_TAGS) aside. `named` is true when an attribute names it in
 * every state (unnamedState): for a toggle one of TOGGLE_NAMES; for a chip
 * one of CHIP_NAMES; for a plain control any spelling of `aria-label` or
 * `aria-labelledby` with a value that is not blank, since each lands on a
 * plain element, as on a slider's thumb (THUMB_NAMES); for a slider, every
 * thumb carrying one (thumbNamed). `ever`, `always` and `unhidden` say what
 * it holds (heldBy), read only in the state where no attribute names it, and
 * `labelAbsent` is set when an attribute names it in the other: its label is
 * null in one state, and absent there. `blocks` says whether it holds a
 * control-flow block at any depth, whether or not words outside every block
 * already name it.
 */
function readControls(source) {
  const found = [];
  const thumbsIn = (nodes) =>
    nodes.flatMap((node) => {
      if (node.type === 'chain') return node.branches.flatMap((branch) => thumbsIn(branch.children));
      if (node.type !== 'element') return [];
      return [...(isSliderThumb(node.attrs) ? [node.attrs] : []), ...thumbsIn(node.children)];
    });
  const visit = (nodes) => {
    for (const node of nodes) {
      if (node.type === 'chain') {
        for (const branch of node.branches) visit(branch.children);
        continue;
      }
      if (node.type !== 'element') continue;
      const { attrs, line } = node;
      const name = controlTag(node.name, attrs);
      if (name === 'mat-slider') {
        const named = thumbsIn(node.children).every(thumbNamed);
        found.push({ line, tag: name, kind: 'slider', named, ever: named, always: named, blocks: false });
      } else if (
        (TEXT_NAMED_TAGS.has(name) || CONTROL_ROLE.test(attrs)) &&
        !VOID_ELEMENTS.has(name) &&
        !FIELD_TAGS.has(name)
      ) {
        const kind = TOGGLE_TAGS.has(name) ? 'toggle' : CHIP_TAGS.has(name) ? 'chip' : 'plain';
        const state = unnamedState(attrs, { toggle: TOGGLE_NAMES, chip: CHIP_NAMES, plain: THUMB_NAMES }[kind]);
        const given = state ?? EVERY_STATE;
        found.push({
          line,
          tag: name,
          kind,
          named: state === null,
          ...(state?.size > 0 ? { labelAbsent: true } : {}),
          ...(name === 'mat-icon' ? spokenBy(node, given) : heldBy(node, given)),
          blocks: holdsBlock(node.children),
        });
      }
      visit(node.children);
    }
  };
  visit(readTree(source).children);
  return found;
}

/**
 * Every control that names nothing in some state of its blocks, or in all of
 * them: a toggle or a plain control (readControls) that no attribute names
 * and that holds nothing rendering in every state, and a slider with a thumb
 * no attribute names, whatever the slider's host carries. Returns
 * `{ line, tag, sometimes }` for each, `line` being the opening tag's and
 * `sometimes` true when what the control holds renders in some states and
 * not in others: words inside an `@if` with no `@else`, an `@switch` with no
 * `@default` or an `@for` with no `@empty`, or inside an element with a
 * bound `aria-hidden`. A hit whose words would render in every state were
 * nothing hidden (readControls' `unhidden`) carries `hiddenBound: true`,
 * since a binding hides them and no block is to blame. A control whose label
 * is null in one state (readControls' `labelAbsent`) is named in the other,
 * so it is named sometimes whatever it holds, and its hit carries
 * `labelAbsent: true`.
 */
export function scanUnnamedControls(source) {
  return unnamedAmong(readControls(source));
}

/** The controls among readControls' that scanUnnamedControls reports, as it reports them. */
function unnamedAmong(controls) {
  return controls
    .filter((control) => !control.named && !control.always)
    .map(({ line, tag, ever, unhidden, labelAbsent }) =>
      labelAbsent
        ? { line, tag, sometimes: true, labelAbsent }
        : { line, tag, sometimes: ever, ...(unhidden ? { hiddenBound: true } : {}) }
    );
}

/**
 * Controls the eighth rule found unnamed in some state or in all, toggles and
 * sliders when it landed and buttons, links and controls by role when it
 * widened, outside what each change fixed. Rows as ITEMLESS_FROZEN's, read by
 * againstFrozen, the key being the tag; `why` says which control it is and
 * where its name went instead. Empty is the goal.
 */
export const UNNAMED_FROZEN = [];

/** The tags the tenth rule reads as a single-choice group (readGroups). */
const GROUP_TAGS = new Set(['mat-button-toggle-group', 'mat-radio-group']);

/** A literal `role="radiogroup"` on any other element, its value in either quote. */
const RADIOGROUP_ROLE = /(?<![\w.[-])role\s*=\s*(["'])radiogroup\1/;

/**
 * True when a toggle group surely lets more than one choice stand: a literal
 * `multiple` that is not `"false"` and does not interpolate, read as
 * Material's boolean input reads it, or `[multiple]` bound to `true`. Such a
 * group renders `role="group"`, which a reader enters without needing its
 * name. A `[multiple]` bound to anything else, or a literal one that
 * interpolates, may hold false, and the group then renders
 * `role="radiogroup"` (Material binds the role to `multiple`), so it is read
 * as possibly single and needs a name, which is harmless on a group that
 * turns out multiple.
 */
function isMultiple(attrs) {
  return attributesOf(attrs).some(
    ({ name, value }) =>
      (name === 'multiple' && value?.trim() !== 'false' && !value?.includes('{{')) ||
      (name === '[multiple]' && value?.trim() === 'true')
  );
}

/**
 * Every single-choice group in a template: a `mat-button-toggle-group` that
 * may be single (isMultiple), a `mat-radio-group`, and any element with a
 * literal `role="radiogroup"`. Each carries its role on its own host, so every
 * spelling of `aria-label` or `aria-labelledby` lands where the role is, as on
 * a slider's thumb (THUMB_NAMES), each with a value that is not blank, and
 * `named` holds when one names the group in every state (thumbNamed).
 * Returns `{ line, tag, named }` for each, `line` being the opening tag's.
 */
function readGroups(source) {
  const found = [];
  walkTemplate(source, ({ name, attrs, line }) => {
    const single =
      name === 'mat-button-toggle-group' ? !isMultiple(attrs) : GROUP_TAGS.has(name) || RADIOGROUP_ROLE.test(attrs);
    if (single) found.push({ line, tag: name, named: thumbNamed(attrs) });
  });
  return found;
}

/** The single-choice groups readGroups finds with no name, as `{ line, tag }`. */
export function scanUnnamedGroups(source) {
  return readGroups(source)
    .filter((group) => !group.named)
    .map(({ line, tag }) => ({ line, tag }));
}

/**
 * The spellings that bind an element's role in a template: the attribute and
 * the property binding, in brackets or with `bind-`. A literal `role` that
 * interpolates binds it too.
 */
const BOUND_ROLE = new Set(['[attr.role]', '[role]', 'bind-attr.role', 'bind-role']);

/**
 * Every role a template binds rather than writes (BOUND_ROLE, or a literal
 * `role="{{ … }}"`), as `{ line, tag, attr }`, `line` the binding's own. A
 * bound role is an expression this gate cannot evaluate, so a radiogroup or
 * a control behind one would be read as neither and pass unread: it is
 * refused, and written literally instead.
 */
export function scanBoundRoles(source) {
  const hits = [];
  walkTemplate(source, ({ name, attrs, line }) => {
    for (const attribute of attrs.matchAll(ATTRIBUTE)) {
      const attr = attribute[1];
      const value = attribute[2] ?? attribute[3] ?? attribute[4];
      if (value === undefined || !(BOUND_ROLE.has(attr) || (attr === 'role' && value.includes('{{')))) continue;
      hits.push({ line: line + attrs.slice(0, attribute.index).split('\n').length - 1, tag: name, attr });
    }
  });
  return hits;
}

/** A class decorator whose metadata may carry a `host` object. */
const DECORATED = /@(?:Component|Directive)\s*\(/;

/** A `host:` property opening its object, the match ending at the `{`. */
const HOST_METADATA = /\bhost\s*:\s*\{/g;

/** An `@HostBinding('…')`, with what it binds. */
const HOST_BINDING = /@HostBinding\(\s*(['"])([^'"]+)\1\s*\)/g;

/** A string literal written whole, in any quote, with no escape and no substitution. */
const STRING_LITERAL = /^(?:'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`)$/;

/**
 * The entries of each `host:` object in a TypeScript source, and each
 * `@HostBinding`, as `{ name, value, line }`. A `host` entry's `name` is its
 * key, quotes taken off (`'[attr.role]'` giving `[attr.role]`), and `value`
 * the string literal it is given, undefined when it is anything else. A
 * `@HostBinding('attr.role')` is the key its binding would be in `host`,
 * `[attr.role]`, with no value. Comments are masked first, so a
 * commented-out entry is none; the object is read to its own closing brace,
 * quoted strings stepped over (scanOutsideQuotes), and split at its top-level
 * commas and each entry's first top-level colon.
 */
function hostEntries(source) {
  const masked = maskComments(source);
  const entries = [];
  for (const match of masked.matchAll(HOST_METADATA)) {
    const open = match.index + match[0].length - 1;
    const body = masked.slice(open);
    const close = scanOutsideQuotes(body, (i, depth) => body[i] === '}' && depth === 0);
    if (close < 0) continue;
    const inner = body.slice(1, close);
    const bounds = [0];
    topLevelIndex(inner, (i) => {
      if (inner[i] === ',') bounds.push(i + 1);
      return false;
    });
    bounds.forEach((start, index) => {
      const entry = inner.slice(start, index + 1 < bounds.length ? bounds[index + 1] - 1 : inner.length);
      const colon = topLevelIndex(entry, (i) => entry[i] === ':');
      if (colon < 0) return;
      const name = entry.slice(0, colon).trim().replace(/^(['"])(.*)\1$/, '$2');
      const literal = STRING_LITERAL.exec(entry.slice(colon + 1).trim());
      const at = open + 1 + start + entry.length - entry.trimStart().length;
      entries.push({ name, value: literal ? (literal[1] ?? literal[2] ?? literal[3]) : undefined, line: lineOf(masked, at) });
    });
  }
  for (const match of masked.matchAll(HOST_BINDING)) {
    entries.push({ name: `[${match[2]}]`, value: undefined, line: lineOf(masked, match.index) });
  }
  return entries;
}

/** The `host` keys that bind a role, which this gate cannot evaluate. */
const HOST_BOUND_ROLE = new Set(['[attr.role]', '[role]']);

/** The `host` keys that name the host, whatever their value says. */
const HOST_NAMES = new Set([
  'aria-label', 'aria-labelledby', '[attr.aria-label]', '[attr.aria-labelledby]', '[aria-label]', '[aria-labelledby]',
]);

/**
 * The tenth rule over a component's or directive's TypeScript source (DECORATED): each
 * role its `host` metadata or an `@HostBinding` sets (hostEntries) that this
 * gate cannot read or that leaves a group unnamed, as `{ line, attr, bound }`.
 * A role bound in `host` (`'[attr.role]'`, `'[role]'`), by
 * `@HostBinding('attr.role')` or `@HostBinding('role')`, or given anything but
 * a string literal is `bound`, refused as a bound role in a template is
 * (scanBoundRoles). A literal `role: 'radiogroup'` is a single-choice group on
 * the host and needs a name there: an `aria-label` or `aria-labelledby` in
 * any spelling among the same source's host entries and host bindings, with
 * a value that is not blank, as readGroups asks of one in a template. Any
 * other literal role is not read.
 */
export function scanHostRoles(source) {
  if (!DECORATED.test(source)) return [];
  const entries = hostEntries(source);
  const named = entries.some(({ name, value }) => HOST_NAMES.has(name) && value?.trim() !== '');
  const hits = [];
  for (const { name, value, line } of entries) {
    if (HOST_BOUND_ROLE.has(name) || (name === 'role' && value === undefined)) hits.push({ line, attr: name, bound: true });
    else if (name === 'role' && value.trim() === 'radiogroup' && !named) hits.push({ line, attr: name, bound: false });
  }
  return hits;
}

/**
 * The binding the tenth rule's hint shows, as the category manager's type
 * group carries it. The self-test holds the hint to that template, so the
 * model cannot drift from the code it quotes.
 */
const GROUP_MODEL = `[attr.aria-label]="'settings.categoryType' | translate"`;

/** What the tenth rule asks of an unnamed group. */
export function groupHint() {
  return (
    `name the group with a key that says what it chooses, ${GROUP_MODEL}, or with ` +
    `aria-labelledby on a visible label beside it, as the theme group does`
  );
}

/** Where the catalogs the eleventh rule reads stand, one `<locale>.json` for each of INTL_LOCALES. */
const CATALOG_DIR = 'src/assets/i18n';

/**
 * Each catalog's BCP 47 tag, translation.service.ts's INTL_LOCALES copied,
 * since a script cannot import the app's TypeScript. The self-test reads the
 * service and holds the copy to it, locale for locale.
 */
const INTL_LOCALES = { en: 'en-US', tc: 'zh-Hant-TW', ja: 'ja-JP' };

/** A letter or a digit, in any script. */
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** A script written without spaces between its words. */
const UNSPACED_CHARACTER = /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u;

/**
 * Whether shown words ending in `edge` stand apart from the name's `beside`
 * character: nothing is there, either is not a letter or digit, or either is
 * from a script with no spaces between its words. axe.ts's, copied with
 * holdsShownWords.
 */
function standsApart(edge, beside) {
  return (
    beside === undefined ||
    !WORD_CHARACTER.test(edge) ||
    !WORD_CHARACTER.test(beside) ||
    UNSPACED_CHARACTER.test(edge) ||
    UNSPACED_CHARACTER.test(beside)
  );
}

/**
 * Whether a control's `name` holds the words it `shows` whole, so a voice
 * user can say what they see (WCAG 2.5.3, Label in Name): axe.ts's
 * holdsShownWords, copied so that the gate reads a name as the specs do,
 * since a script cannot import the app's TypeScript. Both are read without
 * regard to case in the locale's own tag (INTL_LOCALES), a run of white space
 * as one space, and the words must stand as words in the name (standsApart):
 * "Edit" inside "Credit" is not held, and beside a Han or kana character the
 * edge is not read. Shown words that are none throw, as the original's do.
 * The self-test holds its source, standsApart's and the two character
 * classes' to axe.ts's, with the types taken out, and runs axe.spec.ts's
 * table through it.
 */
function holdsShownWords(name, shown, locale) {
  const intl = INTL_LOCALES[locale];
  const read = (text) => text.replace(/\s+/g, ' ').trim().toLocaleLowerCase(intl);
  const words = read(shown);
  if (!words) {
    throw new Error(`holdsShownWords: the control shows no words, so "${name}" has nothing to hold`);
  }
  const whole = read(name);
  const first = /^[\s\S]/u.exec(words)?.[0] ?? '';
  const last = /[\s\S]$/u.exec(words)?.[0] ?? '';
  for (let at = whole.indexOf(words); at !== -1; at = whole.indexOf(words, at + 1)) {
    const before = /[\s\S]$/u.exec(whole.slice(0, at))?.[0];
    const after = /^[\s\S]/u.exec(whole.slice(at + words.length))?.[0];
    if (standsApart(first, before) && standsApart(last, after)) return true;
  }
  return false;
}

/**
 * The catalog value at a dotted key: a string, an object (a plural or a
 * namespace), or undefined. check-i18n.mjs's, copied, since that script runs
 * its gate when it is imported.
 */
function catalogLeaf(catalog, key) {
  let node = catalog;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, part)) return undefined;
    node = node[part];
  }
  return node;
}

/** The CLDR cardinal categories that name a plural catalog value's members, as check-i18n.mjs reads them. */
const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** True when a catalog value is a plural: every key a category (PLURAL_CATEGORIES), every value a string. */
const isPlural = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).length > 0 &&
  Object.entries(value).every(([category, member]) => PLURAL_CATEGORIES.has(category) && typeof member === 'string');

/** The `aria-label` spellings among the names that reach a control; the others are `aria-labelledby`'s. */
const LABEL_NAMES = new Set(['aria-label', '[aria-label]', '[attr.aria-label]']);

/** A condition's negation as conditionsExclude reads one: the operand of `!x` (negatedBy), or `!(x)`. */
const negation = (condition) => negatedBy(condition) ?? `!(${condition})`;

/**
 * The states of a ternary, `{ path, key }`, each branch read by `read` and
 * its `path` led by the condition (normalCondition) in the first branch and by
 * its negation (negation) in the second.
 */
const branchStates = ({ condition, whenTrue, whenFalse }, read) => {
  const holds = normalCondition(condition);
  return [
    ...read(whenTrue).map(({ path, key }) => ({ path: [holds, ...path], key })),
    ...read(whenFalse).map(({ path, key }) => ({ path: [negation(holds), ...path], key })),
  ];
};

/**
 * The quoted keys a single pipe translates, `{ path, key }` each: one quoted
 * key, or a ternary of them nested to any depth, a branch that is no quoted
 * key read as no state.
 */
function quotedStates(expression) {
  const whole = unwrapParentheses(expression);
  const key = QUOTED_KEY.exec(whole)?.[2];
  if (key) return [{ path: [], key }];
  const ternary = splitTernary(whole);
  return ternary ? branchStates(ternary, quotedStates) : [];
}

/**
 * The catalog keys an expression names or shows, each with the state it
 * holds in: `{ path, key }`, `path` the conditions of the ternaries around it,
 * outermost first, a second branch's as its negation. A key is one quoted key
 * piped through translate, with parameters or none, or a ternary of quoted
 * keys piped once, the expression reader's spellings (bareKeyOf) with
 * parameters allowed, since what fills a placeholder is not read and the
 * placeholder stands in the catalog's words as written. A branch that is
 * `null`, `undefined`, an empty string, a method's or a member's value or
 * anything else is no state: what it names is not read there. A first branch
 * piped without parentheses gives none, as Angular rejects the spelling.
 */
function keyStates(expression) {
  const whole = unwrapParentheses(expression);
  const ternary = splitTernary(whole);
  if (ternary && topLevelPipe(ternary.condition) < 0) {
    return topLevelPipe(ternary.whenTrue) >= 0 ? [] : branchStates(ternary, keyStates);
  }
  const pipe = topLevelPipe(whole);
  if (pipe < 0) return [];
  const rest = whole.slice(pipe + 1);
  if (!/^\s*translate\s*(?::|$)/.test(rest) || topLevelPipe(rest) >= 0) return [];
  return quotedStates(whole.slice(0, pipe));
}

/**
 * The state a block opened in a control's text renders in (shownStates):
 * `{ path, chain }`. An `@if` adds its condition (conditionOf); an `@else if`
 * or an `@else` adds the negation (negation) of each condition its chain held
 * before it, read from the branch just closed, and an `@else if` its own; any
 * other block adds nothing. `chain` is the conditions an `@if` chain has held
 * so far.
 */
function blockState({ keyword, header }, parent, closed) {
  if (keyword !== 'if' && keyword !== 'else') return { path: parent.path };
  const elseIf = keyword === 'else' && /^\s*if\b/.test(header);
  const before = keyword === 'else' ? (closed?.chain ?? []) : [];
  const condition = keyword === 'if' || elseIf ? conditionOf(header.replace(/^\s*if\b/, '')) : undefined;
  const passed = before.filter((held) => held !== undefined).map(negation);
  return {
    path: [...parent.path, ...passed, ...(condition === undefined ? [] : [condition])],
    chain: [...before, condition],
  };
}

/**
 * The catalog keys a control shows, from the runs readOwnTexts keeps for it,
 * each with the state it shows in: `{ path, key }` for each key an
 * interpolation holds (keyStates), `path` the conditions of the blocks around
 * it (blockState), outermost first, and then of the ternaries it sits in.
 * Interpolations are set aside before block syntax is read, as readBlocks
 * sets them aside; an interpolation that is no key shows words this rule does
 * not read.
 */
function shownStates(runs) {
  const interpolations = [];
  const plain = runs.join(' ').replace(/\{\{([\s\S]*?)\}\}/g, (_, body) => {
    interpolations.push(body);
    return ` \u0000${interpolations.length - 1}\u0000 `;
  });
  const states = [];
  const open = [{ path: [] }];
  let closed = null;
  let i = 0;
  while (i < plain.length) {
    if (plain[i] === '\u0000') {
      const end = plain.indexOf('\u0000', i + 1);
      const { path } = open.at(-1);
      for (const state of keyStates(interpolations[Number(plain.slice(i + 1, end))])) {
        states.push({ path: [...path, ...state.path], key: state.key });
      }
      i = end + 1;
    } else if (plain[i] === '}') {
      if (open.length > 1) closed = open.pop();
      i += 1;
    } else {
      const head = plain[i] === '@' ? readBlockHead(plain, i) : null;
      if (head?.opens) open.push(blockState(head, open.at(-1), closed));
      i = head ? head.next : i + 1;
    }
  }
  return states;
}

/**
 * The attributes among `names` a tag carries with a value that is not blank,
 * `{ name, value, index }`, `index` being where each stands in `attrs`.
 */
const namesWritten = (attrs, names) =>
  Array.from(attrs.matchAll(ATTRIBUTE), (attribute) => ({
    name: attribute[1],
    value: attribute[2] ?? attribute[3] ?? attribute[4],
    index: attribute.index,
  })).filter(({ name, value }) => names.has(name) && value !== undefined && value.trim() !== '');

/**
 * The catalog keys an `aria-label` among `names` names a control by, the
 * spellings that reach it (the eighth rule's TOGGLE_NAMES, CHIP_NAMES or
 * THUMB_NAMES), bound or as a literal that is one interpolation: `{ path, key,
 * line }` (keyStates), `line` the label's own. None when an `aria-labelledby`
 * among `names` carries a value that is not blank, since its name wins over
 * the label's.
 */
function labelStates(attrs, line, names) {
  const written = namesWritten(attrs, names);
  if (written.some(({ name }) => !LABEL_NAMES.has(name))) return [];
  return written.flatMap(({ name, value, index }) => {
    const expression = name.startsWith('[') ? value : ONE_INTERPOLATION.exec(value)?.[1];
    if (expression === undefined) return [];
    const at = line + attrs.slice(0, index).split('\n').length - 1;
    return keyStates(expression).map((state) => ({ ...state, line: at }));
  });
}

/**
 * The sentences a name's catalog value and a shown key's are compared in,
 * `[reads, shows, category]`: two plurals category by category, a category
 * one lacks read as its `other`, as TranslationService picks a member; a
 * plural beside a string member by member; two strings as they are.
 * `category` is the plural category the pair is read in, undefined for two
 * strings. None when either is a namespace or a key the catalog lacks.
 */
function memberPairs(name, shown) {
  if (isPlural(name) && isPlural(shown)) {
    return [...new Set([...Object.keys(name), ...Object.keys(shown)])]
      .map((category) => [name[category] ?? name.other, shown[category] ?? shown.other, category])
      .filter(([reads, shows]) => reads !== undefined && shows !== undefined);
  }
  const members = (value) =>
    typeof value === 'string' ? [[value]] : isPlural(value) ? Object.entries(value).map(([category, member]) => [member, category]) : [];
  return members(name).flatMap(([reads, of]) => members(shown).map(([shows, category]) => [reads, shows, of ?? category]));
}

/**
 * The marks a voice user does not say at the end of shown words: an
 * ellipsis, `...` or `…`, a colon, a semicolon, a comma, a stop, a question
 * or an exclamation mark, each in its full-width form too, an ideographic
 * comma, and the arrows `›`, `»` and `→`, any run of them, white space
 * between them read past.
 */
const TRAILING_MARKS = /(?:\s*(?:\.\.\.|[…:;,.?!：；，。？！、›»→]))+$/u;

/** The marks a voice user does not say at the start of shown words: a plus, in either width, and the arrows `‹`, `«` and `←`. */
const LEADING_MARKS = /^(?:[+＋‹«←]\s*)+/u;

/** Words with the marks at their edges (TRAILING_MARKS, LEADING_MARKS) folded away, trimmed. */
const foldEdges = (words) => words.trim().replace(TRAILING_MARKS, '').replace(LEADING_MARKS, '').trim();

/** A catalog placeholder, `{{name}}`, white space inside its braces allowed, its name captured. */
const SLOT = /\{\{\s*(\w+)\s*\}\}/g;

/**
 * Words with each placeholder (SLOT) read as one word of letters, its name
 * between two `ph`s, as the words that fill it read: so `Edit{{description}}`
 * does not hold `Edit` as words, as `EditCoffee` does not, and a placeholder
 * beside a Han or kana character stands apart from it, as that script's
 * words do.
 */
const slotted = (words) => words.replace(SLOT, 'ph$1ph');

/**
 * The shown words a name lacks, for a hit to say: each word of `shows`
 * between white space that `reads` does not hold as a word (holdsShownWords),
 * or `shows` whole when each is there but not together and in order. The
 * marks at the edges are folded on both sides (foldEdges) and each
 * placeholder read as a word (slotted), as the hold reads them.
 */
function missingWords(reads, shows, locale) {
  const name = slotted(foldEdges(reads));
  const words = foldEdges(shows).replace(SLOT, '{{$1}}');
  const lacking = words.split(/\s+/).filter((word) => word && !holdsShownWords(name, slotted(word), locale));
  return lacking.length > 0 ? lacking : [words];
}

/**
 * True when two states, `{ path }` each, never render at once: a condition of
 * one excludes one of the other's, as two `@if`s are read (conditionsExclude).
 */
const statesApart = (a, b) => a.path.some((x) => b.path.some((y) => conditionsExclude(x, y)));

/**
 * The catalog value a name of several keys reads, from each key's `values`
 * in the order they stand, joined by a space: as a browser joins the
 * elements an `aria-labelledby` names, and the keys one of those elements
 * shows as though white space stood between each two, which a browser joins
 * as Angular renders them, with none where none renders, a limit the
 * header states. One value as it is; strings joined; a plural
 * among them read category by category, a category one lacks read as its
 * `other` and a string the same in each, as memberPairs reads two plurals.
 * Undefined when a value is a namespace or a key the catalog lacks.
 */
function joinedValue(values) {
  if (values.length === 1) return values[0];
  if (values.some((value) => typeof value !== 'string' && !isPlural(value))) return undefined;
  if (values.every((value) => typeof value === 'string')) return values.join(' ');
  const categories = new Set(values.flatMap((value) => (isPlural(value) ? Object.keys(value) : [])));
  const member = (value, category) => (typeof value === 'string' ? value : (value[category] ?? value.other));
  return Object.fromEntries(
    [...categories]
      .map((category) => [category, values.map((value) => member(value, category))])
      .filter(([, members]) => members.every((value) => value !== undefined))
      .map(([category, members]) => [category, members.join(' ')])
  );
}

/**
 * True when two conditions cannot hold at once, as renderedTogether reads
 * them: conditionsExclude reads them so, or one is the other's negation whole
 * (negatedBy), as the `!(a && b)` an `@else` holds is its `@if`'s `a && b`
 * negated, which conditionsExclude, reading `a && b` by its conjuncts, does
 * not set apart.
 */
const conditionsApart = (x, y) =>
  conditionsExclude(x, y) ||
  negatedBy(normalCondition(x)) === normalCondition(y) ||
  negatedBy(normalCondition(y)) === normalCondition(x);

/**
 * The ways the keys one element shows (shownStates) render, each `{ path,
 * keys }`: one for each way of holding the conditions they sit under, `path`
 * holding each condition or its negation (negation), and `keys` the keys none
 * of whose conditions that way sets apart (conditionsApart), in the order
 * they stand. So a key under no condition is in every way, a key under an
 * `@if` with no `@else` is in the ways its condition holds in and not in the
 * others, an `@if`'s keys and its `@else`'s are in different ways, two
 * chains' keys meet in each combination, and two `@if`s that exclude each
 * other are in no way together. Conditions that exclude each other in a way
 * conditionsApart does not read are read together as well as in turn. A way
 * may hold no key; none when the element shows no key.
 */
function renderedTogether(states) {
  if (states.length === 0) return [];
  const atomOf = (condition) => negatedBy(normalCondition(condition)) ?? normalCondition(condition);
  const atoms = [...new Set(states.flatMap(({ path }) => path.map(atomOf)))];
  const ways = atoms.reduce(
    (holdings, atom) => holdings.flatMap((holding) => [[...holding, atom], [...holding, negation(atom)]]),
    [[]]
  );
  return ways.map((holding) => ({
    path: holding,
    keys: states
      .filter(({ path }) => path.every((condition) => !holding.some((held) => conditionsApart(held, condition))))
      .map(({ key }) => key),
  }));
}

/**
 * The name a literal `aria-labelledby` among `names` gives a control, read
 * where it points: `{ ids, states }`, `ids` as it lists them and each state
 * `{ path, keys, line }`, `keys` the catalog keys of the elements it names in
 * that state, in the order its ids stand, and `line` the attribute's own. An
 * element is read by what it holds as a control's own words are (readOwnTexts'
 * `targets`, shownStates), in each way of holding the conditions its keys
 * sit under (renderedTogether), and the states are every way of taking one
 * from each element that no condition keeps apart (statesApart). A state in
 * which the elements show no key is not read: a browser reads past an
 * `aria-labelledby` that gives no words, and the control's own words name
 * it there. Null when it is not read: no such `aria-labelledby`, or one
 * beside another spelling of it among `names`, one that interpolates, one
 * naming an id the template does not declare once with a literal `id`
 * (readIds' `declared`, literalId), one naming an element that shows no
 * catalog key, or one whose elements show none in any state.
 */
function pointerStates(attrs, line, names, declared, targets) {
  const written = namesWritten(attrs, names).filter(({ name }) => !LABEL_NAMES.has(name));
  if (written.length !== 1) return null;
  const [{ name, value, index }] = written;
  if (name !== 'aria-labelledby' || value.includes('{{')) return null;
  const ids = value.trim().split(/\s+/);
  if (!ids.every((id) => declared.has(id) && targets.get(id))) return null;
  let states = [{ path: [], keys: [] }];
  for (const id of ids) {
    const ways = renderedTogether(shownStates(targets.get(id)));
    states = states.flatMap((state) =>
      ways
        .filter((way) => !statesApart(state, way))
        .map((way) => ({ path: [...state.path, ...way.path], keys: [...state.keys, ...way.keys] }))
    );
  }
  const named = states.filter((state) => state.keys.length > 0);
  const at = line + attrs.slice(0, index).split('\n').length - 1;
  return named.length === 0 ? null : { ids, states: named.map((state) => ({ ...state, line: at })) };
}

/**
 * The eleventh rule's reading of one template: each control named by an
 * `aria-label` of catalog keys that reaches it (labelStates), or by a literal
 * `aria-labelledby` read where it points (pointerStates), and showing catalog
 * keys of its own (readOwnTexts' `seen`, shownStates), a `<mat-label>` not
 * among them, and each field's control an `aria-label` of catalog keys names,
 * showing its `<mat-label>`'s keys (readFields), as `{ line, tag, labels,
 * shown, pairs, hits }`, `line` the opening tag's, and `ids`, the ids it
 * points at, for one named by its `aria-labelledby`. `pairs` counts the
 * name's keys and shown keys set beside each other: two whose states no
 * condition keeps apart, a condition of one excluding one of the other's as
 * two `@if`s are read (statesApart). Each pair is read in every locale
 * `catalogs` holds that INTL_LOCALES knows (catalogLeaf, joinedValue,
 * memberPairs), the marks at the edges folded on both sides (foldEdges),
 * each placeholder read as a word (slotted) and shown words with no letter
 * or digit not read (WORD_CHARACTER), and `hits` are those whose name does
 * not hold the shown words (holdsShownWords): `{ line, tag, key, shown,
 * locale, reads, shows, missing }`, `line` the label's or the pointer's own,
 * `key` the name's keys joined ` + `, `shown` the shown key, `reads` and
 * `shows` the sentences compared, `missing` the shown words the name lacks
 * (missingWords), `category` beside them where a plural is read by its
 * category, and for a pointer `ids`.
 */
function readLabelInName(source, catalogs) {
  const kept = new Map();
  const targets = new Map();
  readOwnTexts(source, kept, targets);
  const labelOf = new Map(readFields(source).map(({ label, control }) => [control.at, label]));
  const { declared } = readIds(source);
  const locales = Object.keys(catalogs).filter((locale) => Object.hasOwn(INTL_LOCALES, locale));
  const reads = [];
  walkTemplate(source, ({ name: written, attrs, line, at }) => {
    const name = controlTag(written, attrs);
    const field = labelOf.get(at);
    const seen = field !== undefined ? kept.get(field) : name === 'mat-label' ? undefined : kept.get(at);
    if (seen === undefined) return;
    const names = TOGGLE_TAGS.has(name) ? TOGGLE_NAMES : CHIP_TAGS.has(name) ? CHIP_NAMES : THUMB_NAMES;
    const pointer = field === undefined ? pointerStates(attrs, line, names, declared, targets) : null;
    const labels =
      pointer?.states ?? labelStates(attrs, line, names).map(({ key, ...state }) => ({ ...state, keys: [key] }));
    const shown = shownStates(seen);
    if (labels.length === 0 || shown.length === 0) return;
    const pairs = new Map();
    for (const label of labels) {
      for (const words of shown) {
        if (statesApart(label, words)) continue;
        pairs.set(`${label.line} ${label.keys.join(' + ')} ${words.key}`, { label, words });
      }
    }
    const hits = new Map();
    for (const { label, words } of pairs.values()) {
      for (const locale of locales) {
        const catalog = catalogs[locale];
        const named = joinedValue(label.keys.map((key) => catalogLeaf(catalog, key)));
        for (const [reads, shows, category] of memberPairs(named, catalogLeaf(catalog, words.key))) {
          const held = foldEdges(shows);
          if (!WORD_CHARACTER.test(held) || holdsShownWords(slotted(foldEdges(reads)), slotted(held), locale)) continue;
          const key = label.keys.join(' + ');
          const hit = { line: label.line, tag: name, key, shown: words.key, locale, ...(category ? { category } : {}), reads, shows };
          hit.missing = missingWords(reads, shows, locale);
          if (pointer) hit.ids = pointer.ids;
          hits.set(JSON.stringify(hit), hit);
        }
      }
    }
    reads.push({
      line,
      tag: name,
      labels: [...new Set(labels.flatMap(({ keys }) => keys))],
      shown: [...new Set(shown.map(({ key }) => key))],
      pairs: pairs.size,
      hits: [...hits.values()],
      ...(pointer ? { ids: pointer.ids } : {}),
    });
  });
  return reads;
}

/**
 * Every name that does not hold the words its control shows, in some locale
 * of `catalogs`, a map from each of en, ja and tc to its parsed catalog, as
 * readLabelInName reads them: `{ line, tag, key, shown, locale, reads, shows,
 * missing }` for each, with `category` where a plural is read by its
 * category, `line` being the label's own and `key` its key, or for a name an
 * `aria-labelledby` gives, the pointer's line, the keys of the elements it
 * names joined ` + `, and `ids` beside them.
 */
export function scanLabelInName(source, catalogs) {
  return readLabelInName(source, catalogs).flatMap(({ hits }) => hits);
}

/**
 * Names that do not hold the words their control shows, outside what the
 * change that brought the eleventh rule fixed. Rows as ITEMLESS_FROZEN's,
 * read by againstFrozen (labelInNameAcross), the key being the name's as its
 * hits give it, and the count its hits, not its controls: one for each
 * language, shown key and plural category the name fails in, so a name that
 * splits one shown key in en, ja and tc counts 3, and the same name failing
 * in one more language drifts its row. `why` says which control it is and
 * why its name could not hold its words in that change. Empty is the goal,
 * and the rule landed with it empty.
 */
export const LABEL_IN_NAME_FROZEN = [];

/**
 * The eleventh rule across the templates the run reads, `{ key, source,
 * offset }` each, `key` its repo-relative file and `offset` the lines before
 * its source in that file: `names` the names it reads (readLabelInName),
 * `pointers` those an `aria-labelledby` gives, `pairs` their pairs of keys,
 * `unheld` every hit with its `site`, `file:line`, and `fresh` and `drift`,
 * the hits set against `frozen` (againstFrozen).
 */
function labelInNameAcross(sources, catalogs, frozen) {
  let names = 0;
  let pointers = 0;
  let pairs = 0;
  const unheld = [];
  for (const template of sources) {
    for (const read of readLabelInName(template.source, catalogs)) {
      names++;
      if (read.ids) pointers++;
      pairs += read.pairs;
      for (const hit of read.hits) unheld.push({ ...hit, site: `${template.key}:${hit.line + template.offset}` });
    }
  }
  return { names, pointers, pairs, unheld, ...againstFrozen(unheld, frozen) };
}

/** Quoted keys as a sentence lists them: `'a'`, `'a' and 'b'`, `'a', 'b' and 'c'`. */
const quotedKeys = (keys) =>
  keys.length === 1 ? `'${keys[0]}'` : `${keys.slice(0, -1).map((key) => `'${key}'`).join(', ')} and '${keys.at(-1)}'`;

/**
 * The lines the run prints for the eleventh rule's `findings`, each a hit
 * with its `site`, two for each: what the name reads in the hit's language,
 * the plural category it is read in where a plural is, beside what its
 * control shows, and the shown words it lacks (missingWords); then the fix.
 * A name an `aria-label` gives, or an `aria-labelledby` that fails beside a
 * shown key in some of `locales` and not in all, asks for its keys in that
 * language's catalog to hold the shown words as the rule reads them, the
 * marks at the edges folded (foldEdges): the element it points at holds
 * them in another language, so that language's keys split them. An
 * `aria-labelledby` that fails beside a shown key in every one of `locales`
 * asks to point at the element that shows them, a hint left to
 * `aria-describedby`.
 */
function labelInNameLines(findings, locales) {
  const failsIn = (finding) =>
    new Set(
      findings
        .filter(({ site, key, shown }) => site === finding.site && key === finding.key && shown === finding.shown)
        .map(({ locale }) => locale)
    );
  return findings.flatMap((finding) => {
    const { site, tag, key, shown, locale, category, reads, shows, missing, ids } = finding;
    const read = `reads "${reads}" in ${locale}${category ? ` (${category})` : ''}`;
    const lacks = `it lacks ${missing.map((word) => `"${word}"`).join(', ')}`;
    const keys = key.split(' + ');
    const hold = keys.length === 1 ? ' it holds' : ', joined by a space, they hold';
    const reword = `    → reword ${quotedKeys(keys)} in ${locale}.json so that${hold} "${foldEdges(shows)}" whole, as words\n`;
    if (!ids) return [`  ${site}  <${tag}> '${key}' ${read}, beside '${shown}' showing "${shows}": ${lacks}`, reword];
    const everywhere = locales.every((each) => failsIn(finding).has(each));
    return [
      `  ${site}  <${tag}> aria-labelledby="${ids.join(' ')}" ${read} ('${key}'), beside '${shown}' showing "${shows}": ${lacks}`,
      everywhere ? `    → point aria-labelledby at the element that shows "${shows}", and a hint at aria-describedby\n` : reword,
    ];
  });
}

/**
 * The file inputs of one template as the twelfth rule reads them: each
 * `<input>` whose literal `type` is `file`, in any case, as `{ line, refs,
 * inside }`, `line` its opening tag's, `refs` the references it declares
 * with no value, `#ref` or `ref-ref` (one with a value names a directive the
 * input exports), and `inside` each open element around it whose `(click)`
 * or `on-click` reads one of them (namesRead), `{ tag, line, ref, handler }`,
 * outermost first. The tags are walked over the masked template with
 * ANY_TAG, as scanOptionIcons walks them, walkTemplate left to the rules
 * that read blocks: a control-flow block is no element and is read through,
 * a closing tag closes the innermost open element of its name and every one
 * opened inside it, and a void or self-closing element holds nothing.
 */
function readFileInputs(source) {
  const masked = maskComments(source);
  const inputs = [];
  const open = [];
  ANY_TAG.lastIndex = 0;
  let match;
  while ((match = ANY_TAG.exec(masked)) !== null) {
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((element) => element.name).lastIndexOf(name);
      if (at >= 0) open.length = at;
      continue;
    }
    const attributes = attributesOf(attrs);
    const isFile = attributes.some(({ name: attr, value }) => attr.toLowerCase() === 'type' && value?.toLowerCase() === 'file');
    if (name === 'input' && isFile) {
      const refs = referencesOf(attributes.filter(({ value }) => value === undefined || value === ''));
      const inside = [];
      for (const element of open) {
        for (const handler of element.clicks) {
          const read = namesRead(handler);
          const ref = refs.find((each) => read.includes(each));
          if (ref !== undefined) inside.push({ tag: element.name, line: lineOf(masked, element.index), ref, handler });
        }
      }
      inputs.push({ line: lineOf(masked, match.index), refs, inside });
    }
    if (/\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name)) continue;
    const clicks = attributes
      .filter(({ name: attr, value }) => CLICK_BINDINGS.has(attr) && value !== undefined)
      .map(({ value }) => value);
    open.push({ name, index: match.index, clicks });
  }
  return inputs;
}

/**
 * Every file input inside an element whose click reads its reference, one
 * hit for each such element (readFileInputs): `{ line, ref, tag, at,
 * handler }`, `line` the input's, `ref` the reference read, `tag` and `at`
 * the element's tag and line, and `handler` its click's expression.
 */
export function scanFileInputsInsideClick(source) {
  return readFileInputs(source).flatMap(({ line, inside }) =>
    inside.map(({ tag, line: at, ref, handler }) => ({ line, ref, tag, at, handler }))
  );
}

/** The tags Material renders as a progress indicator, a spinner or a bar, each with `tabindex="-1"` on its host. */
const SPINNER_TAGS = new Set(['mat-spinner', 'mat-progress-spinner', 'mat-progress-bar']);

/** The two spellings of the binding that, given `null`, takes `tabindex` off a host. */
const TABINDEX_BINDING = new Set(['[attr.tabindex]', 'bind-attr.tabindex']);

/** Whether a tag is a control whose content a screen reader does not enter: a `<button>`, an `<a>`, or a literal `role="button"`. */
const holdsNoFocus = (name, attributes) =>
  name === 'button' ||
  name === 'a' ||
  attributes.some(({ name: attr, value }) => attr.toLowerCase() === 'role' && value?.trim().toLowerCase() === 'button');

/** The spellings that give a control a name of its own, literal and bound, by `aria-label` or `aria-labelledby`. */
const OWN_NAME_LITERAL = new Set(['aria-label', 'aria-labelledby']);
const OWN_NAME_BOUND = new Set(
  [...OWN_NAME_LITERAL].flatMap((attr) => [`[attr.${attr}]`, `[${attr}]`, `bind-attr.${attr}`, `bind-${attr}`])
);

/** Whether a bound expression is an empty literal, in any parentheses: `null`, `undefined` or an empty string (NO_NAME). */
const isEmptyLiteral = (expression) => NO_NAME.test(unwrapParentheses(expression.trim()));

/**
 * Whether a control names itself, so that it takes no name from what it
 * holds: a literal `aria-label` or `aria-labelledby` that is not blank, or a
 * bound one that is no empty literal (isEmptyLiteral) and has no state in
 * which it names nothing (absentWhen).
 */
const namesItself = (attributes) =>
  attributes.some(({ name, value }) => {
    if (value === undefined || value.trim() === '') return false;
    if (OWN_NAME_LITERAL.has(name)) return true;
    return OWN_NAME_BOUND.has(name) && !isEmptyLiteral(value) && absentWhen(value) === null;
  });

/** The names a tag gives an element it can be read by, `#x` or `ref-x`, each without its prefix. */
const referencesOf = (attributes) =>
  attributes
    .map(({ name }) => (name.startsWith('#') ? name.slice(1) : name.startsWith('ref-') ? name.slice(4) : ''))
    .filter(Boolean);

/** The two spellings that bind an outlet's template as an input. */
const OUTLET_BOUND = new Set(['[ngTemplateOutlet]', 'bind-ngTemplateOutlet']);

/**
 * The names an element's template outlet reads for the template it stamps
 * (namesRead): the whole expression of a bound outlet (OUTLET_BOUND), and of
 * a starred one what stands before its context.
 */
const stampedBy = (attributes) =>
  attributes.flatMap(({ name, value }) => {
    if (value === undefined) return [];
    if (OUTLET_BOUND.has(name)) return namesRead(value);
    return name === '*ngTemplateOutlet' ? namesRead(value.split(/[;,]|\s+context\s*:/)[0]) : [];
  });

/**
 * The controls an element stands in, `open` being the elements open around
 * it, innermost last: the innermost control written around it, and, while no
 * control has been met on the way out, those around each outlet that stamps
 * an `<ng-template>` it is written in. An outlet inside another template is
 * followed the same way, and `passed` holds the templates already followed,
 * so two that stamp each other end.
 */
function controlsAround(open, outlets, passed = new Set()) {
  const stamping = [];
  for (const element of open.toReversed()) {
    if (element.control) return [element, ...stamping];
    if (element.name !== 'ng-template' || passed.has(element)) continue;
    const within = new Set(passed).add(element);
    for (const outlet of outlets) {
      if (outlet.stamps.some((name) => element.references.includes(name))) {
        stamping.push(...controlsAround(outlet.open, outlets, within));
      }
    }
  }
  return stamping;
}

/**
 * The elements of one template that stand in a control (holdsNoFocus), as
 * `{ name, attributes, line, control, at, labelled }`, `name` and `line` the
 * element's, `control` and `at` the control's tag and line, and `labelled`
 * whether that control names itself (namesItself). The tags are walked as
 * readFileInputs walks them, and an element in an `<ng-template>` stands
 * where the template's outlets do (controlsAround). An element in more than
 * one control is given once, in the first that does not name itself, or in
 * the first where each does.
 */
function readInsideControls(source) {
  const masked = maskComments(source);
  const elements = [];
  const outlets = [];
  const open = [];
  ANY_TAG.lastIndex = 0;
  let match;
  while ((match = ANY_TAG.exec(masked)) !== null) {
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((element) => element.name).lastIndexOf(name);
      if (at >= 0) open.length = at;
      continue;
    }
    const attributes = attributesOf(attrs);
    const around = [...open];
    elements.push({ name, attributes, index: match.index, open: around });
    const stamps = stampedBy(attributes);
    if (stamps.length > 0) outlets.push({ stamps, open: around });
    if (/\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name)) continue;
    const isControl = holdsNoFocus(name, attributes);
    open.push({
      name,
      index: match.index,
      control: isControl,
      labelled: isControl && namesItself(attributes),
      references: referencesOf(attributes),
    });
  }
  return elements.flatMap(({ name, attributes, index, open: around }) => {
    const controls = controlsAround(around, outlets);
    if (controls.length === 0) return [];
    const control = controls.find(({ labelled }) => !labelled) ?? controls[0];
    return [
      {
        name,
        attributes,
        line: lineOf(masked, index),
        control: control.name,
        at: lineOf(masked, control.index),
        labelled: control.labelled,
      },
    ];
  });
}

/**
 * The spinners of one template that stand in a control, as the thirteenth
 * rule reads them: each `mat-spinner`, `mat-progress-spinner` or
 * `mat-progress-bar` (SPINNER_TAGS) with a
 * control open around it (readInsideControls), as `{ line, tag, control, at,
 * focusable }`, `focusable` true unless the spinner binds `tabindex` to
 * `null` as an attribute (TABINDEX_BINDING).
 */
function readControlSpinners(source) {
  return readInsideControls(source)
    .filter(({ name }) => SPINNER_TAGS.has(name))
    .map(({ name, attributes, line, control, at }) => ({
      line,
      tag: name,
      control,
      at,
      focusable: !attributes.some(({ name: attr, value }) => TABINDEX_BINDING.has(attr) && value?.trim() === 'null'),
    }));
}

/** The two spellings that give the shared spinner its `message`, bound or literal. */
const SPINNER_MESSAGE = new Set(['message', '[message]']);

/**
 * The shared spinners of one template that stand in a control, as the
 * fifteenth rule reads them: each `app-loading-spinner` with a control open
 * around it (readInsideControls), as `{ line, control, at, hidden, named,
 * labelled }`, `hidden` true when it carries exactly `[inControl]="true"`,
 * `named` true when it carries a `message` that is not empty
 * (SPINNER_MESSAGE): a literal one that is not blank, or a bound one that is
 * no empty literal (isEmptyLiteral), and `labelled` true when the control
 * names itself and so takes no name from the spinner.
 */
function readControlSharedSpinners(source) {
  return readInsideControls(source)
    .filter(({ name }) => name === 'app-loading-spinner')
    .map(({ attributes, line, control, at, labelled }) => ({
      line,
      control,
      at,
      hidden: attributes.some(({ name, value }) => name === '[inControl]' && value === 'true'),
      named: attributes.some(
        ({ name, value }) =>
          SPINNER_MESSAGE.has(name) && Boolean(value?.trim()) && !(name === '[message]' && isEmptyLiteral(value))
      ),
      labelled,
    }));
}

/**
 * Every shared spinner inside a control that would say the control's words
 * twice or leave it with none (readControlSharedSpinners): `{ line, control,
 * at }`, `line` the spinner's, `control` and `at` the innermost control's tag
 * and line. A control that names itself takes no name from what it holds, and
 * its spinner is no hit.
 */
export function scanDoubleNamingSpinners(source) {
  return readControlSharedSpinners(source)
    .filter(({ hidden, named, labelled }) => !labelled && (!hidden || !named))
    .map(({ line, control, at }) => ({ line, control, at }));
}

/**
 * Every spinner that takes focus inside a control (readControlSpinners):
 * `{ line, tag, control, at }`, `line` and `tag` the spinner's, `control` and
 * `at` the innermost control's tag and line.
 */
export function scanFocusableSpinners(source) {
  return readControlSpinners(source)
    .filter(({ focusable }) => focusable)
    .map(({ line, tag, control, at }) => ({ line, tag, control, at }));
}

/**
 * A literal `aria-hidden="true"` on an icon, its value in either quote, the
 * fourteenth rule's own: LITERAL_HIDDEN takes `"false"` too, and a named,
 * un-hidden icon is the fifth rule's. The lookbehind is LITERAL_HIDDEN's: it
 * refuses a match that begins inside a longer attribute name, one that only
 * ends in `aria-hidden` and is another attribute. That is a name running on
 * from a letter, a digit, `-`, `.` or `[`: `data-aria-hidden="true"`, and
 * the unbracketed `attr.aria-hidden="true"`. The bracketed bound spellings,
 * `[aria-hidden]="true"` and `[attr.aria-hidden]="true"`, are already no
 * match for the `]` before their `=`.
 */
const FLAG_HIDDEN = /(?<![\w.[-])aria-hidden\s*=\s*(["'])true\1/;

/** The attribute of the directive that opens a control's hidden flag, read as a whole attribute name. */
const OPENS_FLAG = 'appOpenFlagTooltip';

/**
 * The tooltips of one template that stand in a control: each element with a
 * tooltip (TOOLTIP) and a control open around it (CONTROL_TAGS,
 * CONTROL_ROLE), as `{ index, line, flag, controls }`, `index` and `line` its
 * opening tag's, `flag` whether it is a hidden flag, a `mat-icon` with a
 * literal `aria-hidden="true"` (FLAG_HIDDEN), and `controls` the controls
 * around it, outermost first, each `{ name, index, line, opens }`, `name` the
 * tag it is read as (controlTag) and `opens` whether it carries OPENS_FLAG.
 * The tags are walked as readFileInputs walks them.
 */
function readControlTooltips(source) {
  const masked = maskComments(source);
  const tooltips = [];
  const open = [];
  ANY_TAG.lastIndex = 0;
  let match;
  while ((match = ANY_TAG.exec(masked)) !== null) {
    const [, closing, rawName, attrs] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const at = open.map((element) => element.name).lastIndexOf(name);
      if (at >= 0) open.length = at;
      continue;
    }
    const controls = open.filter((element) => element.control);
    if (TOOLTIP.test(attrs) && controls.length > 0) {
      tooltips.push({
        index: match.index,
        line: lineOf(masked, match.index),
        flag: name === 'mat-icon' && FLAG_HIDDEN.test(attrs),
        controls: controls.map(({ kind: tag, index, opens }) => ({ name: tag, index, line: lineOf(masked, index), opens })),
      });
    }
    if (/\/\s*$/.test(attrs) || VOID_ELEMENTS.has(name)) continue;
    const kind = controlTag(name, attrs);
    open.push({
      name,
      kind,
      index: match.index,
      control: CONTROL_TAGS.has(kind) || CONTROL_ROLE.test(attrs),
      opens: attributesOf(attrs).some(({ name: attr }) => attr === OPENS_FLAG),
    });
  }
  return tooltips;
}

/**
 * The hidden flags of one template that stand in a control, as the
 * fourteenth rule reads them (readControlTooltips): `{ line, control, at,
 * opened }`, `line` its opening tag's, `control` and `at` the innermost
 * control's tag and line, and `opened` whether that control carries
 * OPENS_FLAG.
 */
function readControlFlags(source) {
  return readControlTooltips(source)
    .filter(({ flag }) => flag)
    .map(({ line, controls }) => {
      const { name, line: at, opens } = controls.at(-1);
      return { line, control: name, at, opened: opens };
    });
}

/**
 * Every hidden flag whose innermost control does not open it
 * (readControlFlags): `{ line, control, at }`, `line` the icon's, `control`
 * and `at` the control's tag and line.
 */
export function scanUnopenedFlags(source) {
  return readControlFlags(source)
    .filter(({ opened }) => !opened)
    .map(({ line, control, at }) => ({ line, control, at }));
}

/**
 * Every hidden flag that shares its innermost control with a second tooltip,
 * another flag's or any element's, at any depth in that control:
 * `{ line, control, at, second }`, `line`, `control` and `at` as
 * scanUnopenedFlags gives them and `second` the first other tooltip's line.
 * Two tooltips in arms that never render at once (walkTemplate's `arms`,
 * exclusiveArms) are one to a control.
 */
export function scanSecondTooltips(source) {
  const armsAt = new Map();
  walkTemplate(source, ({ at, arms }) => armsAt.set(at, arms));
  const tooltips = readControlTooltips(source);
  return tooltips
    .filter(({ flag }) => flag)
    .flatMap(({ index, line, controls }) => {
      const control = controls.at(-1);
      const second = tooltips.find(
        (other) =>
          other.index !== index &&
          other.controls.some((around) => around.index === control.index) &&
          !exclusiveArms(armsAt.get(index), armsAt.get(other.index))
      );
      return second === undefined ? [] : [{ line, control: control.name, at: control.line, second: second.line }];
    });
}

/** The spellings that give an element a router link: literal, interpolated or not, and bound. */
const ROUTER_LINK = new Set(['routerLink', '[routerLink]', 'bind-routerLink']);

/**
 * The elements a router link may stand on: a link, an image map's `<area>` and an SVG's `<svg:a>` included, and a
 * button, which a menu item and a page's call to act are.
 */
const LINK_TAGS = new Set(['a', 'area', 'svg:a', 'button']);

/**
 * The router links of one template (ROUTER_LINK), as `{ line, tag, attr,
 * reached }`, `line` the attribute's own and `reached` whether its element is
 * one the keyboard reaches and a screen reader names a control (LINK_TAGS).
 */
function readRouterLinks(source) {
  const links = [];
  walkTemplate(source, ({ name, attrs, line }) => {
    for (const attribute of attrs.matchAll(ATTRIBUTE)) {
      if (!ROUTER_LINK.has(attribute[1])) continue;
      const at = line + attrs.slice(0, attribute.index).split('\n').length - 1;
      links.push({ line: at, tag: name, attr: attribute[1], reached: LINK_TAGS.has(name) });
    }
  });
  return links;
}

/** Every router link on an element that is no link and no button (LINK_TAGS, readRouterLinks), as `{ line, tag, attr }`. */
export function scanLinksOffAnchors(source) {
  return readRouterLinks(source)
    .filter(({ reached }) => !reached)
    .map(({ line, tag, attr }) => ({ line, tag, attr }));
}

/**
 * Which templates belong to a component rendered once per item somewhere.
 * `templates` is a list of `{ key, selector, source }`, `selector` being the
 * owning component's element selector or null. A template is repeated when
 * another stamps its selector inside a repeat, or uses it at all inside a
 * template that is itself repeated; the second clause runs to a fixed point,
 * so a card inside a repeated row is repeated too. Returns the set of keys.
 *
 * With `casesApart`, a selector under an `@case` on the `@for`'s own item is
 * stamped once (walkTemplate), as the dashboard stamps each of its cards,
 * unless two or more cases lifting that `@for` reach it, in one switch or in
 * two, written there or stamped by what they stamp (heldApartAcross, or
 * `apart` when the caller has it): then it renders once per item that
 * reaches any of them, as the dashboard's card menu and empty state render
 * once per card, and stays repeated.
 */
export function repeatedTemplates(templates, { casesApart = false, apart = null } = {}) {
  const bySelector = selectorIndex(templates);
  const uses = templates.map(({ key, source }) => {
    const found = [];
    walkTemplate(
      source,
      ({ name, repeated }) => {
        if (bySelector.has(name)) found.push({ name, repeated });
      },
      { casesApart }
    );
    return { key, found };
  });
  const reachedApart = casesApart ? (apart ?? heldApartAcross(templates)).selectors : new Set();
  const repeated = new Set(templates.filter(({ selector }) => reachedApart.has(selector)).map(({ key }) => key));
  let grew = true;
  while (grew) {
    grew = false;
    for (const { key, found } of uses) {
      for (const use of found) {
        if (!use.repeated && !repeated.has(key)) continue;
        for (const target of bySelector.get(use.name)) {
          if (!repeated.has(target)) {
            repeated.add(target);
            grew = true;
          }
        }
      }
    }
  }
  return repeated;
}

/**
 * The sixth rule over every template at once, as the run reads it: which
 * components another template stamps once per item, an `@case` on the
 * `@for`'s own item held apart (repeatedTemplates with `casesApart`), and
 * each template's controls scanned with its component's verdict and the keys
 * two held-apart cases lifting one `@for` reach in it (heldApartAcross,
 * scanItemlessLabels). `templates` is a list of
 * `{ key, selector, source, offset }`. Returns `{ hits, keys, apart }`:
 * each hit as `{ site, tag, key, via }`, `site` the template's key and the
 * hit's line in its file (the label's, the opening tag's for a control
 * named by its text, or the `<mat-label>`'s for a field), `keys` the set of
 * repeated templates, and `apart` heldApartAcross's verdict, which
 * scanSiblingsAcross reads too.
 */
export function scanItemlessAcross(templates) {
  const apart = heldApartAcross(templates);
  const keys = repeatedTemplates(templates, { casesApart: true, apart });
  const hits = [];
  for (const template of templates) {
    for (const hit of scanItemlessLabels(template.source, keys.has(template.key), acrossOf(apart, template.key))) {
      hits.push({ site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag, key: hit.key, via: hit.via });
    }
  }
  return { hits, keys, apart };
}

/** heldApartAcross's verdict for one template, as scanItemlessLabels takes it. */
function acrossOf(apart, key) {
  return { keys: apart.keys.get(key) ?? new Set(), slots: apart.slots.get(key) ?? new Set() };
}

/**
 * The ninth rule over every template, each read with what the sixth rule
 * decided of it (`keys`, the repeated templates, and `apart`, as
 * scanItemlessAcross returns them), so a control the sixth rule reports is
 * not reported twice, and with what the fourth decided (`menuKeys`, the
 * templates repeatedTemplates reads as repeated with no case held apart,
 * read from `templates` when not given), so neither is a "More actions"
 * trigger that rule reports. Each template is read alone first, and then
 * with the components it stamps once (reachOnce). Returns `{ hits, read }`:
 * each hit of one template as `{ site, tag, key, via, beside }`, `via` where
 * its name comes from and `beside` the lines in its file of the controls it
 * shares a key with; each hit across templates as `{ site, tag, key, via,
 * beside, page }`, `beside` the sites in other files of the controls it
 * shares a key with on `page`, the template that stamps them; and `read` how
 * many controls rendered once and named by a bare `aria-label` or by their
 * own text of bare keys, or fields by a bare `<mat-label>`, were read
 * (readOnce).
 */
export function scanSiblingsAcross(templates, { keys, apart, menuKeys = repeatedTemplates(templates) }) {
  const hits = [];
  let read = 0;
  for (const template of templates) {
    const componentRepeated = keys.has(template.key);
    const across = acrossOf(apart, template.key);
    const menuRepeated = menuKeys.has(template.key);
    read += readOnce(template.source, componentRepeated, across, menuRepeated).length;
    for (const hit of scanSiblingLabels(template.source, componentRepeated, across, menuRepeated)) {
      hits.push({
        site: `${template.key}:${hit.line + template.offset}`,
        tag: hit.tag,
        key: hit.key,
        via: hit.via,
        beside: hit.beside.map((line) => line + template.offset),
      });
    }
  }
  hits.push(...reachOnce(templates, { keys, apart, menuKeys }));
  return { hits, read };
}

/**
 * How many controls the ninth rule's hits name (scanSiblingsAcross), `{
 * controls, byText, onPage }`: all, those named by their own text, and those
 * beside one of another component on their page. Each site is counted once,
 * though a control has a hit for its own template and one for each page it
 * stands on beside another's: the shared dialog header's close has one in
 * each dialog that stamps it.
 */
function siblingCounts(hits) {
  const sites = (kept) => new Set(kept.map((hit) => hit.site)).size;
  return {
    controls: sites(hits),
    byText: sites(hits.filter((hit) => hit.via === 'text')),
    onPage: sites(hits.filter((hit) => hit.page !== undefined)),
  };
}

/**
 * The arms of one component read on a page, each named within `scope`, the
 * component's place among the stamps that lead to it, and carrying it, so an
 * arm of one component never stands in a chain of another's and a condition
 * is read against those of its own component only (exclusiveArms).
 */
const armsIn = (scope, arms) =>
  arms.map((arm) => ({ ...arm, chainAt: `${scope} ${arm.chainAt}`, armAt: `${scope} ${arm.armAt}`, scope }));

/**
 * What a control does (actionOf) as a page reads it, its handler and a bound
 * result named within the scope that runs them, so `close()` in a child and
 * `close()` in its page are two handlers. A handler that is only `x.emit()`
 * runs what its stamp binds to `x` (outputsOf), in the stamp's scope, and so
 * on up `chain`, the stamps from the page down to the control's component,
 * each `{ scope, outputs }`: a dialog header's close, `closed.emit()`, runs
 * its dialog's `close()` when the dialog stamps it `(closed)="close()"`. An
 * emit its stamp does not bind stays the child's own. Null when the control
 * says nothing, or when a stamp's handler on the way reads a name its
 * template declares.
 */
function actionIn(action, scope, chain) {
  if (!action) return null;
  let click = action.click;
  let runs = scope;
  for (let level = chain.length - 1; click !== null && level >= 0; level--) {
    const output = EMIT.exec(click)?.[1];
    if (output === undefined || !chain[level].outputs.has(output)) break;
    click = chain[level].outputs.get(output);
    if (click === null) return null;
    runs = chain[level].scope;
  }
  return {
    click: click === null ? null : `${runs} ${click}`,
    close: action.closeBound ? `${scope} ${action.close}` : action.close,
  };
}

/**
 * The ninth rule across templates: each template read as a page, with the
 * components it stamps outside every repeat, and those they stamp, to any
 * depth (readHeldApart's `stamps`), a component that stamps itself or an
 * ancestor read once around the loop. Each component's controls are those
 * readOnce leaves it, read with its own verdicts as scanSiblingsAcross reads
 * them, so a component the sixth rule reads as repeated adds none. A child's
 * arms are named within its scope and led by the arms its stamp sits in
 * (armsIn), and what it does is read in the scope that runs it (actionIn).
 * Two controls of two different files on one page that share a key, can be
 * set beside each other (comparable), can show at once (exclusiveArms) and
 * are not one action (oneAction) are a pair; two of one file are that
 * template's own reading's, and are not read here. A pair is reported once,
 * on the nearest page that stamps both, as one hit at each of its two
 * controls, `{ site, tag, key, via, beside, page }`, `beside` the sites it
 * stands beside on `page`.
 */
function reachOnce(templates, { keys, apart, menuKeys }) {
  const bySelector = selectorIndex(templates);
  const byKey = new Map(templates.map((template) => [template.key, template]));
  const reads = new Map();
  const readOf = (key) => {
    if (!reads.has(key)) {
      const { source } = byKey.get(key);
      reads.set(key, {
        once: readOnce(source, keys.has(key), acrossOf(apart, key), menuKeys.has(key)),
        stamps: readHeldApart(source, bySelector).stamps.filter((stamp) => !stamp.repeated),
      });
    }
    return reads.get(key);
  };
  const gather = (key, scope, lead, chain) => {
    const { once, stamps } = readOf(key);
    const { offset } = byKey.get(key);
    const found = once.map((control) => ({
      ...control,
      file: key,
      site: `${key}:${control.line + offset}`,
      depth: chain.length,
      arms: [...lead, ...armsIn(scope, control.arms)],
      action: actionIn(control.action, scope, chain),
    }));
    for (const stamp of stamps) {
      for (const child of bySelector.get(stamp.name)) {
        if (child === key || chain.some((link) => link.key === child)) continue;
        const link = { key, scope, outputs: stamp.outputs };
        found.push(...gather(child, `${scope}>${stamp.at}`, [...lead, ...armsIn(scope, stamp.arms)], [...chain, link]));
      }
    }
    return found;
  };
  const pairs = new Map();
  for (const { key } of templates) {
    const found = gather(key, key, [], []);
    for (const [i, a] of found.entries()) {
      for (const b of found.slice(i + 1)) {
        if (a.file === b.file || !keysOf(a.key).some((label) => keysOf(b.key).includes(label))) continue;
        if (!comparable(a, b) || exclusiveArms(a.arms, b.arms) || oneAction(a, b)) continue;
        const [first, second] = [a, b].sort((x, y) => x.site.localeCompare(y.site, 'en', { numeric: true }));
        const id = `${first.site} ${second.site}`;
        const depth = Math.max(a.depth, b.depth);
        if (!pairs.has(id) || pairs.get(id).depth > depth) pairs.set(id, { first, second, page: key, depth });
      }
    }
  }
  const hits = new Map();
  for (const { first, second, page } of pairs.values()) {
    for (const [control, other] of [
      [first, second],
      [second, first],
    ]) {
      const id = `${control.site} ${page}`;
      if (!hits.has(id)) {
        hits.set(id, { site: control.site, tag: control.tag, key: control.key, via: control.via, beside: [], page });
      }
      hits.get(id).beside.push(other.site);
    }
  }
  const bySite = (x, y) => x.localeCompare(y, 'en', { numeric: true });
  return [...hits.values()]
    .map((hit) => ({ ...hit, beside: hit.beside.sort(bySite) }))
    .sort((x, y) => bySite(x.site, y.site) || bySite(x.page, y.page));
}

/**
 * The inline `template:` literal in a component's `.ts` source, with the
 * number of lines before it, so a line found in the template plus `offset` is
 * the line in the file; null when the source has none.
 */
export function inlineTemplateOf(source) {
  const inline = /\btemplate:\s*`([\s\S]*?)`/.exec(source)?.[1];
  if (inline === undefined) return null;
  return { source: inline, offset: lineOf(source, source.indexOf(inline)) - 1 };
}

/**
 * The templates under `files`, each with its owning component's element
 * selector: an `.html` file through the `templateUrl` that names it, an
 * inline `template:` literal through its own file. A `.ts` file with no
 * inline template contributes nothing.
 */
function templatesOf(files) {
  const selectorOfHtml = new Map();
  const templates = [];
  for (const file of files) {
    if (!file.endsWith('.ts')) continue;
    const source = readFileSync(file, 'utf8');
    if (!source.includes('@Component')) continue;
    const selector = /\bselector:\s*['"]([a-z][\w-]*)['"]/.exec(source)?.[1] ?? null;
    const url = /\btemplateUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
    if (url) {
      selectorOfHtml.set(posix(join(dirname(file), url)), selector);
      continue;
    }
    const inline = inlineTemplateOf(source);
    if (inline === null) continue;
    templates.push({ key: posix(file), selector, source: inline.source, offset: inline.offset });
  }
  for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const key = posix(file);
    const source = readFileSync(file, 'utf8');
    templates.push({ key, selector: selectorOfHtml.get(key) ?? null, source, offset: 0 });
  }
  return templates;
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (entry.endsWith('.html') || (entry.endsWith('.ts') && !entry.endsWith('.spec.ts'))) {
      found.push(path);
    }
  }
  return found;
}

function posix(path) {
  return path.split(sep).join('/');
}

function run() {
  const files = walk(SOURCE_DIR);
  const findings = [];
  let icons = 0;
  let named = 0;
  let progressTags = 0;
  let progressNamed = 0;
  let optionFiles = 0;

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const hasIcon = source.includes('<mat-icon');
    const hasProgress = /<mat-(spinner|progress-bar|progress-spinner)\b/.test(source);
    if (!hasIcon && !hasProgress) continue;
    const masked = maskComments(source);

    if (hasIcon) {
      ICON_TAG.lastIndex = 0;
      let match;
      while ((match = ICON_TAG.exec(masked)) !== null) {
        icons++;
        if (NAMED.test(match[1])) named++;
      }
      for (const hit of scan(source)) {
        findings.push({ rule: 'icon', site: `${posix(file)}:${hit.line}`, tag: 'mat-icon', attrs: hit.attrs });
      }
      if (/<mat-option\b/.test(masked)) {
        optionFiles++;
        for (const hit of scanOptionIcons(source)) {
          findings.push({ rule: 'option', site: `${posix(file)}:${hit.line}`, tag: 'mat-icon', wrapper: hit.wrapper });
        }
      }
    }

    if (hasProgress) {
      PROGRESS_TAG.lastIndex = 0;
      let match;
      while ((match = PROGRESS_TAG.exec(masked)) !== null) {
        progressTags++;
        if (PROGRESS_NAMED.test(match[2]) || PROGRESS_HIDDEN.test(match[2])) progressNamed++;
      }
      for (const hit of scanProgress(source)) {
        findings.push({ rule: 'progress', site: `${posix(file)}:${hit.line}`, tag: hit.tag, attrs: hit.attrs });
      }
    }
  }

  const sources = templatesOf(files);
  const repeatedKeys = repeatedTemplates(sources);
  let triggers = 0;
  let repeatedTriggers = 0;
  for (const template of sources) {
    if (!MENU_TRIGGER.test(template.source)) continue;
    const componentRepeated = repeatedKeys.has(template.key);
    walkTemplate(template.source, ({ attrs, repeated }) => {
      if (!MENU_TRIGGER.test(attrs)) return;
      triggers++;
      if (repeated || componentRepeated) repeatedTriggers++;
    });
    for (const hit of scanMenuTriggers(template.source, componentRepeated)) {
      findings.push({ rule: 'menu', site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag, attrs: hit.attrs });
    }
  }

  let tooltipFlags = 0;
  let reachableFlags = 0;
  for (const template of sources) {
    if (!template.source.includes('<mat-icon')) continue;
    walkTemplate(template.source, ({ name, attrs, inTemplate }) => {
      if (!isTooltipFlag(name, attrs)) return;
      tooltipFlags++;
      if (inTemplate || LITERAL_TABINDEX.test(attrs)) reachableFlags++;
    });
    for (const hit of scanTooltipIcons(template.source)) {
      findings.push({ rule: 'tooltip', site: `${template.key}:${hit.line + template.offset}`, tag: 'mat-icon', attrs: hit.attrs });
    }
  }

  const { hits: itemless, keys: itemlessKeys, apart } = scanItemlessAcross(sources);
  const { fresh, drift } = againstFrozen(itemless, ITEMLESS_FROZEN);
  for (const hit of fresh) findings.push({ rule: 'itemless', site: hit.site, tag: hit.tag, key: hit.key, via: hit.via });
  for (const row of drift) findings.push({ rule: 'itemless-drift', site: row.file, ...row });

  const siblings = scanSiblingsAcross(sources, { keys: itemlessKeys, apart, menuKeys: repeatedKeys });
  for (const hit of siblings.hits) {
    findings.push({ rule: 'sibling', site: hit.site, tag: hit.tag, key: hit.key, via: hit.via, beside: hit.beside, page: hit.page });
  }

  let idReferences = 0;
  for (const template of sources) {
    idReferences += readIds(template.source).references.length;
    for (const hit of scanDanglingIds(template.source)) {
      findings.push({ rule: 'idref', site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag, attr: hit.attr, id: hit.id });
    }
  }

  const controlKinds = { toggle: 0, chip: 0, plain: 0, slider: 0 };
  let byContent = 0;
  let holdingBlocks = 0;
  const unnamed = [];
  for (const template of sources) {
    const controls = readControls(template.source);
    for (const control of controls) {
      controlKinds[control.kind]++;
      if (control.kind === 'slider' || control.named) continue;
      byContent++;
      if (control.blocks) holdingBlocks++;
    }
    for (const hit of unnamedAmong(controls)) {
      unnamed.push({ ...hit, site: `${template.key}:${hit.line + template.offset}`, key: hit.tag });
    }
  }
  const unnamedVerdict = againstFrozen(unnamed, UNNAMED_FROZEN);
  for (const hit of unnamedVerdict.fresh) {
    findings.push({
      rule: 'unnamed',
      site: hit.site,
      tag: hit.tag,
      sometimes: hit.sometimes,
      hiddenBound: hit.hiddenBound,
      labelAbsent: hit.labelAbsent,
    });
  }
  for (const row of unnamedVerdict.drift) findings.push({ rule: 'unnamed-drift', site: row.file, ...row });

  let groups = 0;
  let unnamedGroups = 0;
  for (const template of sources) {
    groups += readGroups(template.source).length;
    for (const hit of scanUnnamedGroups(template.source)) {
      unnamedGroups++;
      findings.push({ rule: 'group', site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag });
    }
  }
  let boundRoles = 0;
  for (const template of sources) {
    for (const hit of scanBoundRoles(template.source)) {
      boundRoles++;
      findings.push({ rule: 'role', site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag, attr: hit.attr });
    }
  }
  let hostSources = 0;
  for (const file of files.filter((path) => path.endsWith('.ts'))) {
    const source = readFileSync(file, 'utf8');
    if (!DECORATED.test(source)) continue;
    hostSources++;
    for (const hit of scanHostRoles(source)) {
      const site = `${posix(file)}:${hit.line}`;
      if (hit.bound) {
        boundRoles++;
        findings.push({ rule: 'role', site, tag: 'host', attr: hit.attr });
      } else {
        unnamedGroups++;
        findings.push({ rule: 'group', site, tag: 'host' });
      }
    }
  }

  const catalogs = Object.fromEntries(
    ['en', 'ja', 'tc'].map((locale) => [locale, JSON.parse(readFileSync(join(CATALOG_DIR, `${locale}.json`), 'utf8'))])
  );
  const labelInName = labelInNameAcross(sources, catalogs, LABEL_IN_NAME_FROZEN);
  for (const { line, ...hit } of labelInName.fresh) findings.push({ rule: 'label-in-name', ...hit });
  for (const row of labelInName.drift) findings.push({ rule: 'label-in-name-drift', site: row.file, ...row });

  let fileInputs = 0;
  let referencedInputs = 0;
  let fileInputHits = 0;
  for (const template of sources) {
    for (const input of readFileInputs(template.source)) {
      fileInputs++;
      if (input.refs.length > 0) referencedInputs++;
    }
    for (const hit of scanFileInputsInsideClick(template.source)) {
      fileInputHits++;
      findings.push({
        rule: 'file-input',
        site: `${template.key}:${hit.line + template.offset}`,
        ref: hit.ref,
        area: hit.tag,
        at: hit.at + template.offset,
        handler: hit.handler,
      });
    }
  }

  let controlSpinners = 0;
  let focusableSpinners = 0;
  for (const template of sources) {
    controlSpinners += readControlSpinners(template.source).length;
    for (const hit of scanFocusableSpinners(template.source)) {
      focusableSpinners++;
      findings.push({
        rule: 'spinner',
        site: `${template.key}:${hit.line + template.offset}`,
        tag: hit.tag,
        control: hit.control,
        at: hit.at + template.offset,
      });
    }
  }

  let controlShared = 0;
  let selfNamed = 0;
  let doubleNaming = 0;
  for (const template of sources) {
    const shared = readControlSharedSpinners(template.source);
    controlShared += shared.length;
    selfNamed += shared.filter(({ labelled }) => labelled).length;
    for (const hit of scanDoubleNamingSpinners(template.source)) {
      doubleNaming++;
      findings.push({
        rule: 'shared-spinner',
        site: `${template.key}:${hit.line + template.offset}`,
        control: hit.control,
        at: hit.at + template.offset,
      });
    }
  }

  let controlFlags = 0;
  let unopenedFlags = 0;
  let secondTooltips = 0;
  for (const template of sources) {
    controlFlags += readControlFlags(template.source).length;
    for (const hit of scanUnopenedFlags(template.source)) {
      unopenedFlags++;
      findings.push({
        rule: 'flag',
        site: `${template.key}:${hit.line + template.offset}`,
        control: hit.control,
        at: hit.at + template.offset,
      });
    }
    for (const hit of scanSecondTooltips(template.source)) {
      secondTooltips++;
      findings.push({
        rule: 'second-tooltip',
        site: `${template.key}:${hit.line + template.offset}`,
        control: hit.control,
        at: hit.at + template.offset,
        second: hit.second + template.offset,
      });
    }
  }

  let routerLinks = 0;
  let linksOffAnchors = 0;
  for (const template of sources) {
    routerLinks += readRouterLinks(template.source).length;
    for (const hit of scanLinksOffAnchors(template.source)) {
      linksOffAnchors++;
      findings.push({ rule: 'router-link', site: `${template.key}:${hit.line + template.offset}`, tag: hit.tag, attr: hit.attr });
    }
  }

  const templates = files.filter((file) => file.endsWith('.html')).length;
  console.log(
    `Checked ${icons} mat-icon tag(s) across ${templates} template(s) and ` +
      `${files.length - templates} inline-template source file(s): ${named} carry an accessible name.`
  );
  console.log(
    `Checked ${progressTags} progress indicator tag(s) (mat-spinner, mat-progress-bar, ` +
      `mat-progress-spinner): ${progressNamed} carry a name or are hidden inside a control ` +
      `that already announces it.`
  );
  console.log(`Checked the option icons in ${optionFiles} file(s) that hold both a mat-option and a mat-icon.`);
  console.log(
    `Checked ${triggers} menu trigger(s) across ${sources.length} template(s): ` +
      `${repeatedTriggers} are stamped once per item, ${repeatedKeys.size} template(s) belonging to a repeated component.`
  );
  console.log(
    `Checked ${tooltipFlags} named icon(s) with a tooltip: ${reachableFlags} take focus ` +
      `or are stamped through an ng-template.`
  );
  const itemlessByText = itemless.filter((hit) => hit.via === 'text').length;
  const itemlessByField = itemless.filter((hit) => hit.via === 'field').length;
  console.log(
    `Checked the controls stamped once per item across ${sources.length} template(s): ` +
      `${itemless.length} take their name from a key with no parameters ` +
      `(${itemless.length - itemlessByText - itemlessByField} by their aria-label, ${itemlessByText} by their own text, ` +
      `${itemlessByField} as a field by its mat-label), ` +
      `${ITEMLESS_FROZEN.reduce((sum, row) => sum + row.count, 0)} frozen by name; ` +
      `${itemlessKeys.size} template(s) belong to a component another template stamps once per item.`
  );
  const siblingCount = siblingCounts(siblings.hits);
  console.log(
    `Checked ${siblings.read} control(s) rendered once and named by an aria-label or by their own text, or as ` +
      `a field by its mat-label, with a key with no parameters across ${sources.length} template(s), each ` +
      `template read alone and with the components it stamps once: ${siblingCount.controls} share a key with ` +
      `a control that can show beside them (${siblingCount.byText} named by their own text, ${siblingCount.onPage} beside ` +
      `one of another component on their page).`
  );
  console.log(
    `Checked ${idReferences} id(s) named by a literal aria-labelledby, aria-describedby, ` +
      `aria-controls, aria-owns or for across ${sources.length} template(s).`
  );
  console.log(
    `Checked ${controlKinds.toggle} checkbox, slide toggle, radio button and button toggle tag(s), ` +
      `${controlKinds.chip} chip option(s) and chip row(s), ` +
      `${controlKinds.plain} button(s), link(s) and element(s) with a control's role, and ` +
      `${controlKinds.slider} slider(s) across ${sources.length} template(s): ${byContent} take their name ` +
      `from what they hold, ${holdingBlocks} of them hold a control-flow block; ${unnamed.length} name ` +
      `nothing in some state of their blocks or in all, ` +
      `${UNNAMED_FROZEN.reduce((sum, row) => sum + row.count, 0)} frozen by name.`
  );
  console.log(
    `Checked ${groups} single-choice group(s), toggle groups that may be single, radio groups and ` +
      `elements with role="radiogroup", across ${sources.length} template(s), and the host metadata of ` +
      `${hostSources} component and directive source(s): ${unnamedGroups} carry no name, and ${boundRoles} ` +
      `role(s) are bound where the gate cannot read them.`
  );
  console.log(
    `Checked ${labelInName.names} name(s) of catalog keys set beside the catalog keys their control shows, ` +
      `${labelInName.pointers} of them given by a literal aria-labelledby and read where it points, across ` +
      `${sources.length} template(s), ${labelInName.pairs} pair(s) of a name's key and a shown key that can show together, ` +
      `each in ${Object.keys(catalogs).join(', ')}: ${new Set(labelInName.unheld.map(({ site }) => site)).size} name(s) do not hold the words their control shows ` +
      `in some language, ${LABEL_IN_NAME_FROZEN.reduce((sum, row) => sum + row.count, 0)} hit(s) frozen by name, ` +
      `one for each language, shown key and plural category a frozen name fails in.`
  );
  console.log(
    `Checked ${fileInputs} input(s) with a literal type="file" across ${sources.length} template(s), ` +
      `${referencedInputs} of them declaring a reference: ${fileInputHits} time(s) an element around one ` +
      `reads its reference in a (click) or an on-click.`
  );
  console.log(
    `Checked ${controlSpinners} spinner(s) and progress bar(s) inside a button, a link or a role="button" across ${sources.length} template(s): ` +
      `${focusableSpinners} of them take focus.`
  );
  console.log(
    `Checked ${controlShared} shared spinner(s) inside a button, a link or a role="button" across ${sources.length} template(s), ` +
      `${selfNamed} of them in a control that names itself: ${doubleNaming} of the rest lack [inControl]="true" or a message.`
  );
  console.log(
    `Checked ${controlFlags} hidden tooltip icon(s) inside a control across ${sources.length} template(s): ` +
      `${unopenedFlags} of them stand in a control that does not open them.`
  );
  console.log(
    `Checked the same ${controlFlags} hidden tooltip icon(s) for a second tooltip in their control: ` +
      `${secondTooltips} of them stand beside one.`
  );
  console.log(
    `Checked ${routerLinks} router link(s) across ${sources.length} template(s): ` +
      `${linksOffAnchors} of them stand on an element that is no link and no button.`
  );

  if (findings.length > 0) {
    findings.sort((a, b) => a.site.localeCompare(b.site));
    const iconFindings = findings.filter((f) => f.rule === 'icon');
    const progressFindings = findings.filter((f) => f.rule === 'progress');
    const optionFindings = findings.filter((f) => f.rule === 'option');
    const menuFindings = findings.filter((f) => f.rule === 'menu');
    const tooltipFindings = findings.filter((f) => f.rule === 'tooltip');
    const itemlessFindings = findings.filter((f) => f.rule === 'itemless');
    const driftFindings = findings.filter((f) => f.rule === 'itemless-drift');
    const siblingFindings = findings.filter((f) => f.rule === 'sibling');
    const idrefFindings = findings.filter((f) => f.rule === 'idref');
    const unnamedFindings = findings.filter((f) => f.rule === 'unnamed');
    const unnamedDriftFindings = findings.filter((f) => f.rule === 'unnamed-drift');
    const groupFindings = findings.filter((f) => f.rule === 'group');
    const roleFindings = findings.filter((f) => f.rule === 'role');
    const labelInNameFindings = findings.filter((f) => f.rule === 'label-in-name');
    const labelInNameDriftFindings = findings.filter((f) => f.rule === 'label-in-name-drift');
    const fileInputFindings = findings.filter((f) => f.rule === 'file-input');
    const spinnerFindings = findings.filter((f) => f.rule === 'spinner');
    const flagFindings = findings.filter((f) => f.rule === 'flag');
    const secondTooltipFindings = findings.filter((f) => f.rule === 'second-tooltip');
    const sharedSpinnerFindings = findings.filter((f) => f.rule === 'shared-spinner');
    const routerLinkFindings = findings.filter((f) => f.rule === 'router-link');

    if (iconFindings.length > 0) {
      console.error(`\n${iconFindings.length} icon(s) carry a name nothing can read:\n`);
      for (const finding of iconFindings) {
        console.error(`  ${finding.site}  <${finding.tag} ${finding.attrs}>`);
        console.error(`    → add a literal aria-hidden="false"\n`);
      }
      console.error(
        `MatIcon sets aria-hidden="true" on itself at construction unless the\n` +
          `template carries a literal aria-hidden attribute — a bound\n` +
          `[attr.aria-hidden] does not count, because HostAttributeToken reads the\n` +
          `static attribute. So role="img" and a bound aria-label are not enough on\n` +
          `their own, and the icon is announced to nobody. Write aria-hidden="false"\n` +
          `beside the label, as mat-icon.split-indicator does in\n` +
          `transaction-list.component.html. An icon that is meant to stay silent\n` +
          `inside an already-labelled control takes a literal aria-hidden="true"\n` +
          `instead, which this check accepts.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (progressFindings.length > 0) {
      console.error(`\n${progressFindings.length} progress indicator(s) carry no accessible name:\n`);
      for (const finding of progressFindings) {
        console.error(`  ${finding.site}  <${finding.tag} ${finding.attrs}>`);
        console.error(`    → add [attr.aria-label] with a translated key, or a literal\n` +
          `      aria-hidden="true" if a control around it already announces the state\n`);
      }
      console.error(
        `mat-spinner, mat-progress-bar and mat-progress-spinner all render\n` +
          `role="progressbar" with no accessible name of their own — there is no\n` +
          `content for one to come from, unlike a button or a heading. Name it with a\n` +
          `translated [attr.aria-label], or hide the redundant progressbar node with a\n` +
          `literal aria-hidden="true" when it sits inside a button or role="status"\n` +
          `that already carries visible text for the same state.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (optionFindings.length > 0) {
      console.error(`\n${optionFindings.length} option icon(s) sit inside the option's name:\n`);
      for (const finding of optionFindings) {
        console.error(`  ${finding.site}  <mat-icon> inside <${finding.wrapper}>`);
        console.error(`    → make the mat-icon a direct child of the mat-option\n`);
      }
      console.error(
        `MatOption projects only a mat-icon that is its own direct child beside its\n` +
          `label; anything else, an icon in a wrapper included, goes into the label,\n` +
          `whose text is the option's viewValue. The icon's ligature then leads the\n` +
          `name in a closed select, in typeahead and in what the trigger announces.\n` +
          `Drop the wrapper, as recurring-form-dialog.component.html does, and size\n` +
          `the icon with a \`mat-option > mat-icon\` rule if it needs a size.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (menuFindings.length > 0) {
      console.error(`\n${menuFindings.length} repeated menu button(s) share a name that names no item:\n`);
      for (const finding of menuFindings) {
        console.error(`  ${finding.site}  <${finding.tag} ${finding.attrs}>`);
        console.error(`    → name the item: 'common.moreActionsFor' | translate: { description: <its visible name> }\n`);
      }
      console.error(
        `Every copy of a menu button stamped once per item announces the same\n` +
          `"More actions", so a screen reader moving through the list hears a run of\n` +
          `identical buttons and nothing that says which row the menu acts on. Name\n` +
          `the item, as the phone row in transaction-list.component.html does. A\n` +
          `button repeated by its parent counts: the budget card is one per budget.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (tooltipFindings.length > 0) {
      console.error(`\n${tooltipFindings.length} tooltip icon(s) the keyboard cannot reach:\n`);
      for (const finding of tooltipFindings) {
        console.error(`  ${finding.site}  <${finding.tag} ${finding.attrs}>`);
        console.error(`    → add a literal tabindex="0"\n`);
      }
      console.error(
        `MatTooltip opens for a pointer and for keyboard focus, and a mat-icon takes\n` +
          `focus from nothing. Without a literal tabindex the icon's sentence reaches\n` +
          `a mouse and a screen reader's browse mode and no one who tabs to the\n` +
          `field. Write tabindex="0" beside the label, as the transaction form's\n` +
          `amount flag does. An icon stamped through an <ng-template> into a control\n` +
          `that is itself the tab stop is exempt.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (itemlessFindings.length > 0) {
      console.error(`\n${itemlessFindings.length} repeated control(s) take a name that names no item:\n`);
      for (const finding of itemlessFindings) {
        if (finding.via === 'text') {
          console.error(`  ${finding.site}  <${finding.tag}> text {{ '${finding.key}' | translate }}`);
          console.error(`    → ${itemlessTextHint()}\n`);
        } else if (finding.via === 'field') {
          console.error(`  ${finding.site}  <${finding.tag}> <mat-label>{{ '${finding.key}' | translate }}</mat-label>`);
          console.error(`    → ${itemlessFieldHint()}\n`);
        } else {
          console.error(`  ${finding.site}  <${finding.tag}> '${finding.key}' | translate`);
          console.error(`    → ${itemlessHint()}\n`);
        }
      }
      console.error(
        `A control stamped once per item takes its whole name from its aria-label,\n` +
          `or from its own text when it has none, or as a form field from its\n` +
          `mat-label, and a key with no parameters gives\n` +
          `every copy the same one: a screen reader moving down the list hears the\n` +
          `same button again and nothing that says which item it acts on. Name the\n` +
          `item through the key's parameters, as the upload area's photo arrows do,\n` +
          `with whatever tells two items apart (two photos from an iPhone are both\n` +
          `image.jpg, so those name the photo's place among the photos too). A control\n` +
          `named by its text keeps the words it shows inside the name that adds the\n` +
          `item, so a speech user can say what they see: the goal card's View\n` +
          `Transactions reads "View Transactions for" and the goal. A field keeps its\n` +
          `mat-label and takes an aria-label that holds the label's words and the\n` +
          `item, as each row of the goal form's checklist does. A control repeated\n` +
          `by its parent counts: the goal card is one per goal. A site that cannot be\n` +
          `fixed in the same change is frozen in ITEMLESS_FROZEN with its reason\n` +
          `(ADR 0145).\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (driftFindings.length > 0) {
      console.error(`\n${driftFindings.length} frozen per-item label row(s) no longer match their count:\n`);
      for (const finding of driftFindings) {
        console.error(`  ${finding.file}  '${finding.key}'  frozen ${finding.count}, found ${finding.sites.length}`);
        for (const site of finding.sites) console.error(`    at ${site}`);
        console.error(
          finding.sites.length > finding.count
            ? `    → name the item in the new control's key instead of freezing it\n`
            : `    → lower the row's count to what is left, or drop the row if nothing is\n`
        );
      }
      console.error(
        `ITEMLESS_FROZEN counts the frozen controls per file and key. A tally above\n` +
          `the count is a new control named by a frozen key; a tally below it is a\n` +
          `fixed debt still on the books, and the list is edited in the same commit\n` +
          `as the template. An edit that only moves a frozen control changes nothing.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (siblingFindings.length > 0) {
      console.error(`\n${siblingCounts(siblingFindings).controls} control(s) share a name with a control that can show beside them:\n`);
      for (const finding of siblingFindings) {
        const beside =
          finding.page === undefined
            ? finding.beside.map((line) => `:${line}`).join(', ')
            : `${finding.beside.join(', ')}, read together on ${finding.page}`;
        if (finding.via === 'text') {
          console.error(`  ${finding.site}  <${finding.tag}> text {{ '${finding.key}' | translate }}, beside ${beside}`);
          console.error(`    → ${siblingTextHint()}\n`);
        } else {
          console.error(`  ${finding.site}  <${finding.tag}> '${finding.key}' | translate, beside ${beside}`);
          console.error(`    → ${siblingHint()}\n`);
        }
      }
      console.error(
        `Two controls of one template named by one key with no parameters read one\n` +
          `name, by their aria-label or by their own text, and so do two of two\n` +
          `components one page stamps once, as the dashboard's budget alert and its\n` +
          `weekly recap were. When both can render\n` +
          `at once a screen reader moving between them hears the same button twice\n` +
          `and nothing that says which offer it closes or which key it removes. Name\n` +
          `each by what it acts on: the transaction form's two dismissals have a key\n` +
          `each, and the AI page's three removes name their provider. A control named\n` +
          `by its own text keeps those words inside the name that says what it acts\n` +
          `on, so a speech user can say what they see: the AI page's Test Key reads\n` +
          `"Test Key for" its provider. Two controls in different arms of one\n` +
          `@if…@else, in different cases of one @switch that is not on its @for's\n` +
          `own item, or in two steps of one stepper or two tabs of one tab group,\n` +
          `never show together and may share a name; each item of an @for\n` +
          `renders its own case of a switch on it, so two cards show two cases at once.\n` +
          `Two that do one thing, ending in one handler or closing the dialog with one\n` +
          `result, as a dialog's header ✕ and its footer Close do, may share it too.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (idrefFindings.length > 0) {
      console.error(`\n${idrefFindings.length} id reference(s) name an id their template never declares:\n`);
      for (const finding of idrefFindings) {
        console.error(`  ${finding.site}  <${finding.tag}> ${finding.attr} names '${finding.id}'`);
        console.error(`    → give the element it means a literal id="${finding.id}", in this template\n`);
      }
      console.error(
        `aria-labelledby, aria-describedby, aria-controls, aria-owns and a label's\n` +
          `for name another element by its id. An id no element carries resolves to\n` +
          `nothing and says so nowhere: the control loses the name or the hint the\n` +
          `attribute was written to give it, and axe lists the reference for review,\n` +
          `not as a violation. Put a literal id on the element meant, beside its\n` +
          `class, as the import wizard's question above its receipt-or-statement\n` +
          `chips carries id="image-kind-label".\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (unnamedFindings.length > 0) {
      console.error(`\n${unnamedFindings.length} control(s) name nothing in some state of their blocks, or in all:\n`);
      for (const finding of unnamedFindings) {
        const toggle = TOGGLE_TAGS.has(finding.tag) || CHIP_TAGS.has(finding.tag);
        if (finding.tag === 'mat-slider') {
          console.error(`  ${finding.site}  <mat-slider> with a thumb named by nothing`);
          console.error(`    → put the aria-label or aria-labelledby on each <input matSliderThumb>\n`);
        } else if (finding.labelAbsent) {
          console.error(`  ${finding.site}  <${finding.tag}> whose label is null in a state where it holds no words`);
          console.error(
            `    → give it words in that state, as the camera's process button holds its own in the @else ` +
              `of an @if on the label's condition, or name it in every state\n`
          );
        } else if (finding.hiddenBound) {
          console.error(`  ${finding.site}  <${finding.tag}> whose words a bound aria-hidden hides in some states`);
          console.error(
            `    → keep words outside it, hide two in turn, on x and on !x, with words in each, or ` +
              (toggle ? `bind the [aria-label] input\n` : `name it with an aria-label\n`)
          );
        } else if (finding.sometimes) {
          console.error(`  ${finding.site}  <${finding.tag}> whose words sit only in a block that can render none`);
          console.error(
            `    → put words in every branch and close the block with an @else, an @empty, or an @default ` +
              `(an exhaustive @default never; closes an @switch), keep words outside it, or ` +
              (toggle ? `bind the [aria-label] input\n` : `name it with an aria-label, as the filter toggle does\n`)
          );
        } else if (toggle) {
          console.error(`  ${finding.site}  <${finding.tag}> with no text and no aria-label or aria-labelledby`);
          console.error(`    → project its label as text, or bind the [aria-label] input, as the review card's row checkbox does\n`);
        } else {
          console.error(`  ${finding.site}  <${finding.tag}> with no words and no aria-label or aria-labelledby`);
          console.error(`    → name it with an aria-label that says what it does, or give it words\n`);
        }
      }
      console.error(
        `A button, a link and an element with a control's role take their name from\n` +
          `what they hold when no aria-label or aria-labelledby names them, and what\n` +
          `they hold counts only where it renders in every state: words inside an @if\n` +
          `with no @else are gone while the condition is false, and so is the name.\n` +
          `The transaction filter toggle had that shape, its only words a badge's\n` +
          `count inside an @if, and no name with no filter set. A label bound to\n` +
          `null in one state is absent there, and what the control holds names it\n` +
          `then or nothing does. mat-checkbox, mat-slide-toggle, mat-radio-button\n` +
          `and mat-button-toggle render the control a screen reader lands on inside\n` +
          `themselves, and name it from the text projected into their own label,\n` +
          `held to the same reading, or from their aria-label and aria-labelledby\n` +
          `inputs; mat-chip-option and mat-chip-row take the aria-label input alone.\n` +
          `With neither, it is announced as a checkbox, a switch or an option and\n` +
          `nothing more. [attr.aria-label] does not reach it: it is\n` +
          `written on the host, and the control inside stays unnamed. mat-slider has\n` +
          `no such input and forwards nothing to its thumbs, so a slider's name goes\n` +
          `on each thumb. A site that cannot be fixed in the same change is frozen\n` +
          `in UNNAMED_FROZEN with its reason (ADR 0145).\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (unnamedDriftFindings.length > 0) {
      console.error(`\n${unnamedDriftFindings.length} frozen unnamed-control row(s) no longer match their count:\n`);
      for (const finding of unnamedDriftFindings) {
        console.error(`  ${finding.file}  <${finding.key}>  frozen ${finding.count}, found ${finding.sites.length}`);
        for (const site of finding.sites) console.error(`    at ${site}`);
        console.error(
          finding.sites.length > finding.count
            ? `    → name the new control instead of freezing it\n`
            : `    → lower the row's count to what is left, or drop the row if nothing is\n`
        );
      }
      console.error(
        `UNNAMED_FROZEN counts the frozen controls per file and tag. A tally above\n` +
          `the count is a new unnamed control beside a frozen one; a tally below it\n` +
          `is a fixed debt still on the books, and the list is edited in the same\n` +
          `commit as the template. An edit that only moves a frozen control changes\n` +
          `nothing.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (groupFindings.length > 0) {
      console.error(`\n${groupFindings.length} single-choice group(s) carry no name:\n`);
      for (const finding of groupFindings) {
        const where = finding.tag === 'host' ? `host role: 'radiogroup'` : `<${finding.tag}>`;
        console.error(`  ${finding.site}  ${where} with no aria-label or aria-labelledby`);
        console.error(`    → ${groupHint()}\n`);
      }
      console.error(
        `A toggle group that is not multiple and a radio group render\n` +
          `role="radiogroup" on their own host, and a screen reader entering one\n` +
          `says the group's name before its first choice. With none, it hears the\n` +
          `first choice and its place among the others, and nothing that says what\n` +
          `is being chosen. axe reads no radiogroup's name, so no spec fails for it.\n` +
          `Name the group on its host, in any spelling: the role is there. A role\n` +
          `set in a component's host metadata is named in that metadata too.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (roleFindings.length > 0) {
      console.error(`\n${roleFindings.length} role(s) are bound where the gate cannot read them:\n`);
      for (const finding of roleFindings) {
        console.error(`  ${finding.site}  ${finding.tag === 'host' ? 'host' : `<${finding.tag}>`} ${finding.attr}`);
        console.error(`    → write the role literally so the gate can read it\n`);
      }
      console.error(
        `A role decides what this gate asks of an element: role="radiogroup" needs a\n` +
          `name, and a control's role a name in every state of its blocks. A role\n` +
          `bound in a template ([attr.role], [role], role="{{ … }}") or on a host\n` +
          `('[attr.role]', @HostBinding('attr.role')) is an expression the gate\n` +
          `cannot evaluate, so a group or a control behind it would pass unread.\n` +
          `Write the role literally; where it must change, render each element\n` +
          `with its own literal role, in an @if and its @else.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (labelInNameFindings.length > 0) {
      const names = new Set(labelInNameFindings.map(({ site }) => site)).size;
      console.error(`\n${names} name(s) do not hold the words their control shows, in some language:\n`);
      for (const line of labelInNameLines(labelInNameFindings, Object.keys(catalogs))) console.error(line);
      console.error(
        `A voice user reaches a control by saying the words it shows, and a name\n` +
          `that does not hold them whole, as words, does not answer: "Retry" reaches\n` +
          `a button named "Retry loading totals" and nothing reaches one named "Load\n` +
          `the totals again" (WCAG 2.5.3, Label in Name). Each language is read on\n` +
          `its own, so a sentence that splits the shown words round its item fails in\n` +
          `that language only: tc's household Remove reads 移除 {{name}}, which keeps\n` +
          `移除 whole. Placeholders stand in both sentences as written, and a trailing\n` +
          `ellipsis is folded. An aria-labelledby names its control with the words\n` +
          `of the elements it points at, joined by a space, so it points at the words\n` +
          `the control shows, as the accessibility settings' switches point at the\n` +
          `span in their own label; a hint describes, through aria-describedby. A\n` +
          `site that cannot be fixed in the same change is frozen in\n` +
          `LABEL_IN_NAME_FROZEN with its reason (ADR 0145).\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (labelInNameDriftFindings.length > 0) {
      console.error(`\n${labelInNameDriftFindings.length} frozen label-in-name row(s) no longer match their count:\n`);
      for (const finding of labelInNameDriftFindings) {
        console.error(`  ${finding.file}  '${finding.key}'  frozen ${finding.count}, found ${finding.sites.length}`);
        for (const site of finding.sites) console.error(`    at ${site}`);
        console.error(
          finding.sites.length > finding.count
            ? `    → reword what fails beyond the count so that it holds its words, instead of freezing it\n`
            : `    → lower the row's count to what is left, or drop the row if nothing is\n`
        );
      }
      console.error(
        `LABEL_IN_NAME_FROZEN counts the frozen hits per file and label key, one for\n` +
          `each language, shown key and plural category a name fails in. A tally\n` +
          `above the count is a new failure beside a frozen one; a tally below it is a\n` +
          `fixed debt still on the books, and the list is edited in the same commit\n` +
          `as the catalog. An edit that only moves a frozen control changes nothing.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (fileInputFindings.length > 0) {
      const inputs = new Set(fileInputFindings.map(({ site }) => site)).size;
      console.error(`\n${inputs} file input(s) sit inside an element whose (click) reads their reference, so the input's own click, the picker, reaches that handler as well:\n`);
      for (const finding of fileInputFindings) {
        console.error(`  ${finding.site}  <input type="file" #${finding.ref}> inside <${finding.area}> at :${finding.at}, (click)="${finding.handler}"`);
        console.error(`    → set the input beside the <${finding.area}>, outside it, as the Data page's import area does\n`);
      }
      console.error(
        `A file input's own click is the picker, and it bubbles out through every\n` +
          `element around the input. An element whose (click) clicks an input inside\n` +
          `it is reached by that click too and asks for the picker a second time, on\n` +
          `every press: the upload area's zone did so before ADR 0187, and only the\n` +
          `browser's click-in-progress flag left the second request unanswered. The\n` +
          `rule reads the reference, not what the handler does with it, so a guard on\n` +
          `$event.target, or an input that stops its own click, is still a hit. Set\n` +
          `the input beside the element, as data-management.component.html's import\n` +
          `area does, and the click it bubbles meets no handler that asks again.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (spinnerFindings.length > 0) {
      console.error(`\n${spinnerFindings.length} spinner(s) or progress bar(s) take focus inside a control:\n`);
      for (const finding of spinnerFindings) {
        console.error(`  ${finding.site}  <${finding.tag}> inside <${finding.control}> at :${finding.at}`);
        console.error(`    → add [attr.tabindex]="null"\n`);
      }
      console.error(
        `Material writes tabindex="-1" on every progress spinner and progress bar,\n` +
          `and a focusable element inside a button, a link or a role="button" fails\n` +
          `axe's nested-interactive: a screen reader reads the control and never what\n` +
          `stands in it. [attr.tabindex]="null" takes the attribute off, as the\n` +
          `Save button of budget-form.component.html does; a literal tabindex, of\n` +
          `any value, does not. The shared app-loading-spinner binds it itself.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (sharedSpinnerFindings.length > 0) {
      console.error(`\n${sharedSpinnerFindings.length} shared spinner(s) inside a control do not leave its naming to their drawn words:\n`);
      for (const finding of sharedSpinnerFindings) {
        console.error(`  ${finding.site}  <app-loading-spinner> inside <${finding.control}> at :${finding.at}`);
        console.error(`    → give it [inControl]="true" and a message\n`);
      }
      console.error(
        `The shared spinner names its arc with its message and draws the same words\n` +
          `under it, so a control holding it says them twice. [inControl]="true" hides\n` +
          `the arc from assistive technology and leaves the drawn message to name the\n` +
          `control, as data-management.component.html's import area does; without a\n` +
          `message, or with one bound to '', null or undefined, it would give the\n` +
          `control no words. A control named by its own aria-label or aria-labelledby\n` +
          `takes no name from what it holds and is let through.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (flagFindings.length > 0) {
      console.error(`\n${flagFindings.length} hidden flag(s) stand in a control that does not open them:\n`);
      for (const finding of flagFindings) {
        console.error(`  ${finding.site}  <mat-icon> inside <${finding.control}> at :${finding.at}`);
        console.error(`    → add ${OPENS_FLAG} to the <${finding.control}>\n`);
      }
      console.error(
        `A mat-icon with aria-hidden="true" takes no focus, and MatTooltip opens for\n` +
          `a pointer over the icon or for keyboard focus of the icon alone: inside a\n` +
          `control its sentence never opens for the keyboard that reached the control.\n` +
          `Put ${OPENS_FLAG} on the innermost control around the icon and list\n` +
          `OpenFlagTooltipDirective (src/app/shared/directives/open-flag-tooltip.directive.ts)\n` +
          `in the component's imports, as the date button of\n` +
          `transaction-preview-table.component.html does; the attribute on a control\n` +
          `further out does not count. Or move the icon out of the control and name it,\n` +
          `as the fifth rule asks.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (secondTooltipFindings.length > 0) {
      console.error(`\n${secondTooltipFindings.length} hidden flag(s) share a control with a second tooltip:\n`);
      for (const finding of secondTooltipFindings) {
        console.error(`  ${finding.site}  <mat-icon> inside <${finding.control}> at :${finding.at}`);
        console.error(`    → the control holds another tooltip at :${finding.second}\n`);
      }
      console.error(
        `${OPENS_FLAG} opens one tooltip to a control, the first it finds there, so the\n` +
          `other sentence never opens for the keyboard. Keep one tooltip to a control: say\n` +
          `both reasons in the flag's own sentence, move the other tooltip out of the\n` +
          `control, or put the two in arms of one @if.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    if (routerLinkFindings.length > 0) {
      console.error(`\n${routerLinkFindings.length} router link(s) stand on an element that is no link and no button:\n`);
      for (const finding of routerLinkFindings) {
        console.error(`  ${finding.site}  <${finding.tag}> ${finding.attr}`);
        console.error(`    → put it on an <a>, inside or around the <${finding.tag}>\n`);
      }
      console.error(
        `RouterLink gives any element a click and a tabindex, and nothing else: on a\n` +
          `<div> the keyboard lands on something Enter does not open, a screen reader\n` +
          `says no link and no button, and there is no address to copy or to open in\n` +
          `a new tab. Put it on an <a>, as each row of data-hub.component.html does,\n` +
          `or on a <button> where the control is a menu's item or a page's action.\n` +
          `Reference: ${DOC}.\n`
      );
    }

    process.exit(1);
  }

  console.log(
    `Every named mat-icon carries a literal aria-hidden, every progress indicator ` +
      `carries a name or is hidden inside the control that already announces it, ` +
      `every option icon sits beside its option's name, every repeated menu ` +
      `button names its item, every tooltip icon takes focus, every control ` +
      `stamped once per item and named by its aria-label, by its own text or as a field by its mat-label ` +
      `names its item, or is frozen by name, no two controls of one template, or of two components ` +
      `one page stamps once, that can show together and do two things share a bare key as their ` +
      `aria-label or their own text, nor two fields as their mat-label, every id ` +
      `a literal reference names is declared in its own template, and every ` +
      `button, link, control by role, checkbox, slide toggle, radio button, ` +
      `button toggle and chip is named in every state of its blocks, and every ` +
      `slider on each of its thumbs, or is frozen by name, every single-choice ` +
      `group carries a name, in a template or in host metadata, every role is written literally, and every ` +
      `name of catalog keys, an aria-labelledby's read where it points, holds the catalog words its control ` +
      `shows, in en, ja and tc, or is frozen by name, and every file input stands outside the elements ` +
      `whose click reads its reference, no spinner or progress bar inside a button, a link or a role="button" takes focus, ` +
      `every shared spinner inside one hides its arc and draws the words that name it, or stands in a control that names itself, ` +
      `and every hidden tooltip icon inside a control stands in one that opens it and holds no other tooltip, ` +
      `and every router link stands on a link or a button.`
  );
}

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }
  const lines = (source) => scan(source).map((hit) => hit.line);

  check(
    'role=img with a bound label and no literal aria-hidden',
    lines('<mat-icon role="img" [attr.aria-label]="tip()">error_outline</mat-icon>'),
    [1]
  );
  check(
    'the real shape, spread over several lines',
    lines(
      '<mat-icon\n  matIconSuffix\n  class="verify-flag"\n  [matTooltip]="tip()"\n' +
        '  role="img"\n  [attr.aria-label]="tip()"\n>error_outline</mat-icon>'
    ),
    [1]
  );
  check('a literal aria-label alone', lines('<mat-icon aria-label="Close">close</mat-icon>'), [1]);
  check('a property-bound aria-label alone', lines('<mat-icon [aria-label]="x">a</mat-icon>'), [1]);
  check(
    'a bound aria-hidden does not count as literal',
    lines('<mat-icon role="img" [attr.aria-hidden]="false" [attr.aria-label]="x">a</mat-icon>'),
    [1]
  );
  check(
    'two in one file report both lines',
    lines('<mat-icon role="img" [attr.aria-label]="a">x</mat-icon>\n<div></div>\n<mat-icon aria-label="b">y</mat-icon>'),
    [1, 3]
  );

  check(
    'the correct spelling, already shipping',
    lines('<mat-icon class="split-indicator" role="img" aria-hidden="false" [attr.aria-label]="k | translate">call_split</mat-icon>'),
    []
  );
  check(
    'deliberately silent inside an already-labelled control',
    lines('<mat-icon class="verify-flag" [matTooltip]="t()" aria-hidden="true">error_outline</mat-icon>'),
    []
  );
  check('a plain decorative icon with no name', lines('<mat-icon>close</mat-icon>'), []);
  check('a decorative icon that is explicitly hidden', lines('<mat-icon aria-hidden="true">check</mat-icon>'), []);
  check(
    'a span with role=img is not a mat-icon',
    lines('<span class="confidence-dot" role="img" [attr.aria-label]="label()"></span>'),
    []
  );
  check(
    'a labelled button wrapping an unnamed icon',
    lines('<button [attr.aria-label]="label()"><mat-icon aria-hidden="true">close</mat-icon></button>'),
    []
  );
  check('aria-labelledby is not an aria-label', lines('<mat-icon aria-labelledby="x" aria-hidden="true">a</mat-icon>'), []);

  check(
    'a commented-out icon is not an icon (html comment)',
    lines('<!-- <mat-icon role="img" [attr.aria-label]="x">a</mat-icon> -->'),
    []
  );
  check(
    'a line comment in an inline template is masked',
    lines('// <mat-icon role="img" [attr.aria-label]="x">a</mat-icon>\n<mat-icon aria-label="b">y</mat-icon>'),
    [2]
  );
  check(
    'a new URL(`…${x()}`) stays code',
    lines(
      "const probe = new URL(`favicon.ico?_probe=${Date.now()}`, document.baseURI), a = '<mat-icon aria-label=\"a\">x</mat-icon>'; " +
        '// <mat-icon aria-label="c">z</mat-icon>\n' +
        "const b = '<mat-icon aria-label=\"b\">y</mat-icon>';"
    ),
    [1, 2]
  );

  check(
    'the reported attributes are collapsed to one line',
    scan('<mat-icon\n  role="img"\n  [attr.aria-label]="x"\n>a</mat-icon>').map((hit) => hit.attrs),
    ['role="img" [attr.aria-label]="x"']
  );

  const progressLines = (source) => scanProgress(source).map((hit) => hit.line);

  check('a bare mat-progress-bar hits', progressLines('<mat-progress-bar mode="determinate"></mat-progress-bar>'), [1]);
  check('a bare mat-spinner hits', progressLines('<mat-spinner diameter="20"></mat-spinner>'), [1]);
  check('a bare mat-progress-spinner hits', progressLines('<mat-progress-spinner diameter="20"></mat-progress-spinner>'), [1]);
  check(
    'a bound [attr.aria-hidden] does not count as literal, so it still hits',
    progressLines('<mat-spinner [attr.aria-hidden]="true"></mat-spinner>'),
    [1]
  );
  check(
    'aria-hidden="false" does not hide it from the tree, so it still hits',
    progressLines('<mat-progress-bar aria-hidden="false"></mat-progress-bar>'),
    [1]
  );

  check('a literal aria-label names it', progressLines('<mat-spinner aria-label="Loading"></mat-spinner>'), []);
  check(
    'a bound [attr.aria-label] names it',
    progressLines('<mat-progress-bar [attr.aria-label]="label() | translate"></mat-progress-bar>'),
    []
  );
  check('aria-labelledby names it', progressLines('<mat-progress-bar aria-labelledby="x"></mat-progress-bar>'), []);
  check(
    'a literal aria-hidden="true" hides it inside a control that already announces the state',
    progressLines('<mat-spinner aria-hidden="true"></mat-spinner>'),
    []
  );

  check(
    'a commented-out progress bar is not a progress bar (html comment)',
    progressLines('<!-- <mat-progress-bar></mat-progress-bar> -->'),
    []
  );
  check(
    'a line comment in an inline template is masked, the next tag still checked',
    progressLines('// <mat-spinner></mat-spinner>\n<mat-progress-bar></mat-progress-bar>'),
    [2]
  );

  check(
    'the reported attributes are collapsed to one line',
    scanProgress('<mat-progress-bar\n  mode="determinate"\n  [value]="v"\n></mat-progress-bar>').map(
      (hit) => hit.attrs
    ),
    ['mode="determinate" [value]="v"']
  );

  const optionLines = (source) => scanOptionIcons(source).map((hit) => hit.line);

  check(
    'an icon in a div beside the name, the shape four selects had',
    optionLines(
      '<mat-option [value]="cat.id">\n  <div class="category-option">\n' +
        '    <mat-icon [style.color]="cat.color">{{ cat.icon }}</mat-icon>\n' +
        '    <span>{{ cat.name | translate }}</span>\n  </div>\n</mat-option>'
    ),
    [3]
  );
  check(
    'an icon in a span whose binding holds a >',
    optionLines('<mat-option><span [class.wide]="a > b"><mat-icon>x</mat-icon></span></mat-option>'),
    [1]
  );
  check(
    'an icon two wrappers deep',
    optionLines('<mat-option><div><span><mat-icon>x</mat-icon></span></div></mat-option>'),
    [1]
  );
  check(
    'an ng-container is a wrapper too',
    optionLines('<mat-option><ng-container><mat-icon>x</mat-icon></ng-container></mat-option>'),
    [1]
  );
  check(
    'a wrapped icon after a direct one in the same option',
    optionLines('<mat-option><mat-icon>a</mat-icon>\n<span><mat-icon>b</mat-icon></span></mat-option>'),
    [2]
  );
  check(
    'the wrapper is named in the report',
    scanOptionIcons('<mat-option><span class="x"><mat-icon>a</mat-icon></span></mat-option>').map(
      (hit) => hit.wrapper
    ),
    ['span']
  );

  check(
    'an icon that is the option\'s direct child',
    optionLines(
      '<mat-option [value]="category.id">\n  <mat-icon [style.color]="category.color">{{ category.icon }}</mat-icon>\n' +
        '  {{ category.name | translate }}\n</mat-option>'
    ),
    []
  );
  check(
    'an icon whose only parent is a control-flow block',
    optionLines(
      '<mat-option [value]="p.value">\n  {{ p.label }}\n  @if (ok(p)) {\n' +
        '    <mat-icon class="option-status">check_circle</mat-icon>\n  }\n</mat-option>'
    ),
    []
  );
  check(
    'a void or self-closing element before the icon does not wrap it',
    optionLines('<mat-option><img src="a.png"><br><app-flag /><mat-icon>x</mat-icon></mat-option>'),
    []
  );
  check(
    'a wrapped icon in a select trigger is not in an option',
    optionLines(
      '<mat-select-trigger><div class="category-option"><mat-icon>x</mat-icon></div></mat-select-trigger>\n' +
        '<mat-option><mat-icon>x</mat-icon>Food</mat-option>'
    ),
    []
  );
  check(
    'a wrapped icon after the option has closed',
    optionLines('<mat-option>Food</mat-option>\n<button><span><mat-icon>close</mat-icon></span></button>'),
    []
  );
  check(
    'a commented-out wrapped option is not an option',
    optionLines('<!-- <mat-option><div><mat-icon>x</mat-icon></div></mat-option> -->'),
    []
  );

  const menuLines = (source, componentRepeated = false) =>
    scanMenuTriggers(source, componentRepeated).map((hit) => hit.line);
  const BARE =
    '<button mat-icon-button [matMenuTriggerFor]="menu" [attr.aria-label]="\'common.moreActions\' | translate">';

  check(
    'a bare trigger in an @for, the category manager\'s shape',
    menuLines(`@for (category of list; track category.id) {\n  <div>\n    ${BARE}</button>\n  </div>\n}`),
    [3]
  );
  check(
    'a bare trigger in a table cell stamped by *matCellDef, the desktop table\'s shape',
    menuLines(`<td mat-cell *matCellDef="let row">\n  ${BARE}</button>\n</td>`),
    [2]
  );
  check(
    'a bare trigger under an *ngFor element',
    menuLines(`<li *ngFor="let item of items">\n  <span>${BARE}</span>\n</li>`),
    [2]
  );
  check(
    'a bare trigger in an @if inside an @for',
    menuLines(`@for (r of rows(); track r.id) {\n  @if (r.ok) {\n    ${BARE}</button>\n  }\n}`),
    [3]
  );
  check(
    'a bare trigger anywhere in a component another template repeats',
    menuLines(`<mat-card>\n  ${BARE}</button>\n</mat-card>`, true),
    [2]
  );
  check(
    'the item-less key with parameters still names no item',
    menuLines(
      `@for (b of list; track b.id) {\n  <button [matMenuTriggerFor]="m" [attr.aria-label]="'common.moreActions' | translate: { description: b.name }">x</button>\n}`
    ),
    [2]
  );
  check(
    'the literal interpolated form',
    menuLines(`@for (b of list; track b.id) {\n  <button [matMenuTriggerFor]="m" aria-label="{{ 'common.moreActions' | translate }}">x</button>\n}`),
    [2]
  );
  check(
    'an interpolation in an @for header row does not hide the block',
    menuLines(`@for (b of list; track b.id) {\n  <span>{{ b.name }}</span>\n  ${BARE}</button>\n}`),
    [3]
  );

  check(
    'a repeated trigger that names its item',
    menuLines(
      `@for (t of rows; track t.id) {\n  <button [matMenuTriggerFor]="m" [attr.aria-label]="'common.moreActionsFor' | translate: { description: t.description }">x</button>\n}`
    ),
    []
  );
  check('a bare trigger rendered once, a page\'s own menu', menuLines(`<div class="toolbar">\n  ${BARE}</button>\n</div>`), []);
  check(
    'a bare trigger after its @for has closed',
    menuLines(`@for (c of list; track c.id) {\n  <span>{{ c }}</span>\n}\n${BARE}</button>`),
    []
  );
  check(
    'a bare trigger in the @empty branch, which renders once',
    menuLines(`@for (c of list; track c.id) {\n  <span>{{ c }}</span>\n} @empty {\n  ${BARE}</button>\n}`),
    []
  );
  check(
    'a bare trigger in a header cell, which renders once',
    menuLines(`<th mat-header-cell *matHeaderCellDef>\n  ${BARE}</button>\n</th>`),
    []
  );
  check(
    'a bare trigger after the repeated element has closed',
    menuLines(`<td mat-cell *matCellDef="let row">x</td>\n${BARE}</button>`),
    []
  );
  check(
    'a repeated button that opens no menu',
    menuLines(`@for (c of list; track c.id) {\n  <button [attr.aria-label]="'common.moreActions' | translate">x</button>\n}`),
    []
  );
  check(
    'a repeated trigger named by its text, with no aria-label',
    menuLines(`@for (c of list; track c.id) {\n  <button mat-button [matMenuTriggerFor]="m">{{ 'import.viewTransactions' | translate }}</button>\n}`),
    []
  );
  check(
    'the menu\'s own @for over its items is not around its trigger',
    menuLines(`${BARE}</button>\n<mat-menu #menu="matMenu">\n  @for (g of goals; track g.id) {\n    <button mat-menu-item>{{ g.name }}</button>\n  }\n</mat-menu>`),
    []
  );
  check(
    'a @let declaration opens no block',
    menuLines(`@let total = sum();\n${BARE}</button>`),
    []
  );
  check(
    'an exhaustive @default never; opens no block, so the @for around it closes at its own brace',
    menuLines(
      "@for (row of rows(); track row.id) {\n  @switch (row.kind) {\n    @case ('a') {\n      <span>a</span>\n    }\n" +
        `    @default never;\n  }\n  ${BARE}</button>\n}\n${BARE}</button>`
    ),
    [8]
  );
  check(
    'a commented-out repeated trigger is not a trigger',
    menuLines(`<!-- @for (c of list; track c.id) { ${BARE}</button> } -->`),
    []
  );

  const repeatedKeys = (templates, options) =>
    [...repeatedTemplates(templates.map(([key, selector, source]) => ({ key, selector, source })), options)].sort();

  check(
    'a card stamped in its parent\'s @for is repeated, the budget card\'s shape',
    repeatedKeys([
      ['overview', 'app-overview', '@for (b of budgets(); track b.id) {\n  <app-card [budget]="b" />\n}'],
      ['card', 'app-card', `<mat-card>${BARE}</button></mat-card>`],
    ]),
    ['card']
  );
  check(
    'a component used once inside a repeated one is repeated too',
    repeatedKeys([
      ['list', 'app-list', '@for (r of rows; track r.id) {\n  <app-row [r]="r"></app-row>\n}'],
      ['row', 'app-row', '<div><app-row-menu /></div>'],
      ['menu', 'app-row-menu', BARE + '</button>'],
    ]),
    ['menu', 'row']
  );
  check(
    'a component rendered once is not repeated',
    repeatedKeys([
      ['page', 'app-page', '<header><app-toolbar /></header>\n@for (r of rows; track r.id) {\n  <span>{{ r }}</span>\n}'],
      ['toolbar', 'app-toolbar', BARE + '</button>'],
    ]),
    []
  );
  check(
    'a template with no selector is never repeated by name',
    repeatedKeys([
      ['page', 'app-page', '@for (r of rows; track r.id) {\n  <app-ghost />\n}'],
      ['orphan', null, BARE + '</button>'],
    ]),
    []
  );

  const tooltipLines = (source) => scanTooltipIcons(source).map((hit) => hit.line);
  const FLAG =
    '<mat-icon class="verify-flag" [matTooltip]="tip()" matTooltipPosition="above" role="img" aria-hidden="false" [attr.aria-label]="tip()">error_outline</mat-icon>';

  check('a named, un-hidden icon with a tooltip and no tabindex, the form\'s amount flag', tooltipLines(FLAG), [1]);
  check(
    'the form\'s amount flag in its field, spread over several lines',
    tooltipLines(
      '<mat-form-field>\n  @if (doubted) {\n    <mat-icon\n      matIconSuffix\n      class="verify-flag"\n' +
        '      [matTooltip]="tip()"\n      matTooltipPosition="above"\n      role="img"\n' +
        '      aria-hidden="false"\n      [attr.aria-label]="tip()"\n    >error_outline</mat-icon>\n  }\n</mat-form-field>'
    ),
    [3]
  );
  check(
    'a literal matTooltip and a literal aria-label',
    tooltipLines('<mat-icon matTooltip="Check" aria-hidden="false" aria-label="Check">error_outline</mat-icon>'),
    [1]
  );
  check(
    'a bound tabindex is not literal',
    tooltipLines(FLAG.replace('<mat-icon ', '<mat-icon [tabindex]="0" ')),
    [1]
  );
  check(
    'an attribute-bound tabindex is not literal either',
    tooltipLines(FLAG.replace('<mat-icon ', '<mat-icon [attr.tabindex]="0" ')),
    [1]
  );
  check(
    'an icon after an ng-template has closed is outside it',
    tooltipLines('<ng-template #seal>\n  <span></span>\n</ng-template>\n' + FLAG),
    [4]
  );
  check(
    'an icon beside an ng-template is outside it',
    tooltipLines('<ng-template #seal></ng-template><div>' + FLAG + '</div>'),
    [1]
  );
  check(
    'a flag that takes focus does not excuse the next one',
    tooltipLines(FLAG.replace('<mat-icon ', '<mat-icon tabindex="0" ') + '\n' + FLAG),
    [2]
  );
  check(
    'the tooltip rule reports its attributes collapsed to one line',
    scanTooltipIcons('<mat-icon\n  [matTooltip]="t()"\n  aria-label="x"\n  aria-hidden="false"\n>a</mat-icon>').map(
      (hit) => hit.attrs
    ),
    ['[matTooltip]="t()" aria-label="x" aria-hidden="false"']
  );

  check('a literal tabindex="0"', tooltipLines(FLAG.replace('<mat-icon ', '<mat-icon tabindex="0" ')), []);
  check(
    'the wizard\'s seal icon, stamped through an ng-template into a tab header',
    tooltipLines(
      '<mat-stepper>\n  <ng-template #sealIcon>\n    <mat-icon\n      class="seal-icon"\n      aria-hidden="false"\n' +
        '      role="img"\n      [attr.aria-label]="\'import.stepSealed\' | translate"\n' +
        '      [matTooltip]="\'import.stepSealed\' | translate"\n    >lock</mat-icon>\n  </ng-template>\n</mat-stepper>'
    ),
    []
  );
  check(
    'an icon several elements and a block deep inside an ng-template',
    tooltipLines('<ng-template #seal>\n  <div>\n    @if (sealed) {\n      ' + FLAG + '\n    }\n  </div>\n</ng-template>'),
    []
  );
  check(
    'a flag deliberately silent inside a control that names itself, the form\'s type flag',
    tooltipLines('<mat-icon class="verify-flag" [matTooltip]="tip()" matTooltipPosition="above" aria-hidden="true">error_outline</mat-icon>'),
    []
  );
  const CARD_AMOUNT = (fieldFlag) =>
    '<div class="amount-section">\n  @if (editing(row)) {\n    ' +
    fieldFlag +
    '\n    <input class="amount-input" />\n  } @else {\n' +
    '    <button type="button" class="inline-edit" appOpenFlagTooltip [attr.aria-label]="name(row)">\n' +
    '      <mat-icon class="verify-flag" [matTooltip]="tip()" matTooltipPosition="above" aria-hidden="true">error_outline</mat-icon>\n' +
    '      <span>{{ amount(row) }}</span>\n    </button>\n  }\n</div>';
  check(
    'the review card\'s amount flag: hidden inside the button that opens it, and named with a tab stop beside the open field',
    tooltipLines(CARD_AMOUNT(FLAG.replace('<mat-icon ', '<mat-icon tabindex="0" '))),
    []
  );
  check(
    'the same card with the open field\'s flag left without a tabindex: that one alone, the button\'s hidden flag still no hit',
    tooltipLines(CARD_AMOUNT(FLAG)),
    [3]
  );
  check(
    'a named tooltip icon with no literal aria-hidden is the first rule\'s, and is reported there once',
    [
      tooltipLines('<mat-icon role="img" [matTooltip]="t()" [attr.aria-label]="t()">a</mat-icon>'),
      lines('<mat-icon role="img" [matTooltip]="t()" [attr.aria-label]="t()">a</mat-icon>'),
    ],
    [[], [1]]
  );
  check(
    'a named icon with no tooltip, the split indicator',
    tooltipLines('<mat-icon class="split-indicator" role="img" aria-hidden="false" [attr.aria-label]="k | translate">call_split</mat-icon>'),
    []
  );
  check(
    'an unnamed icon with a tooltip',
    tooltipLines('<mat-icon [matTooltip]="t()" aria-hidden="false">info</mat-icon>'),
    []
  );
  check(
    'a tooltip option alone is not a tooltip',
    tooltipLines('<mat-icon matTooltipPosition="above" [matTooltipDisabled]="off" role="img" aria-hidden="false" aria-label="x">a</mat-icon>'),
    []
  );
  check(
    'an element that is not a mat-icon',
    tooltipLines('<span [matTooltip]="t()" role="img" aria-hidden="false" [attr.aria-label]="t()"></span>'),
    []
  );
  check('a commented-out flag is not a flag', tooltipLines('<!-- ' + FLAG + ' -->'), []);

  const itemlessLines = (source, componentRepeated = false) =>
    scanItemlessLabels(source, componentRepeated).map((hit) => hit.line);
  const REMOVE = '<button mat-icon-button [attr.aria-label]="\'common.remove\' | translate">x</button>';

  check(
    'a bare key on a button in an @for, the upload area\'s remove button',
    itemlessLines(`@for (file of files(); track file) {\n  <div class="file-item">\n    ${REMOVE}\n  </div>\n}`),
    [3]
  );
  check(
    'the line reported is the label\'s, the tag spread over several lines',
    scanItemlessLabels(
      '@for (file of files(); track file; let i = $index) {\n  <button\n    mat-icon-button\n' +
        '    (click)="moveFileUp(i, $event)"\n    [attr.aria-label]="\'common.moveUp\' | translate"\n  >x</button>\n}'
    ),
    [{ line: 5, tag: 'button', key: 'common.moveUp', via: 'label' }]
  );
  check(
    'the interpolated literal form',
    itemlessLines(`@for (s of searches; track s.id) {\n  <button aria-label="{{ 'common.remove' | translate }}">x</button>\n}`),
    [2]
  );
  check(
    'a form field in a repeated row',
    itemlessLines(`@for (row of rows; track row.id) {\n  <input matInput [attr.aria-label]="'common.amount' | translate">\n}`),
    [2]
  );
  check(
    'an element with a control\'s role',
    itemlessLines(`@for (c of chips; track c) {\n  <span role="button" tabindex="0" [attr.aria-label]="'common.remove' | translate"></span>\n}`),
    [2]
  );
  check(
    'a table cell stamped by *matCellDef',
    itemlessLines(`<td mat-cell *matCellDef="let t">\n  @if (t.note) {\n    <button [attr.aria-label]="'transactions.viewNote' | translate">x</button>\n  }\n</td>`),
    [3]
  );
  check(
    'a menu trigger named by another bare key, which the fourth rule does not read',
    itemlessLines(`@for (b of list; track b.id) {\n  <button [matMenuTriggerFor]="m" [attr.aria-label]="'common.options' | translate">x</button>\n}`),
    [2]
  );
  check(
    'a ternary between two bare keys piped once, the search history\'s pin button',
    scanItemlessLabels(
      '@for (record of history.answers(); track record.id) {\n  <button\n    mat-icon-button\n' +
        '    [attr.aria-pressed]="!!record.pinned"\n    [attr.aria-label]="\n' +
        '      (record.pinned ? \'aiSearch.historyUnpin\' : \'aiSearch.historyPin\') | translate\n    "\n' +
        '    (click)="togglePin(record)"\n  >x</button>\n}'
    ),
    [{ line: 5, tag: 'button', key: 'aiSearch.historyUnpin : aiSearch.historyPin', via: 'label' }]
  );
  check(
    'a ternary between two bare keys, each branch piped',
    itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="r.on ? ('a.turnOff' | translate) : ('a.turnOn' | translate)">x</button>\n}`),
    [2]
  );
  check(
    'a ternary between two bare keys in the interpolated literal form',
    itemlessLines(`@for (r of rows; track r.id) {\n  <button aria-label="{{ (r.on ? 'a.turnOff' : 'a.turnOn') | translate }}">x</button>\n}`),
    [2]
  );
  check(
    'a ternary whose condition reads ?. and ?? is still a ternary',
    itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="((r?.on ?? false) ? 'a.turnOff' : 'a.turnOn') | translate">x</button>\n}`),
    [2]
  );
  check(
    'a ternary between two bare keys, the first branch piped in parentheses and the last bare',
    [
      scanItemlessLabels(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="r.on ? ('a.turnOff' | translate) : 'a.turnOn' | translate">x</button>\n}`),
      itemlessLines(`@for (r of rows; track r.id) {\n  <button aria-label="{{ r.on ? ('a.turnOff' | translate) : 'a.turnOn' | translate }}">x</button>\n}`),
    ],
    [[{ line: 2, tag: 'button', key: 'a.turnOff : a.turnOn', via: 'label' }], [2]]
  );
  const perRow = (label) => `@for (r of rows; track r.id) {\n  <button [attr.aria-label]="${label}">x</button>\n}`;
  check(
    'a label wrapped whole in parentheses',
    [
      "('common.remove' | translate)",
      "(r.on ? ('a.turnOff' | translate) : ('a.turnOn' | translate))",
      "((r.on ? 'a.turnOff' : 'a.turnOn') | translate)",
    ].map((label) => itemlessLines(perRow(label))),
    [[2], [2], [2]]
  );
  check(
    'a branch in doubled parentheses',
    itemlessLines(perRow("r.on ? (('a.turnOff' | translate)) : (('a.turnOn' | translate))")),
    [2]
  );
  check(
    'a nested ternary of three bare keys is bare, nested in either branch, piped in each or once, as a label or as text',
    [
      ...[
        "r.a ? ('x.one' | translate) : r.b ? ('x.two' | translate) : ('x.three' | translate)",
        "r.a ? (r.b ? ('x.one' | translate) : ('x.two' | translate)) : ('x.three' | translate)",
        "(r.a ? 'x.one' : r.b ? 'x.two' : 'x.three') | translate",
        "r.a ? ('x.one' | translate) : (r.b ? 'x.two' : 'x.three') | translate",
      ].map((label) => scanItemlessLabels(perRow(label))),
      scanItemlessLabels(
        "@for (r of rows; track r.id) {\n  <button mat-button>{{ (r.a ? 'x.one' : r.b ? 'x.two' : 'x.three') | translate }}</button>\n}"
      ),
    ],
    ['label', 'label', 'label', 'label', 'text'].map((via) => [{ line: 2, tag: 'button', key: 'x.one : x.two : x.three', via }])
  );
  check(
    'a ternary whose condition quotes a ? or a : is read past them',
    itemlessLines(perRow("(r.kind === 'a:b?' ? 'x.on' : 'x.off') | translate")),
    [2]
  );
  check(
    'the expression reader takes off only parentheses that wrap the whole, and splits a ternary at its own ? and :, past ?., ?? and quotes',
    [
      unwrapParentheses(' ((a ? b : c)) '),
      unwrapParentheses('(a) || (b)'),
      splitTernary("r?.x ?? y ? 'a:b?' : (c ? 'd' : 'e')"),
      splitTernary("a ? b ? 'c' : 'd' : 'e'"),
      splitTernary('f(a ? b : c)'),
      splitTernary('a?.b ?? c'),
    ],
    [
      'a ? b : c',
      '(a) || (b)',
      { condition: 'r?.x ?? y', whenTrue: "'a:b?'", whenFalse: "(c ? 'd' : 'e')" },
      { condition: 'a', whenTrue: "b ? 'c' : 'd'", whenFalse: "'e'" },
      null,
      null,
    ]
  );

  check(
    'a parameterised key names its item, the upload area\'s photo arrows',
    itemlessLines(`@for (file of files(); track file) {\n  <button [attr.aria-label]="${ITEMLESS_MODEL}">x</button>\n}`),
    []
  );
  check(
    'a key computed from the item names it through the key',
    itemlessLines(`@for (icon of icons; track icon) {\n  <button [attr.aria-label]="iconNameKeys[icon] | translate">x</button>\n}`),
    []
  );
  check(
    'a ternary with parameters on either branch has a slot for the item',
    [
      itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="r.on ? ('a.turnOff' | translate: { name: r.name }) : ('a.turnOn' | translate)">x</button>\n}`),
      itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="r.on ? ('a.turnOff' | translate) : ('a.turnOn' | translate: { name: r.name })">x</button>\n}`),
    ],
    [[], []]
  );
  check(
    'a ternary whose bare last branch takes parameters has a slot for the item',
    itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="r.on ? ('a.turnOff' | translate) : 'a.turnOn' | translate: { name: r.name }">x</button>\n}`),
    []
  );
  check(
    'a ternary piped once with parameters has a slot for the item',
    itemlessLines(`@for (r of rows; track r.id) {\n  <button [attr.aria-label]="(r.on ? 'a.turnOff' : 'a.turnOn') | translate: { name: r.name }">x</button>\n}`),
    []
  );
  check(
    'a nested ternary with parameters on one key, or with a branch that is no quoted key, is not bare',
    [
      "r.a ? ('x.one' | translate) : r.b ? ('x.two' | translate: { name: r.name }) : ('x.three' | translate)",
      "(r.a ? 'x.one' : r.b ? 'x.two' : 'x.three') | translate: { name: r.name }",
      "r.a ? ('x.one' | translate) : r.b ? r.label : ('x.three' | translate)",
      "(r.a ? 'x.one' : r.b ? r.key : 'x.three') | translate",
    ].map((label) => itemlessLines(perRow(label))),
    [[], [], [], []]
  );
  check(
    'a key with parameters wrapped whole in parentheses keeps its slot',
    itemlessLines(perRow("('x.one' | translate: { name: r.name })")),
    []
  );
  check(
    'a ternary whose one pipe reads only its last branch is not bare, its first branch being the raw key',
    itemlessLines(perRow("r.on ? 'a.turnOff' : 'a.turnOn' | translate")),
    []
  );
  check(
    'a first branch piped without parentheses is not read, Angular taking the : after its pipe for a parameter',
    itemlessLines(perRow("r.on ? 'a.turnOff' | translate : 'a.turnOn' | translate")),
    []
  );
  check(
    'the pin button fixed, one key whose parameters name the answer',
    itemlessLines(
      '@for (record of history.answers(); track record.id) {\n  <button\n    mat-icon-button\n' +
        '    [attr.aria-pressed]="!!record.pinned"\n' +
        '    [attr.aria-label]="\'aiSearch.historyPinLabel\' | translate: { query: record.query, date: recordDateLabel(record) }"\n' +
        '  >x</button>\n}'
    ),
    []
  );
  check('a bare key outside any repeat, a page\'s own button', itemlessLines(`<div class="toolbar">\n  ${REMOVE}\n</div>`), []);
  check(
    'a bare key after its @for has closed',
    itemlessLines(`@for (f of files; track f) {\n  <span>{{ f.name }}</span>\n}\n${REMOVE}`),
    []
  );
  check(
    'a bare key in the @empty branch, which renders once',
    itemlessLines(`@for (f of files; track f) {\n  <span>{{ f.name }}</span>\n} @empty {\n  ${REMOVE}\n}`),
    []
  );
  check(
    'a repeated status that is not a control, the split indicator',
    itemlessLines(
      `@for (t of rows; track t.id) {\n  <mat-icon role="img" aria-hidden="false" [attr.aria-label]="'transactions.splitPart' | translate">call_split</mat-icon>\n}`
    ),
    []
  );
  check(
    'a repeated spinner is a status too',
    itemlessLines(`@for (g of groups; track g.id) {\n  <mat-spinner diameter="16" [attr.aria-label]="'receipts.loading' | translate"></mat-spinner>\n}`),
    []
  );
  check(
    'a literal label holding pipe text is literal text, not a key',
    itemlessLines(`@for (f of files; track f) {\n  <button aria-label="'common.remove' | translate">x</button>\n}`),
    []
  );
  check(
    'a repeated "More actions" trigger is the fourth rule\'s, and is reported there once',
    [
      itemlessLines(`@for (c of list; track c.id) {\n  ${BARE}</button>\n}`),
      menuLines(`@for (c of list; track c.id) {\n  ${BARE}</button>\n}`),
    ],
    [[], [2]]
  );
  check(
    'a commented-out repeated button is not a button',
    itemlessLines(`<!-- @for (f of files; track f) { ${REMOVE} } -->`),
    []
  );

  const DROPZONE = join(SOURCE_DIR, 'features/ai/import/file-dropzone/file-dropzone.component.html');
  check(
    'the fix hint\'s model is a binding the upload area carries; if it left the upload area, update ITEMLESS_MODEL',
    existsSync(DROPZONE) && readFileSync(DROPZONE, 'utf8').includes(`[attr.aria-label]="${ITEMLESS_MODEL}"`),
    true
  );
  check('the fix hint quotes its model', itemlessHint().includes(ITEMLESS_MODEL), true);

  const row = { file: 'src/app/x.component.html', key: 'common.remove', count: 1, why: 'a fixture row' };
  const hitAt = (site, key = 'common.remove') => ({ site, tag: 'button', key });
  const driftOf = (sites, frozen = row) => ({ file: frozen.file, key: frozen.key, count: frozen.count, sites });

  check(
    'a hit no row names fails',
    againstFrozen([hitAt('src/app/y.component.html:7')], []),
    { fresh: [hitAt('src/app/y.component.html:7')], drift: [] }
  );
  check('a frozen control passes', againstFrozen([hitAt('src/app/x.component.html:3')], [row]), { fresh: [], drift: [] });
  check(
    'a frozen control that an edit above it moved still passes',
    againstFrozen([hitAt('src/app/x.component.html:41')], [row]),
    { fresh: [], drift: [] }
  );
  check(
    'a frozen row that matches nothing any more fails',
    againstFrozen([], [row]),
    { fresh: [], drift: [driftOf([])] }
  );
  check(
    'one more control named by a frozen key in the same file fails',
    againstFrozen([hitAt('src/app/x.component.html:3'), hitAt('src/app/x.component.html:9')], [row]),
    { fresh: [], drift: [driftOf(['src/app/x.component.html:3', 'src/app/x.component.html:9'])] }
  );
  check(
    'a frozen key in another file is not frozen there',
    againstFrozen([hitAt('src/app/x.component.html:3'), hitAt('src/app/y.component.html:3')], [row]),
    { fresh: [hitAt('src/app/y.component.html:3')], drift: [] }
  );
  check(
    'a frozen control whose key changed is not the frozen one',
    againstFrozen([hitAt('src/app/x.component.html:3', 'common.delete')], [row]),
    { fresh: [hitAt('src/app/x.component.html:3', 'common.delete')], drift: [driftOf([])] }
  );
  check(
    'a row frozen at two controls passes at two and fails at one',
    [
      againstFrozen([hitAt('src/app/x.component.html:3'), hitAt('src/app/x.component.html:9')], [{ ...row, count: 2 }]),
      againstFrozen([hitAt('src/app/x.component.html:9')], [{ ...row, count: 2 }]),
    ],
    [
      { fresh: [], drift: [] },
      { fresh: [], drift: [driftOf(['src/app/x.component.html:9'], { ...row, count: 2 })] },
    ]
  );
  check(
    'every frozen row names its file, its key, a count and why it repeats',
    ITEMLESS_FROZEN.filter(
      (r) => !/^src\/app\/.+\.(html|ts)$/.test(r.file) || !r.key || !(Number.isInteger(r.count) && r.count > 0) || !r.why
    ),
    []
  );
  check(
    'no file and key is frozen twice',
    ITEMLESS_FROZEN.map((r) => `${r.file} ${r.key}`).filter((pair, i, pairs) => pairs.indexOf(pair) !== i),
    []
  );

  const danglingIds = (source) => scanDanglingIds(source).map((hit) => `${hit.line} ${hit.attr} ${hit.id}`);
  const QUESTION = '<span class="image-kind-label">{{ \'import.imageKindQuestion\' | translate }}</span>';

  check(
    'aria-labelledby naming a class and not an id, the wizard\'s receipt-or-statement chips',
    scanDanglingIds(
      `<div class="image-kind">\n  ${QUESTION}\n  <mat-chip-listbox\n    [value]="imageKind()"\n` +
        '    aria-labelledby="image-kind-label"\n  >\n  </mat-chip-listbox>\n</div>'
    ),
    [{ line: 5, tag: 'mat-chip-listbox', attr: 'aria-labelledby', id: 'image-kind-label' }]
  );
  check(
    'aria-describedby naming nothing',
    danglingIds('<mat-slide-toggle aria-describedby="lock-hint"></mat-slide-toggle>'),
    ['1 aria-describedby lock-hint']
  );
  check(
    'aria-controls naming nothing',
    danglingIds('<button aria-controls="filters-panel">x</button>'),
    ['1 aria-controls filters-panel']
  );
  check(
    'aria-owns naming nothing',
    danglingIds('<div role="combobox" aria-owns="results"></div>'),
    ['1 aria-owns results']
  );
  check('a label\'s for naming nothing', danglingIds('<label for="amount">x</label>\n<input name="amount">'), ['1 for amount']);
  check(
    'one dangling id in a list of two, and only that one',
    danglingIds('<span id="hint">a</span>\n<input aria-describedby="hint error">'),
    ['2 aria-describedby error']
  );
  check(
    'an id declared only inside a comment does not count',
    danglingIds('<!-- <span id="theme-label">x</span> -->\n<mat-button-toggle-group aria-labelledby="theme-label">'),
    ['2 aria-labelledby theme-label']
  );
  check(
    'a bound or interpolated id declares nothing',
    danglingIds('<span [id]="\'q\'">a</span>\n<span id="{{ \'r\' }}">b</span>\n<div aria-labelledby="q r"></div>'),
    ['3 aria-labelledby q', '3 aria-labelledby r']
  );
  check(
    'an id another template declares is not declared in this one',
    [
      danglingIds('<app-question></app-question>\n<mat-radio-group aria-labelledby="format-label">'),
      danglingIds('<span id="format-label">x</span>'),
    ],
    [['2 aria-labelledby format-label'], []]
  );
  const inlineComponent =
    "import { Component } from '@angular/core';\n\n@Component({\n  selector: 'app-question',\n" +
    '  template: `\n    <p class="question">x</p>\n    <ul aria-labelledby="question"></ul>\n  `,\n})\n' +
    'export class QuestionComponent {}\n';
  const inline = inlineTemplateOf(inlineComponent);
  check(
    'an inline template in a .ts file, reported at the file\'s line',
    scanDanglingIds(inline.source).map((hit) => hit.line + inline.offset),
    [7]
  );

  check(
    'the fixed wizard, the question carrying its id beside its class',
    danglingIds(
      '<span class="image-kind-label" id="image-kind-label">x</span>\n' +
        '<mat-chip-listbox aria-labelledby="image-kind-label"></mat-chip-listbox>'
    ),
    []
  );
  check(
    'an id declared before the reference',
    danglingIds('<span id="theme-label">x</span>\n<mat-button-toggle-group aria-labelledby="theme-label">'),
    []
  );
  check(
    'an id declared after the reference',
    danglingIds('<ul aria-labelledby="history-label">\n</ul>\n<h3 id="history-label">x</h3>'),
    []
  );
  check(
    'every attribute and both ids of a list, all declared',
    danglingIds(
      '<span id="a">x</span><span id="b">y</span><div id="c"></div><label for="d">z</label><input id="d">\n' +
        '<div aria-labelledby="a b" aria-describedby="b" aria-controls="c" aria-owns="c"></div>'
    ),
    []
  );
  check(
    'a bound reference is not read',
    danglingIds(
      '<div [attr.aria-labelledby]="\'nowhere\'" [attr.aria-describedby]="hintId()" [aria-controls]="panel"></div>\n' +
        '<mat-datepicker-toggle matIconSuffix [for]="picker"></mat-datepicker-toggle>'
    ),
    []
  );
  check(
    'an interpolated reference is not read, the dashboard layout\'s card titles',
    danglingIds('<mat-slide-toggle aria-labelledby="dashboard-card-{{ id }}-title"></mat-slide-toggle>'),
    []
  );
  check(
    'a repeat\'s *ngFor and @for are not a for',
    danglingIds('<li *ngFor="let x of xs">a</li>\n@for (x of xs; track x) {\n  <span>{{ x }}</span>\n}'),
    []
  );
  check(
    'a word inside a bound value is not an attribute',
    danglingIds('<div [title]="\'aria-labelledby=nowhere for=nothing\'"></div>'),
    []
  );
  check(
    'an inline template whose reference is declared',
    scanDanglingIds(inlineTemplateOf(inlineComponent.replace('class="question"', 'class="question" id="question"')).source),
    []
  );
  check('a component source with no inline template has none', inlineTemplateOf("@Component({ templateUrl: './x.html' })"), null);

  const unnamedTags = (source) => scanUnnamedControls(source).map((hit) => `${hit.line} ${hit.tag}`);

  check(
    'a bare checkbox, the review card\'s row checkbox spread over several lines',
    scanUnnamedControls(
      '<div class="card-select">\n  <mat-checkbox\n    [checked]="row.selected"\n' +
        '    (change)="toggleSelection(row, $event.checked)"\n  ></mat-checkbox>\n</div>'
    ),
    [{ line: 2, tag: 'mat-checkbox', sometimes: false }]
  );
  check(
    'a bare slide toggle beside a span it never references',
    unnamedTags(
      '<span>{{ \'aiPage.autoSync\' | translate }}</span>\n<mat-slide-toggle\n  [checked]="autoSync()"\n' +
        '  color="primary">\n</mat-slide-toggle>'
    ),
    ['2 mat-slide-toggle']
  );
  check(
    'a bare radio button',
    unnamedTags('<mat-radio-group aria-label="Format">\n  <mat-radio-button [value]="csv"></mat-radio-button>\n</mat-radio-group>'),
    ['2 mat-radio-button']
  );
  check('a self-closing toggle with no name', unnamedTags('<mat-checkbox [checked]="on" />'), ['1 mat-checkbox']);
  check(
    'an attribute-bound aria-label is written on the host, not the control',
    unnamedTags('<mat-checkbox [attr.aria-label]="label()"></mat-checkbox>'),
    ['1 mat-checkbox']
  );
  check(
    'an attribute-bound aria-labelledby is too',
    unnamedTags('<span id="t">x</span>\n<mat-slide-toggle [attr.aria-labelledby]="\'t\'"></mat-slide-toggle>'),
    ['2 mat-slide-toggle']
  );
  check(
    'a name inside another attribute\'s value names nothing',
    unnamedTags('<mat-checkbox [matTooltip]="\'aria-label=x\'"></mat-checkbox>'),
    ['1 mat-checkbox']
  );
  check(
    'a thumb whose only aria word sits inside another attribute\'s value is unnamed',
    unnamedTags('<mat-slider aria-label="Level">\n  <input matSliderThumb [matTooltip]="\'aria-label\'">\n</mat-slider>'),
    ['1 mat-slider']
  );
  check(
    'a thumb\'s name inside another attribute\'s value makes no thumb',
    unnamedTags('<mat-slider aria-label="Level">\n  <input matSliderThumb aria-label="Level">\n  <span [title]="\'matSliderThumb\'"></span>\n</mat-slider>'),
    []
  );
  check(
    'an icon alone is not text',
    unnamedTags('<mat-checkbox>\n  <mat-icon>star</mat-icon>\n</mat-checkbox>'),
    ['1 mat-checkbox']
  );
  check(
    'text in one toggle does not name the next',
    unnamedTags('<mat-checkbox>All</mat-checkbox>\n<mat-checkbox [checked]="one"></mat-checkbox>'),
    ['2 mat-checkbox']
  );
  check(
    'text inside an @if with no @else names the toggle in one state only',
    scanUnnamedControls('<mat-checkbox>\n  @if (name) {\n    <span>{{ name }}</span>\n  }\n</mat-checkbox>'),
    [{ line: 1, tag: 'mat-checkbox', sometimes: true }]
  );
  check(
    'text inside a literally hidden element names no toggle',
    unnamedTags('<mat-checkbox>\n  <span aria-hidden="true">{{ count }}</span>\n</mat-checkbox>'),
    ['1 mat-checkbox']
  );
  check(
    'an icon-only button toggle is unnamed, and so is one named only by [attr.aria-label], which lands on its host',
    [
      scanUnnamedControls(
        '<mat-button-toggle-group aria-label="View">\n  <mat-button-toggle value="grid">\n    <mat-icon>grid_view</mat-icon>\n' +
          '  </mat-button-toggle>\n</mat-button-toggle-group>'
      ),
      unnamedTags('<mat-button-toggle value="grid" [attr.aria-label]="\'x.grid\' | translate">\n  <mat-icon>grid_view</mat-icon>\n</mat-button-toggle>'),
    ],
    [[{ line: 2, tag: 'mat-button-toggle', sometimes: false }], ['1 mat-button-toggle']]
  );
  check(
    'a chip option named only by [attr.aria-label] is unnamed, as is a chip row so named or one named by aria-labelledby, which a chip does not take',
    [
      '<mat-chip-option value="a" [attr.aria-label]="\'x.star\' | translate">\n  <mat-icon>star</mat-icon>\n</mat-chip-option>',
      '<mat-chip-row [attr.aria-label]="\'x.star\' | translate">\n  <mat-icon>star</mat-icon>\n</mat-chip-row>',
      '<span id="t">Star</span>\n<mat-chip-option value="a" aria-labelledby="t">\n  <mat-icon>star</mat-icon>\n</mat-chip-option>',
    ].map(unnamedTags),
    [['1 mat-chip-option'], ['1 mat-chip-row'], ['2 mat-chip-option']]
  );
  check(
    'a chip in Material\'s mat-basic- spelling is read as a chip: unnamed by [attr.aria-label] alone, named by its aria-label input',
    ['mat-basic-chip-option', 'mat-basic-chip-row'].flatMap((tag) =>
      ['[attr.aria-label]', '[aria-label]'].map((name) =>
        unnamedTags(`<${tag} ${name}="'x.star' | translate">\n  <mat-icon>star</mat-icon>\n</${tag}>`)
      )
    ),
    [['1 mat-basic-chip-option'], [], ['1 mat-basic-chip-row'], []]
  );
  check(
    'a slider named on its host alone, by a literal aria-labelledby, leaves its thumb unnamed',
    unnamedTags(
      '<mat-slider min="50" max="100" step="5" aria-labelledby="threshold-label" discrete>\n' +
        '  <input matSliderThumb formControlName="alertThreshold">\n</mat-slider>'
    ),
    ['1 mat-slider']
  );
  check(
    'a range slider named on its host, one thumb named and one not',
    unnamedTags(
      '<mat-slider [attr.aria-label]="range">\n  <input matSliderStartThumb aria-label="From">\n' +
        '  <input matSliderEndThumb>\n</mat-slider>'
    ),
    ['1 mat-slider']
  );
  check(
    'a slider named on its host alone, by an interpolated aria-label, leaves its thumb unnamed',
    unnamedTags('<mat-slider aria-label="{{ \'budget.alertWhenReaches\' | translate }}">\n  <input matSliderThumb>\n</mat-slider>'),
    ['1 mat-slider']
  );
  check('a slider named nowhere', unnamedTags('<mat-slider>\n  <input matSliderThumb>\n</mat-slider>'), ['1 mat-slider']);
  check(
    'a thumb inside a block is still a thumb, in every branch, and named in each it passes',
    [
      unnamedTags(
        '<mat-slider>\n  @if (range()) {\n    <input matSliderStartThumb aria-label="From">\n' +
          '    <input matSliderEndThumb aria-label="To">\n  } @else {\n    <input matSliderThumb>\n  }\n</mat-slider>'
      ),
      unnamedTags(
        '<mat-slider>\n  @if (range()) {\n    <input matSliderStartThumb aria-label="From">\n' +
          '    <input matSliderEndThumb aria-label="To">\n  } @else {\n    <input matSliderThumb aria-label="Level">\n  }\n</mat-slider>'
      ),
    ],
    [['1 mat-slider'], []]
  );
  check(
    'a thumb\'s aria-labelledby with no value names nothing',
    unnamedTags('<mat-slider>\n  <input matSliderThumb aria-labelledby>\n</mat-slider>'),
    ['1 mat-slider']
  );
  const inlineToggle =
    "@Component({\n  selector: 'app-switch',\n  template: `\n    <p>x</p>\n    <mat-slide-toggle [checked]=\"on\" />\n  `,\n})\n";
  const inlineSwitch = inlineTemplateOf(inlineToggle);
  check(
    'an inline template in a .ts file, reported at the file\'s line',
    scanUnnamedControls(inlineSwitch.source).map((hit) => hit.line + inlineSwitch.offset),
    [5]
  );

  check(
    'projected text, the review card\'s Select all',
    unnamedTags('<mat-checkbox\n  [checked]="allSelected()"\n>\n  {{ \'import.selectAll\' | translate }}\n</mat-checkbox>'),
    []
  );
  check(
    'text projected inside an element, the goal card\'s checklist item',
    unnamedTags('<mat-checkbox [checked]="item.done">\n  <span class="item-label">{{ item.name }}</span>\n</mat-checkbox>'),
    []
  );
  check('literal text', unnamedTags('<mat-radio-button value="csv">CSV</mat-radio-button>'), []);
  check(
    'an icon beside text, the review card\'s recurring link',
    unnamedTags(
      '<mat-checkbox class="recurring-link">\n  <mat-icon aria-hidden="true">autorenew</mat-icon>\n' +
        '  {{ \'import.linkRecurring\' | translate: { rule: match.name } }}\n</mat-checkbox>'
    ),
    []
  );
  check(
    'text in both branches of an @if names the toggle in both states',
    unnamedTags('<mat-checkbox>\n  @if (name) {\n    <span>{{ name }}</span>\n  } @else {\n    {{ \'common.untitled\' | translate }}\n  }\n</mat-checkbox>'),
    []
  );
  check(
    'text in two elements hidden in turn names the toggle in every state',
    unnamedTags(
      '<mat-slide-toggle [checked]="on()">\n  <span [attr.aria-hidden]="on()">{{ \'x.off\' | translate }}</span>\n' +
        '  <span [attr.aria-hidden]="!on()">{{ \'x.on\' | translate }}</span>\n</mat-slide-toggle>'
    ),
    []
  );
  check('a literal aria-label', unnamedTags('<mat-checkbox aria-label="Choose"></mat-checkbox>'), []);
  check(
    'an interpolated aria-label',
    unnamedTags('<mat-slide-toggle aria-label="{{ \'settings.enable\' | translate }}" />'),
    []
  );
  check(
    'a bound name, the fixed row checkbox',
    unnamedTags('<mat-checkbox\n  [checked]="row.selected"\n  [aria-label]="selectLabel(row)"\n></mat-checkbox>'),
    []
  );
  check(
    'a literal aria-labelledby',
    unnamedTags('<span id="lock-label">x</span>\n<mat-slide-toggle aria-labelledby="lock-label"></mat-slide-toggle>'),
    []
  );
  check(
    'an interpolated aria-labelledby, the dashboard layout\'s switches',
    unnamedTags('<mat-slide-toggle\n  [checked]="shown"\n  aria-labelledby="dashboard-card-{{ id }}-title"\n/>'),
    []
  );
  check('a bound aria-labelledby', unnamedTags('<mat-radio-button [aria-labelledby]="labelId"></mat-radio-button>'), []);
  check(
    'a slider whose thumb carries the name',
    unnamedTags('<mat-slider>\n  <input matSliderThumb [attr.aria-label]="\'budgets.threshold\' | translate">\n</mat-slider>'),
    []
  );
  check(
    'a slider named on its host and on every thumb',
    unnamedTags(
      '<mat-slider aria-labelledby="t">\n  <input matSliderStartThumb aria-labelledby="t">\n' +
        '  <input matSliderEndThumb aria-label="To">\n</mat-slider>'
    ),
    []
  );
  check(
    'a thumb named by a literal aria-labelledby, its host named by nothing',
    unnamedTags(
      '<span id="threshold-label">x</span>\n<mat-slider discrete>\n' +
        '  <input matSliderThumb formControlName="alertThreshold" aria-labelledby="threshold-label">\n</mat-slider>'
    ),
    []
  );
  check(
    'a thumb named in each spelling that lands on it',
    ['aria-label="x"', 'aria-labelledby="t"', '[aria-label]="x"', '[aria-labelledby]="t"', '[attr.aria-label]="x"', '[attr.aria-labelledby]="t"'].map(
      (name) => unnamedTags(`<mat-slider>\n  <input matSliderThumb ${name}>\n</mat-slider>`)
    ),
    [[], [], [], [], [], []]
  );
  check(
    'a button toggle named by its text, the category manager\'s type, or by its aria-label or aria-labelledby input in each spelling',
    [
      unnamedTags(
        '<mat-button-toggle value="expense">\n  <mat-icon>trending_down</mat-icon>\n' +
          "  {{ 'common.expense' | translate }}\n</mat-button-toggle>"
      ),
      ...['aria-label="Grid"', 'aria-labelledby="t"', '[aria-label]="label()"', '[aria-labelledby]="labelId"'].map((name) =>
        unnamedTags(`<mat-button-toggle value="grid" ${name}>\n  <mat-icon>grid_view</mat-icon>\n</mat-button-toggle>`)
      ),
    ],
    [[], [], [], [], []]
  );
  check(
    'a chip written as an attribute is read as the chip it is, in each of Material\'s four spellings: unnamed by [attr.aria-label] or aria-labelledby alone, named by its aria-label input or by its text',
    ['mat-chip-option', 'mat-chip-row', 'mat-basic-chip-option', 'mat-basic-chip-row'].map((chip) => [
      unnamedTags(`<span ${chip} [attr.aria-label]="'x.star' | translate">\n  <mat-icon>star</mat-icon>\n</span>`),
      unnamedTags(`<span id="t">Star</span><div ${chip} aria-labelledby="t"><mat-icon>star</mat-icon></div>`),
      unnamedTags(`<span ${chip} [aria-label]="'x.star' | translate"><mat-icon>star</mat-icon></span>`),
      unnamedTags(`<div ${chip}>{{ name() }}</div>`),
    ]),
    ['mat-chip-option', 'mat-chip-row', 'mat-basic-chip-option', 'mat-basic-chip-row'].map((chip) => [[`1 ${chip}`], [`1 ${chip}`], [], []])
  );
  check(
    'a chip attribute is the whole attribute: a longer name, one inside another attribute\'s value, a class and a static chip\'s make no control',
    [
      '<span mat-chip-options><mat-icon>star</mat-icon></span>',
      '<span title="mat-chip-option"><mat-icon>star</mat-icon></span>',
      '<span class="mat-chip-option"><mat-icon>star</mat-icon></span>',
      '<span mat-chip><mat-icon>star</mat-icon></span>',
    ].map(unnamedTags),
    [[], [], [], []]
  );
  check(
    'an @for of chips written as attributes, each showing one bare key or named by one, is reported at each, and two such chips side by side are a pair',
    [
      itemlessLines("@for (t of tags(); track t) {\n  <span mat-chip-option>{{ 'common.tag' | translate }}</span>\n}"),
      itemlessLines("@for (t of tags(); track t) {\n  <div mat-chip-row [aria-label]=\"'common.tag' | translate\">{{ t }}</div>\n}"),
      scanSiblingLabels("<span mat-chip-option (click)=\"a()\">{{ 'x.go' | translate }}</span>\n<span mat-chip-option (click)=\"a()\">{{ 'x.go' | translate }}</span>").map(
        ({ line, tag, beside }) => `${line} ${tag} beside ${beside}`
      ),
    ],
    [[2], [2], ['1 mat-chip-option beside 2', '2 mat-chip-option beside 1']]
  );
  check(
    'a chip written as an attribute is held to its shown words by its aria-label and not by [attr.aria-label], its remove button\'s cell left out, and a hidden flag in it is a hit until it opens it',
    [
      scanLabelInName(
        [
          `<span mat-chip-row aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }}<button matChipRemove>{{ 'b.s' | translate }}</button></span>`,
          `<span mat-chip-row [attr.aria-label]="'b.y' | translate">{{ 'b.x' | translate }}</span>`,
        ].join('\n'),
        { en: { b: { x: 'Food', y: 'Remove', s: 'Clear' } } }
      ).map(({ line, tag, shown }) => `${line} ${tag} ${shown}`),
      ['', ' appOpenFlagTooltip'].map((opens) =>
        scanUnopenedFlags(`<span mat-chip-option${opens}><mat-icon matTooltip="Doubted" aria-hidden="true">error</mat-icon></span>`).map(
          ({ line, control }) => `${line} ${control}`
        )
      ),
    ],
    [['1 mat-chip-row b.x'], [['1 mat-chip-option'], []]]
  );
  check(
    'a chip named by its text, the form\'s share targets and tags, or by its aria-label input in each spelling',
    [
      unnamedTags(
        '@for (target of shareTargets(); track target.householdId) {\n' +
          '  <mat-chip-option [value]="target.householdId">{{ target.name }}</mat-chip-option>\n}'
      ),
      unnamedTags(
        '@for (tag of tags(); track tag) {\n  <mat-chip-row (removed)="removeTag(tag)">\n    {{ tag }}\n' +
          '    <button\n      matChipRemove\n      type="button"\n' +
          "      [attr.aria-label]=\"'transactions.removeTag' | translate: { tag }\"\n    >\n" +
          '      <mat-icon>cancel</mat-icon>\n    </button>\n  </mat-chip-row>\n}'
      ),
      ...['aria-label="Star"', '[aria-label]="label()"'].map((name) =>
        unnamedTags(`<mat-chip-option value="a" ${name}>\n  <mat-icon>star</mat-icon>\n</mat-chip-option>`)
      ),
    ],
    [[], [], [], []]
  );
  check(
    'a static mat-chip is no action, and neither rule reads it, by its text or by its aria-label',
    [
      unnamedTags('<mat-chip>\n  <mat-icon>star</mat-icon>\n</mat-chip>'),
      itemlessLines("@for (t of tags(); track t) {\n  <mat-chip>{{ 'common.tag' | translate }}</mat-chip>\n}"),
      itemlessLines("@for (t of tags(); track t) {\n  <mat-chip [attr.aria-label]=\"'common.tag' | translate\">{{ t }}</mat-chip>\n}"),
    ],
    [[], [], []]
  );
  check('a commented-out toggle is not a toggle', unnamedTags('<!-- <mat-checkbox></mat-checkbox> -->'), []);

  const switchRow = { file: 'src/app/x.component.html', key: 'mat-slide-toggle', count: 1, why: 'a fixture row' };
  const unnamedAt = (site, tag = 'mat-slide-toggle') => ({ site, tag, key: tag });
  const switchDrift = (sites) => ({ file: switchRow.file, key: switchRow.key, count: switchRow.count, sites });

  check(
    'a frozen switch passes, wherever an edit above it moved it',
    [
      againstFrozen([unnamedAt('src/app/x.component.html:12')], [switchRow]),
      againstFrozen([unnamedAt('src/app/x.component.html:40')], [switchRow]),
    ],
    [
      { fresh: [], drift: [] },
      { fresh: [], drift: [] },
    ]
  );
  check(
    'a second unnamed switch in the frozen file drifts the count',
    againstFrozen([unnamedAt('src/app/x.component.html:12'), unnamedAt('src/app/x.component.html:30')], [switchRow]),
    { fresh: [], drift: [switchDrift(['src/app/x.component.html:12', 'src/app/x.component.html:30'])] }
  );
  check(
    'a frozen switch named and its row left behind drifts the count',
    againstFrozen([], [switchRow]),
    { fresh: [], drift: [switchDrift([])] }
  );
  check(
    'a checkbox in the file whose switch is frozen is not frozen',
    againstFrozen([unnamedAt('src/app/x.component.html:12'), unnamedAt('src/app/x.component.html:20', 'mat-checkbox')], [switchRow]),
    { fresh: [unnamedAt('src/app/x.component.html:20', 'mat-checkbox')], drift: [] }
  );
  check(
    'every frozen unnamed-control row names its file, its tag, a count and why',
    UNNAMED_FROZEN.filter(
      (r) =>
        !/^src\/app\/.+\.(html|ts)$/.test(r.file) ||
        !/^[a-z][a-z0-9-]*$/.test(r.key ?? '') ||
        !(Number.isInteger(r.count) && r.count > 0) ||
        !r.why
    ),
    []
  );
  check(
    'no file and tag is frozen twice',
    UNNAMED_FROZEN.map((r) => `${r.file} ${r.key}`).filter((pair, i, pairs) => pairs.indexOf(pair) !== i),
    []
  );

  check(
    'the filter toggle\'s old shape: its only words are its badge\'s, inside an @if with no @else',
    scanUnnamedControls(
      '<button\n  class="filter-toggle"\n  [class.has-filters]="activeFilterCount() > 0"\n  (click)="expanded.set(!expanded())"\n>\n' +
        '  <mat-icon>tune</mat-icon>\n  @if (activeFilterCount() > 0) {\n' +
        '    <span class="filter-badge">{{ activeFilterCount() }}</span>\n  }\n</button>'
    ),
    [{ line: 1, tag: 'button', sometimes: true }]
  );
  check(
    'an @switch with no @default renders no words for any other value, however many its cases cover, by design: @default never; says they cover every one',
    unnamedTags(
      '<button mat-button (click)="next()">\n  @switch (step()) {\n    @case (\'review\') {\n' +
        "      {{ 'import.review' | translate }}\n    }\n    @case ('save') {\n      {{ 'common.save' | translate }}\n    }\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'grouped cases with no @default leave the switch incomplete, as one case does',
    unnamedTags(
      "<button mat-button>\n  @switch (step()) {\n    @case ('review')\n    @case ('save') {\n" +
        "      {{ 'common.next' | translate }}\n    }\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'an @for with no @empty renders no words for an empty list',
    unnamedTags('<button mat-stroked-button>\n  @for (tag of tags(); track tag) {\n    <span>{{ tag }}</span>\n  }\n</button>'),
    ['1 button']
  );
  check(
    'an @else if with no final @else leaves a state with no words',
    unnamedTags(
      "<button mat-button>\n  @if (saving()) {\n    {{ 'common.saving' | translate }}\n  } @else if (dirty()) {\n" +
        "    {{ 'common.save' | translate }}\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'an @else that holds only an icon names nothing in its state',
    unnamedTags(
      "<button mat-button>\n  @if (busy()) {\n    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'common.retry' | translate }}\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'an inner @if with no @else inside a complete outer one',
    unnamedTags(
      "<button mat-button>\n  @if (a()) {\n    @if (b()) {\n      {{ 'x.b' | translate }}\n    }\n  } @else {\n" +
        "    {{ 'x.c' | translate }}\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'a link and an element with a control\'s role are read too',
    unnamedTags(
      '<a [routerLink]="path">\n  @if (label) {\n    {{ label }}\n  }\n</a>\n<div role="button" tabindex="0">\n' +
        "  @if (busy) {\n    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'common.upload' | translate }}\n  }\n</div>"
    ),
    ['1 a', '6 div']
  );
  check(
    'words inside an element with a bound aria-hidden name the control only in the states that show them, in each ' +
      'spelling, bind- ones included, and the hit says a bound aria-hidden hides them',
    [
      '[attr.aria-hidden]="true"',
      '[aria-hidden]="hidden()"',
      'aria-hidden="{{ hidden() }}"',
      'bind-attr.aria-hidden="hidden()"',
      'bind-aria-hidden="hidden()"',
    ].map((hidden) => scanUnnamedControls(`<button mat-button>\n  <span ${hidden}>{{ label }}</span>\n</button>`)),
    [1, 2, 3, 4, 5].map(() => [{ line: 1, tag: 'button', sometimes: true, hiddenBound: true }])
  );
  check(
    'a hit says a bound aria-hidden hides its words only when they would name the control in every state unhidden, ' +
      'and not when a block can render none of them',
    [
      "<button>\n  @if (open()) {\n    <span [attr.aria-hidden]=\"busy()\">{{ 'x.save' | translate }}</span>\n  }\n</button>",
      "<button>\n  @if (open()) {\n    <span [attr.aria-hidden]=\"busy()\">{{ 'x.save' | translate }}</span>\n" +
        "  } @else {\n    {{ 'x.open' | translate }}\n  }\n</button>",
    ].map(scanUnnamedControls),
    [[{ line: 1, tag: 'button', sometimes: true }], [{ line: 1, tag: 'button', sometimes: true, hiddenBound: true }]]
  );
  check(
    'a bound aria-hidden around an icon alone leaves the control nameless in every state',
    scanUnnamedControls('<button mat-icon-button>\n  <span [attr.aria-hidden]="!open()">\n    <mat-icon>close</mat-icon>\n  </span>\n</button>'),
    [{ line: 1, tag: 'button', sometimes: false }]
  );
  const SHOW_MORE = "{{ 'common.showMore' | translate }}";
  const SHOW_LESS = "{{ 'common.showLess' | translate }}";
  const inTurn = (inside) => scanUnnamedControls(`<button type="button" (click)="toggle()">\n  ${inside}\n</button>`);
  check(
    'two siblings hidden in turn, on x and on !x in any spelling, name the control in every state when each holds words, ' +
      'and only sometimes when one holds an icon, when both may hide at once or when one sits inside the other',
    [
      inTurn(`<span [attr.aria-hidden]="expanded()">${SHOW_MORE}</span>\n  <span [attr.aria-hidden]="!expanded()">${SHOW_LESS}</span>`),
      inTurn(`<span [aria-hidden]="!(open())">${SHOW_MORE}</span>\n  <span aria-hidden="{{ open() }}">${SHOW_LESS}</span>`),
      inTurn(`<span [attr.aria-hidden]="busy() && ready()">${SHOW_MORE}</span>\n  <span [attr.aria-hidden]="!busy()">${SHOW_LESS}</span>`),
      inTurn(`<span bind-attr.aria-hidden="expanded()">${SHOW_MORE}</span>\n  <span bind-aria-hidden="!expanded()">${SHOW_LESS}</span>`),
      inTurn(
        `<span [attr.aria-hidden]="expanded()">${SHOW_MORE}</span>\n` +
          '  <span [attr.aria-hidden]="!expanded()"><mat-icon>expand_less</mat-icon></span>'
      ),
      inTurn(`<span [attr.aria-hidden]="expanded()">${SHOW_MORE}</span>\n  <span [attr.aria-hidden]="!shown()">${SHOW_LESS}</span>`),
      inTurn(`<span [attr.aria-hidden]="expanded()">${SHOW_MORE}<span [attr.aria-hidden]="!expanded()">${SHOW_LESS}</span></span>`),
    ],
    [[], [], [], [], ...[1, 2, 3].map(() => [{ line: 1, tag: 'button', sometimes: true, hiddenBound: true }])]
  );
  check(
    'an aria-label null while its condition is false is absent then, the camera\'s process button with its @else words gone',
    scanUnnamedControls(
      '<button mat-flat-button\n  [attr.aria-label]="processing() ? (\'import.processWithAI\' | translate) : null"\n>\n' +
        '  @if (processing()) {\n    <mat-spinner diameter="18" aria-hidden="true"></mat-spinner>\n  }\n</button>'
    ),
    [{ line: 1, tag: 'button', sometimes: true, labelAbsent: true }]
  );
  check(
    'a label that is null, undefined or empty in either branch of its ternary, bound or interpolated, is absent in that state',
    [
      '[attr.aria-label]="busy() ? (\'x.busy\' | translate) : null"',
      '[attr.aria-label]="busy() ? null : (\'x.start\' | translate)"',
      '[aria-label]="busy() ? (\'x.busy\' | translate) : undefined"',
      '[attr.aria-labelledby]="(busy() ? \'busy-label\' : \'\')"',
      'aria-label="{{ busy() ? (\'x.busy\' | translate) : \'\' }}"',
    ].map((label) => unnamedTags(`<button ${label}>\n  <mat-icon>sync</mat-icon>\n</button>`)),
    [1, 2, 3, 4, 5].map(() => ['1 button'])
  );
  check(
    'an @if on the label\'s condition renders only its later branches while the label is null, and only its first while the condition holds',
    [
      unnamedTags(
        "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (busy()) {\n    {{ 'x.busy' | translate }}\n" +
          '  } @else {\n    <mat-icon>play_arrow</mat-icon>\n  }\n</button>'
      ),
      unnamedTags(
        "<button [attr.aria-label]=\"busy() ? null : ('x.start' | translate)\">\n  @if (busy()) {\n" +
          "    <mat-spinner diameter=\"18\" aria-hidden=\"true\"></mat-spinner>\n  } @else {\n    {{ 'x.start' | translate }}\n  }\n</button>"
      ),
    ],
    [['1 button'], ['1 button']]
  );
  check(
    'an @if or an @else if on the label\'s condition or on its negation is read as Angular renders it while the label is ' +
      'null: the camera\'s process button with its words under @if (!busy()) or @else if (!busy()), or in the @else ' +
      'beside a label null on !busy(), an @else if (busy()) passed over, and neither an @if (!busy()) that holds an icon ' +
      'nor an @else if on another condition naming it',
    [
      "<button\n  [attr.aria-busy]=\"busy()\"\n  [attr.aria-label]=\"busy() ? ('import.processWithAI' | translate) : null\"\n>\n" +
        '  @if (busy()) {\n    <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>\n  }\n' +
        "  @if (!busy()) {\n    {{ 'import.processWithAI' | translate }}\n  }\n</button>",
      "<button [attr.aria-label]=\"busy() ? ('import.processWithAI' | translate) : null\">\n" +
        "  @if (busy()) { <mat-spinner aria-hidden=\"true\"></mat-spinner> } @else if (!busy()) { {{ 'import.processWithAI' | translate }} }\n</button>",
      "<button [attr.aria-label]=\"!busy() ? null : ('import.processWithAI' | translate)\">\n" +
        "  @if (busy()) { <mat-spinner aria-hidden=\"true\"></mat-spinner> } @else { {{ 'import.processWithAI' | translate }} }\n</button>",
      "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (idle()) {\n    {{ 'x.start' | translate }}\n" +
        "  } @else if (busy()) {\n    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'x.resume' | translate }}\n  }\n</button>",
      "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (!busy()) {\n    <mat-icon>play_arrow</mat-icon>\n" +
        "  } @else {\n    {{ 'x.busy' | translate }}\n  }\n</button>",
      "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (busy()) {\n    <mat-icon>sync</mat-icon>\n" +
        "  } @else if (ready()) {\n    {{ 'x.start' | translate }}\n  }\n</button>",
    ].map(unnamedTags),
    [[], [], [], [], ['1 button'], ['1 button']]
  );
  check(
    'an @if on another condition is read in every state while the label is null, and so is one on the label\'s condition ' +
      'with another conjunct beside it, whose value is not read: the header lists it',
    [
      unnamedTags(
        "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (saving()) {\n" +
          "    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'x.start' | translate }}\n  }\n</button>"
      ),
      unnamedTags(
        "<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  @if (busy() && ready()) {\n" +
          "    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'x.start' | translate }}\n  }\n</button>"
      ),
    ],
    [['1 button'], ['1 button']]
  );
  check(
    'a thumb and a group whose label is null in one state are nameless then',
    [
      unnamedTags('<mat-slider>\n  <input matSliderThumb [attr.aria-label]="ready() ? (\'x.level\' | translate) : null">\n</mat-slider>'),
      scanUnnamedGroups('<mat-radio-group [attr.aria-label]="ready() ? (\'x.pick\' | translate) : null"></mat-radio-group>'),
    ],
    [['1 mat-slider'], [{ line: 1, tag: 'mat-radio-group' }]]
  );
  check(
    'a button that holds nothing but an icon and carries no name names nothing in any state',
    scanUnnamedControls('<button mat-icon-button (click)="close()">\n  <mat-icon>close</mat-icon>\n</button>'),
    [{ line: 1, tag: 'button', sometimes: false }]
  );
  check(
    'words inside a literally hidden element, an <img> with an empty alt and an <ng-template> name nothing',
    [
      unnamedTags("<button>\n  <span aria-hidden=\"true\">{{ 'common.close' | translate }}</span>\n</button>"),
      unnamedTags('<button>\n  <img src="close.svg" alt="">\n</button>'),
      unnamedTags("<button>\n  <ng-template>{{ 'common.close' | translate }}</ng-template>\n</button>"),
    ],
    [['1 button'], ['1 button'], ['1 button']]
  );
  check(
    'an <ng-container> is no component: what it holds is read',
    unnamedTags(
      "<button mat-flat-button>\n  @if (busy()) {\n    <ng-container>\n      <mat-icon>sync</mat-icon>\n    </ng-container>\n" +
        "  } @else {\n    {{ 'common.export' | translate }}\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'an @defer is read as an @if with no @else, whatever follows it',
    unnamedTags(
      "<button>\n  @defer {\n    {{ 'x.ready' | translate }}\n  } @placeholder {\n    {{ 'x.wait' | translate }}\n  }\n</button>"
    ),
    ['1 button']
  );
  check(
    'a control inside an @if, an @for, an @empty, an @case or an @default is read there, at its own line',
    [
      scanUnnamedControls('@if (open()) {\n  <button mat-icon-button (click)="close()">\n    <mat-icon>close</mat-icon>\n  </button>\n}'),
      unnamedTags(
        '@for (row of rows(); track row.id) {\n  <button mat-icon-button>\n    <mat-icon>delete</mat-icon>\n  </button>\n' +
          '} @empty {\n  <mat-checkbox />\n}'
      ),
      unnamedTags(
        "@switch (step()) {\n  @case ('a') {\n    <mat-checkbox />\n  }\n  @default {\n" +
          '    <a [routerLink]="path"><mat-icon>home</mat-icon></a>\n  }\n}'
      ),
    ],
    [[{ line: 2, tag: 'button', sometimes: false }], ['2 button', '6 mat-checkbox'], ['3 mat-checkbox', '6 a']]
  );
  check(
    'an empty or blank aria-label or aria-labelledby names nothing, on a button, a toggle or a thumb',
    [
      unnamedTags('<button mat-icon-button aria-label="">\n  <mat-icon>close</mat-icon>\n</button>'),
      unnamedTags('<a routerLink="/" aria-labelledby=" ">\n  <mat-icon>home</mat-icon>\n</a>'),
      unnamedTags('<mat-checkbox aria-label=" "></mat-checkbox>'),
      unnamedTags('<mat-slider>\n  <input matSliderThumb aria-label="">\n</mat-slider>'),
    ],
    [['1 button'], ['1 a'], ['1 mat-checkbox'], ['1 mat-slider']]
  );
  check(
    'an exhaustive @switch, closed by @default never;, whose one case holds only an icon names nothing in that case',
    scanUnnamedControls(
      "<button mat-button>\n  @switch (step()) {\n    @case ('review') {\n      <mat-icon>search</mat-icon>\n    }\n" +
        "    @case ('save') {\n      {{ 'common.save' | translate }}\n    }\n    @default never;\n  }\n</button>"
    ),
    [{ line: 1, tag: 'button', sometimes: true }]
  );
  check(
    'a control after an exhaustive @switch is read where it stands, not as part of the switch',
    unnamedTags(
      "@switch (step()) {\n  @case ('a') {\n    <span>a</span>\n  }\n  @default never;\n}\n" +
        '<button mat-icon-button>\n  <mat-icon>close</mat-icon>\n</button>'
    ),
    ['7 button']
  );
  check(
    'an icon with a control\'s role is not named by its ligature, which MatIcon hides, as it is by an aria-label',
    [
      scanUnnamedControls('<mat-icon role="button" tabindex="0" (click)="close()">close</mat-icon>'),
      scanUnnamedControls('<mat-icon role="button" tabindex="0" aria-label="Close" (click)="close()">close</mat-icon>'),
    ],
    [[{ line: 1, tag: 'mat-icon', sometimes: false }], []]
  );
  check(
    'a control\'s role in single quotes is read as in double quotes, by this rule and by the per-item rule',
    [
      unnamedTags("<div role='button' tabindex=\"0\" (click)=\"close()\">\n  <mat-icon>close</mat-icon>\n</div>"),
      itemlessLines("@for (r of rows; track r.id) {\n  <span role='button' tabindex=\"0\">{{ 'common.remove' | translate }}</span>\n}"),
    ],
    [['1 div'], [2]]
  );
  check(
    'a title is no name here, by design: a control named by one alone fails, its tooltip out of a touch user\'s reach, literal or bound',
    unnamedTags(
      '<button mat-icon-button title="Close">\n  <mat-icon>close</mat-icon>\n</button>\n' +
        "<button mat-icon-button [title]=\"'ai.refresh' | translate\">\n  <mat-icon>refresh</mat-icon>\n</button>"
    ),
    ['1 button', '4 button']
  );
  check(
    'a name written imperatively is not read, a limit: a control its component names by a Renderer2 or setAttribute at run time hits, its template read alone',
    unnamedTags(
      inlineTemplateOf(
        "@Component({\n  selector: 'app-banner',\n  template: `\n" +
          '    <button mat-icon-button #dismiss (click)="close()">\n      <mat-icon>close</mat-icon>\n    </button>\n' +
          '    <button mat-icon-button #more [matMenuTriggerFor]="menu">\n      <mat-icon>more_vert</mat-icon>\n    </button>\n' +
          '  `,\n})\nexport class Banner implements AfterViewInit {\n  private readonly renderer = inject(Renderer2);\n' +
          "  @ViewChild('dismiss', { read: ElementRef }) dismiss!: ElementRef<HTMLButtonElement>;\n" +
          "  @ViewChild('more', { read: ElementRef }) more!: ElementRef<HTMLButtonElement>;\n" +
          '  ngAfterViewInit() {\n' +
          "    this.renderer.setAttribute(this.dismiss.nativeElement, 'aria-label', 'Dismiss');\n" +
          "    this.more.nativeElement.setAttribute('aria-label', 'More actions');\n  }\n}"
      ).source
    ),
    ['2 button', '5 button']
  );

  check(
    'an @if…@else with words in both, the transaction list\'s select toggle',
    unnamedTags(
      '<button mat-button class="select-toggle" (click)="toggleSelectMode()">\n' +
        "  <mat-icon>{{ inSelectMode() ? 'done' : 'checklist' }}</mat-icon>\n  @if (inSelectMode()) {\n" +
        "    {{ 'transactions.select.done' | translate }}\n  } @else {\n    {{ 'transactions.select.start' | translate }}\n  }\n</button>"
    ),
    []
  );
  check(
    'an @switch…@default with words in every case',
    unnamedTags(
      "<button mat-button>\n  @switch (step()) {\n    @case ('review') {\n      {{ 'import.review' | translate }}\n    }\n" +
        "    @default {\n      {{ 'common.next' | translate }}\n    }\n  }\n</button>"
    ),
    []
  );
  check(
    'grouped cases ending in @default complete the switch, and so does a bodiless @default before a case',
    ["@case ('save')\n    @default", "@default\n    @case ('save')"].map((group) =>
      unnamedTags(
        "<button mat-button>\n  @switch (step()) {\n    @case ('review') {\n      {{ 'import.review' | translate }}\n    }\n" +
          `    ${group} {\n      {{ 'common.next' | translate }}\n    }\n  }\n</button>`
      )
    ),
    [[], []]
  );
  check(
    'an exhaustive @switch, closed by @default never;, with words in every case, and one with words after it',
    [
      unnamedTags(
        "<button mat-button>\n  @switch (step()) {\n    @case ('review') {\n      {{ 'import.review' | translate }}\n    }\n" +
          "    @case ('save') {\n      {{ 'common.save' | translate }}\n    }\n    @default never;\n  }\n</button>"
      ),
      unnamedTags(
        "<button mat-button>\n  @switch (step()) {\n    @case ('review') {\n      <mat-icon>search</mat-icon>\n    }\n" +
          "    @default never;\n  }\n  {{ 'common.next' | translate }}\n</button>"
      ),
    ],
    [[], []]
  );
  check(
    'an @for…@empty with words in both',
    unnamedTags(
      "<button mat-stroked-button>\n  @for (tag of tags(); track tag) {\n    <span>{{ tag }}</span>\n  } @empty {\n" +
        "    {{ 'transactions.addTag' | translate }}\n  }\n</button>"
    ),
    []
  );
  check(
    'an @else if chain closed by an @else, with words in each',
    unnamedTags(
      "<button mat-button>\n  @if (saving()) {\n    {{ 'common.saving' | translate }}\n  } @else if (dirty()) {\n" +
        "    {{ 'common.save' | translate }}\n  } @else {\n    {{ 'common.saved' | translate }}\n  }\n</button>"
    ),
    []
  );
  check(
    'a bound aria-label names the control whatever its blocks hold, the filter toggle fixed',
    unnamedTags(
      '<button\n  class="filter-toggle"\n  [attr.aria-label]="activeFilterCount() > 0\n' +
        "    ? ('transactions.filtersToggleActive' | translate: { active: activeFilterCount() })\n" +
        "    : ('transactions.filtersToggle' | translate)\"\n  [attr.aria-expanded]=\"expanded()\"\n>\n" +
        '  <mat-icon>tune</mat-icon>\n  @if (activeFilterCount() > 0) {\n' +
        '    <span class="filter-badge" aria-hidden="true">{{ activeFilterCount() }}</span>\n  }\n</button>'
    ),
    []
  );
  check(
    'a button named by an aria-label or aria-labelledby in each spelling, its content in an @if',
    ['aria-label="x"', 'aria-labelledby="t"', '[aria-label]="x"', '[aria-labelledby]="t"', '[attr.aria-label]="x"', '[attr.aria-labelledby]="t"'].map(
      (name) => unnamedTags(`<button ${name}>\n  @if (n) {\n    {{ n }}\n  }\n</button>`)
    ),
    [[], [], [], [], [], []]
  );
  check(
    'a role-button whose branch stamps a component, the Data page\'s upload area',
    unnamedTags(
      '<div class="import-dropzone" role="button" tabindex="0" (click)="fileInput.click()">\n  @if (isImporting()) {\n' +
        "    <app-loading-spinner [message]=\"'settings.processingFile' | translate\" />\n  } @else {\n" +
        "    <mat-icon>cloud_upload</mat-icon>\n    <span class=\"dropzone-text\">{{ 'settings.uploadPrompt' | translate }}</span>\n  }\n</div>"
    ),
    []
  );
  check(
    'an <img [alt]> beside an @if that holds a spinner, the form\'s stored-receipt thumbnail',
    unnamedTags(
      '<button type="button" class="receipt-preview" (click)="openReceipt(stored)">\n' +
        "  <img\n    [src]=\"stored.url\"\n    [alt]=\"'receiptImages.imageNumber' | translate: { index: i + 1, total: 2 }\"\n  />\n" +
        '  @if (busyStoredSlot() === stored.slot) {\n    <div class="scanning-overlay">\n' +
        "      <app-loading-spinner [message]=\"'receiptImages.converting' | translate\" />\n    </div>\n  }\n</button>"
    ),
    []
  );
  check(
    'words outside every block name the control beside an @if with no @else',
    unnamedTags(
      "<button mat-button>\n  {{ 'transactions.filters' | translate }}\n  @if (count() > 0) {\n" +
        '    <span class="badge">{{ count() }}</span>\n  }\n</button>'
    ),
    []
  );
  check(
    'a nested @if complete at every level, beside an @let',
    unnamedTags(
      "<button mat-button>\n  @let n = count();\n  @if (n > 1) {\n    @if (all()) {\n      {{ 'x.all' | translate }}\n" +
        "    } @else {\n      {{ 'x.some' | translate: { n } }}\n    }\n  } @else {\n    {{ 'x.one' | translate }}\n  }\n</button>"
    ),
    []
  );
  check(
    'an icon written to be read names the control holding it, as an icon left hidden does not',
    [
      unnamedTags('<button>\n  <mat-icon role="img" aria-hidden="false" [attr.aria-label]="tip()">error</mat-icon>\n</button>'),
      unnamedTags('<button>\n  <mat-icon role="img" [attr.aria-label]="tip()">error</mat-icon>\n</button>'),
    ],
    [[], ['1 button']]
  );
  check(
    'a block around the control is not in it',
    unnamedTags("@if (canSave()) {\n  <button mat-button>{{ 'common.save' | translate }}</button>\n}"),
    []
  );
  check(
    'projected content, text a property binding writes and a template an outlet stamps each count',
    [
      unnamedTags('<button mat-button (click)="go()">\n  <ng-content />\n</button>'),
      unnamedTags('<button [textContent]="label()"></button>'),
      unnamedTags('<button>\n  <ng-container *ngTemplateOutlet="labelTemplate" />\n</button>'),
    ],
    [[], [], []]
  );
  check(
    'a child component a control holds is read as words, whatever it renders, a limit: axe\'s button-name reads the rendered name at run time',
    unnamedTags(
      '<button mat-icon-button (click)="close()">\n  <app-close-label />\n</button>\n' +
        '<a mat-button routerLink="/goals">\n  <app-badge [count]="n()"></app-badge>\n</a>'
    ),
    []
  );
  check(
    'an element under a structural *ngIf is read as rendering always, which holds because lint refuses every *ngIf and lint-guards pins it',
    unnamedTags('<button mat-button>\n  <span *ngIf="label">{{ label }}</span>\n</button>'),
    []
  );
  check(
    'an input, a select and a textarea are named by a label, not by what they hold, whatever role they carry',
    unnamedTags(
      '<input type="checkbox" role="switch">\n<select role="button">\n  @if (a) {\n    <option>A</option>\n  }\n</select>\n' +
        '<textarea role="button"></textarea>'
    ),
    []
  );
  check(
    'each spelling of a binding or an outlet that fills an element counts as words',
    ['[textContent]', '[innerText]', '[innerHTML]', '*ngTemplateOutlet', '[ngTemplateOutlet]'].map((attribute) =>
      unnamedTags(`<button>\n  <span ${attribute}="label"></span>\n</button>`)
    ),
    [[], [], [], [], []]
  );
  check(
    'each spelling of an image\'s alt counts as words',
    ['alt="Close"', '[alt]="label"', '[attr.alt]="label"'].map((attribute) =>
      unnamedTags(`<button>\n  <img src="close.svg" ${attribute}>\n</button>`)
    ),
    [[], [], []]
  );
  check(
    'words after a self-closing or a void element are the control\'s own',
    [
      unnamedTags('<button>\n  <mat-icon svgIcon="save" /> Save\n</button>'),
      unnamedTags('<button>\n  <img src="save.svg" alt="">Save\n</button>'),
    ],
    [[], []]
  );
  check(
    'an @let renders nothing and hides nothing after it',
    [
      unnamedTags('<button mat-button>\n  @let n = count();\n  {{ n }}\n</button>'),
      unnamedTags('<button mat-icon-button>\n  @let n = count();\n  <mat-icon>close</mat-icon>\n</button>'),
    ],
    [[], ['1 button']]
  );
  check(
    'words outside an element with a bound aria-hidden name the control in every state',
    unnamedTags(
      "<button mat-button>\n  <span [attr.aria-hidden]=\"!open()\">{{ 'x.more' | translate }}</span>\n" +
        "  {{ 'x.open' | translate }}\n</button>"
    ),
    []
  );
  check(
    'a bound aria-hidden on the control itself hides the control, not its words, the swipe drawer\'s Edit with its label and without',
    [
      unnamedTags(
        '<button\n  class="swipe-action"\n  [attr.aria-hidden]="!swipeOpen()"\n' +
          "  [attr.aria-label]=\"'transactions.editNamed' | translate: { description: quotedName() }\"\n>\n" +
          "  <mat-icon>edit</mat-icon>\n  <span>{{ 'common.edit' | translate }}</span>\n</button>"
      ),
      unnamedTags("<button [attr.aria-hidden]=\"!swipeOpen()\">\n  <span>{{ 'common.edit' | translate }}</span>\n</button>"),
    ],
    [[], []]
  );
  check(
    'a label null while its condition is false beside an @if on that condition whose @else holds words, the camera\'s process button and the form\'s submit button',
    [
      unnamedTags(
        '<button\n  mat-flat-button\n  color="primary"\n  (click)="processImage()"\n  [disabled]="isProcessing()"\n' +
          '  [attr.aria-busy]="isProcessing()"\n' +
          "  [attr.aria-label]=\"isProcessing() ? (imageCount() > 1 ? ('import.processMultipleWithAI' | translate) : " +
          "('import.processWithAI' | translate)) : null\"\n>\n  @if (isProcessing()) {\n" +
          '    <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>\n  } @else {\n    @if (imageCount() > 1) {\n' +
          "      {{ 'import.processMultipleWithAI' | translate }}\n    } @else {\n      {{ 'import.processWithAI' | translate }}\n" +
          '    }\n  }\n</button>'
      ),
      unnamedTags(
        '<button\n  mat-flat-button\n  color="primary"\n  type="submit"\n  [disabled]="form.invalid || isSubmitting() || !canSubmit()"\n' +
          '  [attr.aria-busy]="isSubmitting()"\n' +
          "  [attr.aria-label]=\"isSubmitting() ? (data.mode === 'add' ? ('transactions.addTransaction' | translate) : " +
          "('transactions.saveChanges' | translate)) : null\"\n  class=\"submit-button\"\n>\n  @if (isSubmitting()) {\n" +
          '    <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>\n  } @else {\n    <ng-container>\n' +
          "      <mat-icon>{{ data.mode === 'add' ? 'add' : 'save' }}</mat-icon>\n" +
          "      {{ data.mode === 'add' ? ('transactions.addTransaction' | translate) : ('transactions.saveChanges' | translate) }}\n" +
          '    </ng-container>\n  }\n</button>'
      ),
    ],
    [[], []]
  );
  check(
    'a label null while its condition holds beside an @if on that condition whose first branch holds words',
    unnamedTags(
      "<button [attr.aria-label]=\"busy() ? null : ('x.start' | translate)\">\n  <mat-icon>play_arrow</mat-icon>\n" +
        "  @if (busy()) {\n    {{ 'x.busy' | translate }}\n  }\n</button>"
    ),
    []
  );
  check(
    'the label\'s condition matches its @if in other parentheses, blanks or with an alias',
    ['((busy()))', '(busy();  as b)', '( busy()\n  )'].map((header) =>
      unnamedTags(
        "<button [attr.aria-label]=\"(busy())  ? ('x.busy' | translate) : null\">\n" +
          `  @if ${header} {\n    <mat-icon>sync</mat-icon>\n  } @else {\n    {{ 'x.start' | translate }}\n  }\n</button>`
      )
    ),
    [[], [], []]
  );
  check(
    'words outside every block name the control while its label is null, and two labels null in opposite states name it in both',
    [
      unnamedTags("<button [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\">\n  {{ 'x.start' | translate }}\n</button>"),
      unnamedTags(
        "<button\n  [attr.aria-label]=\"busy() ? ('x.busy' | translate) : null\"\n  [attr.aria-labelledby]=\"busy() ? null : 'start-label'\"\n>\n" +
          '  <mat-icon>sync</mat-icon>\n</button>'
      ),
    ],
    [[], []]
  );
  check('a commented-out button is not a button', unnamedTags('<!-- <button><mat-icon>x</mat-icon></button> -->'), []);

  check(
    'a control read through a block says so, at any depth, and one inside a block or holding none does not',
    [
      "<button mat-button>\n  @if (a()) {\n    {{ 'x.a' | translate }}\n  } @else {\n    {{ 'x.b' | translate }}\n  }\n</button>",
      "<button mat-button>\n  <span>\n    @if (a()) {\n      {{ 'x.a' | translate }}\n    } @else {\n" +
        "      {{ 'x.b' | translate }}\n    }\n  </span>\n</button>",
      "@if (canSave()) {\n  <button mat-button>{{ 'common.save' | translate }}</button>\n}",
      "<button mat-button>{{ 'common.save' | translate }}</button>",
    ].map((source) => readControls(source).map((control) => control.blocks)),
    [[true], [true], [false], [false]]
  );

  const EDIT = '<button mat-icon-button [attr.aria-label]="\'common.edit\' | translate">x</button>';
  const REFRESH = '<button mat-icon-button [attr.aria-label]="\'ai.refresh\' | translate">x</button>';
  const arranged = (insights, chart) =>
    `@for (card of arrangedCards(); track card) {\n  @switch (card) {\n` +
    `    @case ('insights') {\n      <app-summary>${insights}</app-summary>\n    }\n` +
    `    @case ('chart') {\n      <app-chart>${chart}</app-chart>\n    }\n  }\n}`;
  const CARDS = [
    ['summary', 'app-summary', `<mat-card>\n  ${REFRESH}\n  <ng-content />\n</mat-card>`],
    ['chart', 'app-chart', '<mat-card><ng-content /></mat-card>'],
  ];
  const GOAL_CARD = `<mat-card>\n  <div class="goal-actions">\n    ${EDIT}\n  </div>\n</mat-card>`;

  check(
    'a bare key in no repeat of its own template is reported only when its component is said to be repeated',
    [itemlessLines(GOAL_CARD), itemlessLines(GOAL_CARD, true)],
    [[], [3]]
  );

  const itemlessSites = (templates) =>
    scanItemlessAcross(templates.map(([key, selector, source]) => ({ key, selector, source, offset: 0 }))).hits.map(
      (hit) => hit.site
    );

  check(
    'a bare key in a card its parent stamps in a plain @for is reported at the card\'s line, through the run\'s path',
    itemlessSites([
      ['goals', 'app-goals', '@for (goal of goals(); track goal.id) {\n  <app-goal-card [goal]="goal" />\n}'],
      ['card', 'app-goal-card', GOAL_CARD],
    ]),
    ['card:3']
  );
  check(
    'the same card stamped under an @case on the @for\'s own item is held apart, through the run\'s path',
    itemlessSites([
      ['dashboard', 'app-dashboard', '@for (card of cards(); track card) {\n  @switch (card) {\n    @case (\'goal\') {\n      <app-goal-card />\n    }\n  }\n}'],
      ['card', 'app-goal-card', GOAL_CARD],
    ]),
    []
  );
  {
    const keys = repeatedKeys([['dashboard', 'app-dashboard', arranged('', '')], ...CARDS], { casesApart: true });
    check(
      'the dashboard\'s @switch on the @for\'s own item renders each card once',
      [keys, itemlessLines(CARDS[0][2], keys.includes('summary'))],
      [[], []]
    );
  }
  check(
    'an @case on the item, read in its own template, is not repeated',
    itemlessLines(`@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('insights') {\n      ${REFRESH}\n    }\n  }\n}`),
    []
  );
  check(
    'rule 4\'s default still counts the dashboard\'s cards as repeated',
    repeatedKeys([['dashboard', 'app-dashboard', arranged('', '')], ...CARDS]),
    ['chart', 'summary']
  );
  check(
    'an @switch (c.kind) on something the item holds still repeats',
    itemlessLines(`@for (c of cards(); track c.id) {\n  @switch (c.kind) {\n    @case ('insights') {\n      ${REFRESH}\n    }\n  }\n}`),
    [4]
  );
  check(
    'an @case on the item under an outer @for over rows still repeats',
    itemlessLines(
      `@for (row of rows(); track row.id) {\n  @for (card of row.cards; track card) {\n    @switch (card) {\n` +
        `      @case ('insights') {\n        ${REFRESH}\n      }\n    }\n  }\n}`
    ),
    [5]
  );
  check(
    'an @default under an @switch on the item still repeats, since every other item lands in it',
    itemlessLines(`@for (card of cards(); track card) {\n  @switch (card) {\n    @default {\n      ${REFRESH}\n    }\n  }\n}`),
    [4]
  );
  const groupOnItem = (heads, inside = REFRESH) =>
    `@for (card of cards(); track card) {\n  @switch (card) {\n    ${heads} {\n      ${inside}\n    }\n  }\n}`;
  check(
    'a group of two cases on the @for\'s own item renders on two cards, whether its heads share a line or not',
    [
      itemlessLines(groupOnItem("@case ('a') @case ('b')")),
      itemlessLines(groupOnItem("@case ('a')\n    @case ('b')")),
      repeatedKeys(
        [
          ['dashboard', 'app-dashboard', groupOnItem("@case ('a') @case ('b')", '<app-summary />')],
          ['summary', 'app-summary', `<mat-card>\n  ${REFRESH}\n</mat-card>`],
        ],
        { casesApart: true }
      ),
    ],
    [[4], [5], ['summary']]
  );
  check(
    '@case (a) @default on the item still repeats, and so does a bodiless @default before a case',
    ["@case ('a') @default", "@default @case ('a')"].map((heads) => itemlessLines(groupOnItem(heads))),
    [[4], [4]]
  );
  check(
    'a selector stamped in two cases of one lifted switch still repeats, the card menu\'s shape',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', arranged('<app-card-menu [card]="card" />', '<app-card-menu [card]="card" />')],
        ['menu', 'app-card-menu', `<button [matMenuTriggerFor]="m" [attr.aria-label]="'dashboard.cardActions' | translate: { card: card() }">x</button>`],
      ],
      { casesApart: true }
    ),
    ['menu']
  );
  const DELETE = '<button mat-icon-button [attr.aria-label]="\'common.delete\' | translate">x</button>';
  const twoCases = (first, second) =>
    `@for (card of cards(); track card) {\n  @switch (card) {\n` +
    `    @case ('a') {\n      ${first}\n    }\n    @case ('b') {\n      ${second}\n    }\n  }\n}`;
  check(
    'a bare key written in two cases of one lifted switch still repeats, as the card menu does',
    itemlessLines(twoCases(DELETE, DELETE)),
    [4, 7]
  );
  check(
    'a bare key written in only one case of a lifted switch is lifted, beside another key in the other case',
    itemlessLines(twoCases(DELETE, EDIT)),
    []
  );
  const twoSwitches = (first, second) =>
    `@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      ${first}\n    }\n  }\n` +
    `  @switch (card) {\n    @case ('b') {\n      ${second}\n    }\n  }\n}`;
  check(
    'a bare key one case of each of two switches on the @for\'s own item writes still repeats, as two cases of one switch do',
    itemlessLines(twoSwitches(DELETE, DELETE)),
    [4, 9]
  );
  check(
    'a selector one case of each of two switches on the @for\'s own item stamps still repeats',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', twoSwitches('<app-card-menu />', '<app-card-menu />')],
        ['menu', 'app-card-menu', `<button [matMenuTriggerFor]="m" [attr.aria-label]="'dashboard.cardActions' | translate: { card: card() }">x</button>`],
      ],
      { casesApart: true }
    ),
    ['menu']
  );
  const nestedCases = (inside, outer = "@case ('a')") =>
    `@for (card of cards(); track card) {\n  @switch (card) {\n    ${outer} {\n      @switch (card) {\n` +
    `        @case ('a') {\n          ${inside}\n        }\n      }\n    }\n  }\n}`;
  check(
    'a bare key under two cases nested on the @for\'s own item renders once, its innermost case counted alone, an outer ' +
      'group of two cases around it too',
    [
      itemlessLines(nestedCases(DELETE)),
      itemlessSites([
        ['dashboard', 'app-dashboard', nestedCases('<app-a />')],
        ['a', 'app-a', `<mat-card>\n  ${DELETE}\n</mat-card>`],
      ]),
      itemlessLines(nestedCases(DELETE, "@case ('a') @case ('b')")),
    ],
    [[], [], []]
  );

  const RETRY = '<button mat-icon-button [attr.aria-label]="\'common.retry\' | translate">x</button>';
  check(
    'a component every case reaches only through the card it stamps still repeats',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
        ['a', 'app-a', '<mat-card><app-shared /></mat-card>'],
        ['b', 'app-b', '<mat-card><div><app-shared /></div></mat-card>'],
        ['shared', 'app-shared', RETRY],
      ],
      { casesApart: true }
    ),
    ['shared']
  );
  check(
    'a component one case writes and another reaches through its card still repeats',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', twoCases('<app-shared />', '<app-b />')],
        ['b', 'app-b', '<mat-card><app-shared /></mat-card>'],
        ['shared', 'app-shared', RETRY],
      ],
      { casesApart: true }
    ),
    ['shared']
  );
  check(
    'the empty state two of the dashboard\'s cards stamp is repeated, two levels down too',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', arranged('', '')],
        ['summary', 'app-summary', '<mat-card>\n  @if (empty) {\n    <app-empty-state />\n  }\n</mat-card>'],
        ['chart', 'app-chart', '<mat-card><app-chart-body /></mat-card>'],
        ['body', 'app-chart-body', '<app-empty-state />'],
        ['empty', 'app-empty-state', '<button mat-button>{{ actionLabel }}</button>'],
      ],
      { casesApart: true }
    ),
    ['empty']
  );
  check(
    'a component that stamps itself is read to an end, and still repeats when two cases reach it',
    repeatedKeys(
      [
        ['dashboard', 'app-dashboard', twoCases('<app-tree />', '<app-b />')],
        ['b', 'app-b', '<mat-card><app-tree /></mat-card>'],
        ['tree', 'app-tree', '@if (kids) {<app-tree />}'],
      ],
      { casesApart: true }
    ),
    ['tree']
  );
  const stampEachOther = [
    ['a', 'app-a', '<div><app-b /><app-x /></div>'],
    ['b', 'app-b', '@if (open) {<app-a />}'],
    ['x', 'app-x', RETRY],
  ];
  check(
    'components that stamp each other reach the same whichever case reads them first',
    [
      itemlessSites([
        ['dashboard', 'app-dashboard', twoCases(`${RETRY}<app-a />`, '<app-b />')],
        ...stampEachOther,
      ]),
      itemlessSites([
        ['dashboard', 'app-dashboard', twoCases('<app-b />', `${RETRY}<app-a />`)],
        ...stampEachOther,
      ]),
    ],
    [
      ['dashboard:4', 'x:1'],
      ['dashboard:7', 'x:1'],
    ]
  );
  check(
    'a bare key every case reaches only through the card it stamps is reported at each card\'s line, through the run\'s path',
    itemlessSites([
      ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
      ['a', 'app-a', `<mat-card>\n  ${RETRY}\n</mat-card>`],
      ['b', 'app-b', `<mat-card>\n  ${RETRY}\n</mat-card>`],
    ]),
    ['a:2', 'b:2']
  );
  check(
    'a bare key one case writes and another reaches through its card is reported at both, and the page\'s own copy is not',
    itemlessSites([
      ['dashboard', 'app-dashboard', `${RETRY}\n` + twoCases(RETRY, '<app-b />')],
      ['b', 'app-b', `<mat-card>\n  ${RETRY}\n</mat-card>`],
    ]),
    ['dashboard:5', 'b:2']
  );
  check(
    'a bare key two levels below one case and written in another is reported at both',
    itemlessSites([
      ['dashboard', 'app-dashboard', twoCases('<app-a />', RETRY)],
      ['a', 'app-a', '<mat-card><app-inner /></mat-card>'],
      ['inner', 'app-inner', `<div>\n  ${RETRY}\n</div>`],
    ]),
    ['dashboard:7', 'inner:2']
  );
  check(
    'a component and a key only one case reaches stay lifted, however deep',
    [
      repeatedKeys(
        [
          ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
          ['a', 'app-a', '<mat-card><app-shared /></mat-card>'],
          ['b', 'app-b', `<mat-card>${EDIT}</mat-card>`],
          ['shared', 'app-shared', RETRY],
        ],
        { casesApart: true }
      ),
      itemlessSites([
        ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
        ['a', 'app-a', '<mat-card><app-shared /></mat-card>'],
        ['b', 'app-b', `<mat-card>${EDIT}</mat-card>`],
        ['shared', 'app-shared', RETRY],
      ]),
    ],
    [[], []]
  );

  check(
    'a repeated button named by one bare visible key is reported at its opening tag, the import history\'s View',
    scanItemlessLabels(
      '@for (item of history(); track item.id) {\n  <button\n    mat-button\n    (click)="open(item)"\n  >\n' +
        "    <mat-icon>open_in_new</mat-icon>\n    {{ 'import.viewTransaction' | translate }}\n  </button>\n}"
    ),
    [{ line: 2, tag: 'button', key: 'import.viewTransaction', via: 'text' }]
  );
  check(
    'an exhaustive @default never; is block syntax, not text, beside a bare key',
    itemlessLines(
      "@for (t of rows; track t.id) {\n  <button mat-button>\n    @switch (t.kind) {\n      @case ('a') {\n" +
        "        <mat-icon>edit</mat-icon>\n      }\n      @default never;\n    }\n    {{ 'common.edit' | translate }}\n  </button>\n}"
    ),
    [2]
  );
  check(
    'text a child element holds is the control\'s, the swipe drawer\'s Edit',
    itemlessLines(
      "@for (t of rows; track t.id) {\n  <button class=\"swipe-action\">\n    <mat-icon>edit</mat-icon>\n" +
        "    <span>{{ 'common.edit' | translate }}</span>\n  </button>\n}"
    ),
    [2]
  );
  check(
    'an icon\'s ligature and a literally hidden child are not text',
    itemlessLines(
      '@for (c of cards; track c.id) {\n  <button>\n    <mat-icon>{{ c.icon }}</mat-icon>\n' +
        "    <span aria-hidden=\"true\">{{ c.emoji }}</span>\n    {{ 'common.open' | translate }}\n  </button>\n}"
    ),
    [2]
  );
  check(
    'a bare ternary in the text, the insight card\'s show and hide toggle',
    scanItemlessLabels(
      '@for (c of cards(); track c.id) {\n  <button (click)="toggle(c)" [attr.aria-expanded]="c.open">\n' +
        "    <mat-icon>{{ c.open ? 'expand_less' : 'expand_more' }}</mat-icon>\n    <span>\n" +
        "      {{ (c.open ? 'insights.hideTransactions' : 'insights.showTransactions') | translate }}\n    </span>\n  </button>\n}"
    ),
    [{ line: 2, tag: 'button', key: 'insights.hideTransactions : insights.showTransactions', via: 'text' }]
  );
  check(
    'a repeated toggle named by one bare visible key is reported at its opening tag, each of the three',
    ['mat-checkbox', 'mat-slide-toggle', 'mat-radio-button'].map((toggle) =>
      scanItemlessLabels(
        `@for (r of rules; track r.id) {\n  <${toggle} [checked]="r.on" (change)="flip(r)">\n` +
          `    {{ 'common.enabled' | translate }}\n  </${toggle}>\n}`
      )
    ),
    ['mat-checkbox', 'mat-slide-toggle', 'mat-radio-button'].map((toggle) => [
      { line: 2, tag: toggle, key: 'common.enabled', via: 'text' },
    ])
  );
  check(
    'an @for of button toggles, chip options or chip rows, each showing one bare key, is reported at each opening tag',
    ['mat-button-toggle', 'mat-chip-option', 'mat-chip-row'].map((tag) =>
      scanItemlessLabels(`@for (o of options(); track o) {\n  <${tag} [value]="o">{{ 'common.option' | translate }}</${tag}>\n}`)
    ),
    ['mat-button-toggle', 'mat-chip-option', 'mat-chip-row'].map((tag) => [
      { line: 2, tag, key: 'common.option', via: 'text' },
    ])
  );
  check(
    'an @for of chips in Material\'s mat-basic- spelling, each showing one bare key or named by one, is reported at each',
    ['mat-basic-chip-option', 'mat-basic-chip-row'].flatMap((tag) => [
      scanItemlessLabels(`@for (o of options(); track o) {\n  <${tag} [value]="o">{{ 'common.option' | translate }}</${tag}>\n}`),
      scanItemlessLabels(
        `@for (o of options(); track o) {\n  <${tag} [value]="o" [aria-label]="'common.option' | translate">\n    <mat-icon>star</mat-icon>\n  </${tag}>\n}`
      ),
    ]),
    ['mat-basic-chip-option', 'mat-basic-chip-row'].flatMap((tag) => [
      [{ line: 2, tag, key: 'common.option', via: 'text' }],
      [{ line: 2, tag, key: 'common.option', via: 'label' }],
    ])
  );
  check(
    'a link and an element with a control\'s role are read by their text too',
    itemlessLines(
      "@for (r of rows; track r.id) {\n  <a [routerLink]=\"r.path\">{{ 'common.open' | translate }}</a>\n" +
        "  <span role=\"button\" tabindex=\"0\">{{ 'common.remove' | translate }}</span>\n}"
    ),
    [2, 3]
  );
  check(
    'two bare keys side by side',
    scanItemlessLabels(
      "@for (r of rows; track r.id) {\n  <button mat-button>{{ 'transactions.loadMoreError' | translate }} {{ 'common.retry' | translate }}</button>\n}"
    ),
    [{ line: 2, tag: 'button', key: 'transactions.loadMoreError : common.retry', via: 'text' }]
  );
  check(
    'a bare key beside literal words',
    itemlessLines("@for (r of rows; track r.id) {\n  <button mat-button>\n    {{ 'common.retry' | translate }} now\n  </button>\n}"),
    [2]
  );
  check(
    'bare keys in an @if and its @else',
    scanItemlessLabels(
      "@for (r of rows; track r.id) {\n  <button mat-flat-button>\n    @if (sending()) {\n      {{ 'about.feedback.sending' | translate }}\n" +
        "    } @else {\n      {{ 'about.feedback.send' | translate }}\n    }\n  </button>\n}"
    ),
    [{ line: 2, tag: 'button', key: 'about.feedback.sending : about.feedback.send', via: 'text' }]
  );
  check(
    'one bare key in an @if and its @else, or twice side by side, is reported once',
    [
      "@if (r.busy) {\n      {{ 'common.retry' | translate }}\n    } @else {\n      {{ 'common.retry' | translate }}\n    }",
      "{{ 'common.retry' | translate }} {{ 'common.retry' | translate }}",
    ].map((text) => scanItemlessLabels(`@for (r of rows; track r.id) {\n  <button mat-button>\n    ${text}\n  </button>\n}`)),
    [
      [{ line: 2, tag: 'button', key: 'common.retry', via: 'text' }],
      [{ line: 2, tag: 'button', key: 'common.retry', via: 'text' }],
    ]
  );
  check(
    'a bare key beside an <img> with a literal or bare-key alt',
    ['alt="Logo"', 'alt="{{ \'app.logo\' | translate }}"', '[alt]="\'app.logo\' | translate"', '[attr.alt]="(\'app.logo\' | translate)"'].map(
      (alt) =>
        itemlessLines(`@for (r of rows; track r.id) {\n  <button>\n    <img ${alt} src="x.png">\n    {{ 'common.open' | translate }}\n  </button>\n}`)
    ),
    [[2], [2], [2], [2]]
  );
  check(
    'a repeated control whose aria-label is null in one state is read by its text, which names it there',
    scanItemlessLabels(
      '@for (r of rows; track r.id) {\n' +
        "  <button [attr.aria-label]=\"r.busy ? ('x.saving' | translate: { name: r.name }) : null\">{{ 'common.save' | translate }}</button>\n}"
    ),
    [{ line: 2, tag: 'button', key: 'common.save', via: 'text' }]
  );
  check(
    'a literal aria-describedby exempts nothing, and points every copy at one element',
    itemlessLines(
      "@for (r of rows; track r.id) {\n  <button aria-describedby=\"row-hint\">{{ 'common.remove' | translate }}</button>\n}\n" +
        '<p id="row-hint">x</p>'
    ),
    [2]
  );
  check(
    'a bound aria-describedby exempts nothing, the household\'s Remove as it stood and the [aria-describedby] spelling: ' +
      'a description is read after the name, after a pause or not at all',
    [
      itemlessLines(
        '@for (view of members(); track view.uid) {\n  <span [id]="view.nameId">{{ view.name }}</span>\n' +
          "  <button mat-stroked-button [attr.aria-describedby]=\"view.nameId\">\n    {{ 'household.members.remove' | translate }}\n  </button>\n}"
      ),
      itemlessLines("@for (r of rows; track r.id) {\n  <button [aria-describedby]=\"r.hintId\">{{ 'common.remove' | translate }}</button>\n}"),
    ],
    [[3], [2]]
  );
  check(
    'an interpolated literal aria-describedby exempts nothing, though each copy points at its own element',
    itemlessLines("@for (r of rows; track r.id) {\n  <button aria-describedby=\"{{ r.hintId }}\">{{ 'common.remove' | translate }}</button>\n}"),
    [2]
  );
  check(
    'a bound aria-describedby that reads a constant exempts nothing, and points every copy at one element',
    itemlessLines("@for (r of rows; track r.id) {\n  <button [attr.aria-describedby]=\"hintId\">{{ 'common.remove' | translate }}</button>\n}"),
    [2]
  );
  const CONTRIBUTE =
    "<button mat-stroked-button (click)=\"contribute.emit()\">\n      <mat-icon>add</mat-icon>\n" +
    "      {{ 'goal.contribute' | translate }}\n    </button>";
  check(
    'a text-named button in a card its parent stamps per item is reported at the card\'s line, the goal card\'s shape',
    itemlessSites([
      ['goals', 'app-goals', '@for (goal of goals(); track goal.id) {\n  <app-goal-card [goal]="goal" />\n}'],
      ['card', 'app-goal-card', `<mat-card>\n  <mat-card-actions>\n    ${CONTRIBUTE}\n  </mat-card-actions>\n</mat-card>`],
    ]),
    ['card:3']
  );
  const VIEW_ALL = (route) =>
    `<a routerLink="${route}" class="view-all-link">\n    {{ 'dashboard.viewAll' | translate }}\n` +
    '    <mat-icon>chevron_right</mat-icon>\n  </a>';
  check(
    'one bare visible key two cases of a held-apart switch reach is reported in each card, the dashboard\'s View All',
    itemlessSites([
      ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
      ['a', 'app-a', `<mat-card>\n  ${VIEW_ALL('/transactions')}\n</mat-card>`],
      ['b', 'app-b', `<mat-card>\n  ${VIEW_ALL('/budgets')}\n</mat-card>`],
    ]),
    ['a:2', 'b:2']
  );
  check(
    'a key one case shows as text and another gives as a label is one name twice',
    itemlessSites([
      ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
      ['a', 'app-a', "<mat-card>\n  <button>{{ 'common.retry' | translate }}</button>\n</mat-card>"],
      ['b', 'app-b', `<mat-card>\n  ${RETRY}\n</mat-card>`],
    ]),
    ['a:2', 'b:2']
  );
  const RETRY_TEXT = "<button mat-button>{{ 'common.retry' | translate }}</button>";
  check(
    'a text-named control written in two cases of one lifted switch still repeats, as a label-named one does',
    itemlessLines(twoCases(RETRY_TEXT, RETRY_TEXT)),
    [4, 7]
  );
  check(
    'a text-named pair across two switches on the @for\'s own item still repeats, one in a case of each',
    itemlessLines(
      twoSwitches("<button mat-button>{{ 'common.close' | translate }}</button>", "<button mat-button>{{ 'common.close' | translate }}</button>")
    ),
    [4, 9]
  );
  check(
    'one bare key cases of two switches on the @for\'s own item reach through their cards is reported in each card, through the run\'s path',
    itemlessSites([
      ['dashboard', 'app-dashboard', twoSwitches('<app-a />', '<app-b />')],
      ['a', 'app-a', `<mat-card>\n  ${RETRY}\n</mat-card>`],
      ['b', 'app-b', `<mat-card>\n  ${RETRY_TEXT}\n</mat-card>`],
    ]),
    ['a:2', 'b:2']
  );
  const RETRY_OR_LABEL = "<button [attr.aria-label]=\"(failed ? 'common.retry' : 'common.refresh') | translate\">x</button>";
  const RETRY_OR_TEXT = "<button mat-button>{{ (failed ? 'common.retry' : 'common.refresh') | translate }}</button>";
  check(
    'a key one case gives plain and another holds in a ternary still repeats, by label and by text',
    [itemlessLines(twoCases(RETRY, RETRY_OR_LABEL)), itemlessLines(twoCases(RETRY_TEXT, RETRY_OR_TEXT))],
    [
      [4, 7],
      [4, 7],
    ]
  );
  check(
    'a key one card gives plain and another holds in a ternary is reported in each card, by label and by text, through the run\'s path',
    [
      [RETRY, RETRY_OR_LABEL],
      [RETRY_TEXT, RETRY_OR_TEXT],
    ].map(([plain, ternary]) =>
      itemlessSites([
        ['dashboard', 'app-dashboard', twoCases('<app-a />', '<app-b />')],
        ['a', 'app-a', `<mat-card>\n  ${plain}\n</mat-card>`],
        ['b', 'app-b', `<mat-card>\n  ${ternary}\n</mat-card>`],
      ])
    ),
    [
      ['a:2', 'b:2'],
      ['a:2', 'b:2'],
    ]
  );

  check(
    'a key whose slot is a count passes, in its text or its label, by design: what fills a slot is the component spec\'s to read',
    [
      itemlessLines(
        '@for (item of history(); track item.id) {\n  <button mat-button [matMenuTriggerFor]="m">\n' +
          "    {{ 'import.viewTransactions' | translate: { count: item.ids.length } }}\n  </button>\n}"
      ),
      itemlessLines(
        "@for (item of history(); track item.id) {\n  <button [attr.aria-label]=\"'import.viewTransactions' | translate: { count: item.ids.length }\">x</button>\n}"
      ),
    ],
    [[], []]
  );
  check(
    'a bare key beside the item\'s own value, an interpolation that is no bare key, is not bare: a Remove that says its file',
    itemlessLines("@for (f of files; track f) {\n  <button mat-button>{{ 'common.remove' | translate }} {{ f.name }}</button>\n}"),
    []
  );
  check(
    'a bare key beside a key with parameters is not bare, and literal words with no key are no key',
    [
      "<button mat-button>{{ 'common.remove' | translate }} {{ 'import.photoNumber' | translate: { n: i + 1 } }}</button>",
      '<button mat-button>Remove</button>',
    ].map((button) => itemlessLines(`@for (f of files; track f; let i = $index) {\n  ${button}\n}`)),
    [[], []]
  );
  check(
    'a bare key beside an <img> whose alt reads the item is not read as bare, in each spelling of the alt',
    ['alt="{{ r.name }}"', '[alt]="r.name"', '[attr.alt]="r.name"'].map((alt) =>
      itemlessLines(
        `@for (r of rows; track r.id) {\n  <button>\n    <img ${alt} src="x.png">\n` +
          "    {{ 'common.open' | translate }}\n  </button>\n}"
      )
    ),
    [[], [], []]
  );
  check(
    'a bare key beside a component is not read as bare, self-closing, with an empty body or projected',
    [
      '<app-avatar [user]="r" />',
      '<app-avatar [user]="r"></app-avatar>',
      '<span><app-avatar [user]="r" /></span>',
      '<ng-content />',
    ].map((beside) =>
      itemlessLines(
        `@for (r of rows; track r.id) {\n  <button>\n    ${beside}\n    {{ 'common.open' | translate }}\n  </button>\n}`
      )
    ),
    [[], [], [], []]
  );
  check(
    'a bare key beside an element a binding or a template outlet fills is not read as bare, in each spelling, beside a ' +
      'second key or literal words, and a mat-icon one fills adds nothing, since MatIcon hides it',
    [
      '<span [textContent]="r.name"></span>',
      '<span [innerText]="r.name"></span>',
      '<span [innerHTML]="r.note"></span>',
      '<ng-container *ngTemplateOutlet="nameTpl; context: { $implicit: r }"></ng-container>',
      '<ng-container [ngTemplateOutlet]="nameTpl" [ngTemplateOutletContext]="{ $implicit: r }" />',
      "<span [textContent]=\"r.name\"></span> {{ 'a.row' | translate }}",
      'Edit <ng-container *ngTemplateOutlet="nameTpl; context: { $implicit: r }"></ng-container>',
      '<mat-icon [textContent]="r.icon"></mat-icon>',
    ].map((beside) =>
      itemlessLines(
        `@for (r of rows; track r.id) {\n  <button>\n    {{ 'common.open' | translate }} ${beside}\n  </button>\n}`
      )
    ),
    [[], [], [], [], [], [], [], [2]]
  );
  check(
    'a bound aria-label names the control whatever its text says, the goal card fixed',
    itemlessLines(
      '@for (goal of goals(); track goal.id) {\n  <button\n    mat-button\n' +
        "    [attr.aria-label]=\"'goal.viewTransactionsNamed' | translate: { name: goal.name }\"\n  >\n" +
        "    {{ 'goal.viewTransactions' | translate }}\n  </button>\n}"
    ),
    []
  );
  check(
    'a literal aria-label or an aria-labelledby names the control instead of its text',
    [
      itemlessLines("@for (r of rows; track r.id) {\n  <button aria-label=\"Open {{ r.name }}\">{{ 'common.open' | translate }}</button>\n}"),
      itemlessLines(
        '@for (r of rows; track r.id) {\n  <span [id]="r.id">{{ r.name }}</span>\n' +
          "  <button [attr.aria-labelledby]=\"r.id\">{{ 'common.open' | translate }}</button>\n}"
      ),
    ],
    [[], []]
  );
  const MENU_OF = (inside) =>
    '@for (c of list; track c.id) {\n' +
    "  <button [matMenuTriggerFor]=\"m\" [attr.aria-label]=\"'common.moreActionsFor' | translate: { description: c.name }\">x</button>\n" +
    `  <mat-menu #m="matMenu">\n    ${inside}\n  </mat-menu>\n}`;
  check(
    'a text-named item inside a <mat-menu> is exempt, its trigger naming the row',
    itemlessLines(
      MENU_OF("<button mat-menu-item (click)=\"edit(c)\">\n      <mat-icon>edit</mat-icon>\n      {{ 'common.edit' | translate }}\n    </button>")
    ),
    []
  );
  check(
    'a text-named button in the @empty branch, which renders once',
    itemlessLines(
      "@for (f of files; track f) {\n  <span>{{ f.name }}</span>\n} @empty {\n  <button mat-button>{{ 'import.browse' | translate }}</button>\n}"
    ),
    []
  );
  check(
    'a text-named button rendered once, a page\'s own',
    itemlessLines("<div class=\"toolbar\">\n  <button mat-button>{{ 'common.refresh' | translate }}</button>\n</div>"),
    []
  );
  check(
    'text after a control has closed is not its text',
    itemlessLines(
      "@for (r of rows; track r.id) {\n  <button [attr.aria-pressed]=\"r.on\"><mat-icon>close</mat-icon></button>\n  {{ 'common.close' | translate }}\n}"
    ),
    []
  );
  check(
    'a select\'s options are not its name',
    itemlessLines(
      "@for (r of rows; track r.id) {\n  <select [(ngModel)]=\"r.kind\">\n    <option value=\"a\">{{ 'common.yes' | translate }}</option>\n  </select>\n}"
    ),
    []
  );
  check(
    'a commented-out text-named button is not a button',
    itemlessLines("<!-- @for (r of rows; track r.id) { <button>{{ 'common.open' | translate }}</button> } -->"),
    []
  );

  check(
    'an <img> with an empty alt, a hidden <img> or component, and an icon add nothing beside a bare key',
    [
      '<img alt="" src="x.png">',
      '<img [alt]="r.name" aria-hidden="true" src="x.png">',
      '<app-avatar aria-hidden="true" [user]="r" />',
      '<span aria-hidden="true"><app-avatar [user]="r" /></span>',
      '<ng-container></ng-container>',
      '<mat-icon>person</mat-icon>',
    ].map((beside) =>
      itemlessLines(
        `@for (r of rows; track r.id) {\n  <button>\n    ${beside}\n    {{ 'common.open' | translate }}\n  </button>\n}`
      )
    ),
    [[2], [2], [2], [2], [2], [2]]
  );
  check(
    'an <img> or a component after the control has closed is not beside its text',
    itemlessLines(
      "@for (r of rows; track r.id) {\n  <button>{{ 'common.open' | translate }}</button>\n  <img [alt]=\"r.name\" src=\"x.png\">\n" +
        '  <app-avatar [user]="r" />\n}'
    ),
    [2]
  );
  check(
    'a label-named item inside a <mat-menu> is still read',
    scanItemlessLabels(MENU_OF("<button mat-menu-item [attr.aria-label]=\"'common.edit' | translate\">x</button>")),
    [{ line: 4, tag: 'button', key: 'common.edit', via: 'label' }]
  );
  const MENU_REPEATING = (inside) =>
    "<button [matMenuTriggerFor]=\"m\" [attr.aria-label]=\"'account.switchAccount' | translate\">x</button>\n" +
    `<mat-menu #m="matMenu">\n  @for (a of accounts(); track a.id) {\n    ${inside}\n  }\n</mat-menu>`;
  check(
    'a text-named item a repeat inside the <mat-menu> stamps is read, as its label-named twin is',
    [
      scanItemlessLabels(MENU_REPEATING("<button mat-menu-item (click)=\"pick(a)\">{{ 'common.select' | translate }}</button>")),
      scanItemlessLabels(MENU_REPEATING("<button mat-menu-item [attr.aria-label]=\"'common.select' | translate\">x</button>")),
      itemlessLines(
        "<mat-menu #m=\"matMenu\">\n  <button mat-menu-item *ngFor=\"let a of accounts\">{{ 'common.select' | translate }}</button>\n</mat-menu>"
      ),
      itemlessLines(
        "@for (r of rows; track r.id) {\n  <mat-menu #m=\"matMenu\">\n    @for (a of r.accounts; track a.id) {\n" +
          "      <button mat-menu-item>{{ 'common.select' | translate }}</button>\n    }\n  </mat-menu>\n}"
      ),
    ],
    [
      [{ line: 4, tag: 'button', key: 'common.select', via: 'text' }],
      [{ line: 4, tag: 'button', key: 'common.select', via: 'label' }],
      [2],
      [4],
    ]
  );
  check(
    'a repeat inside the <mat-menu> that does not hold the item leaves it exempt',
    itemlessLines(
      "@for (c of list; track c.id) {\n  <mat-menu #m=\"matMenu\">\n    <button mat-menu-item>{{ 'common.edit' | translate }}</button>\n" +
        '    @for (t of c.tags; track t) {\n      <span>{{ t }}</span>\n    }\n  </mat-menu>\n}'
    ),
    []
  );
  check(
    'the menu\'s exemption ends where the menu closes',
    itemlessLines(
      "@for (c of list; track c.id) {\n  <mat-menu #m=\"matMenu\">\n    <button mat-menu-item>{{ 'common.edit' | translate }}</button>\n" +
        "  </mat-menu>\n  <button mat-button>{{ 'common.delete' | translate }}</button>\n}"
    ),
    [5]
  );
  const GOAL_CARD_TEMPLATE = join(SOURCE_DIR, 'features/budgets/goals/goal-progress-card/goal-progress-card.component.html');
  check(
    'the text hint\'s model is a binding the goal card carries; if it left the goal card, update ITEMLESS_TEXT_MODEL',
    existsSync(GOAL_CARD_TEMPLATE) &&
      readFileSync(GOAL_CARD_TEMPLATE, 'utf8').includes(`[attr.aria-label]="${ITEMLESS_TEXT_MODEL}"`),
    true
  );
  check(
    'the text hint keeps the visible words, adds the item and quotes its model',
    [itemlessTextHint().startsWith('keep the visible words, add the item'), itemlessTextHint().includes(ITEMLESS_TEXT_MODEL)],
    [true, true]
  );

  const armsBy = (source, options = {}) => {
    const seen = {};
    walkTemplate(source, ({ name, arms }) => (seen[name] = arms), options);
    return seen;
  };
  const CHAIN = '@if (a) {\n  <i></i>\n} @else if (b) {\n  <b></b>\n} @else {\n  <u></u>\n}';
  check(
    'the arms of one @if, @else if and @else share their chain, the @if\'s, and differ from each other',
    (() => {
      const { i, b, u } = armsBy(CHAIN);
      const ifAt = CHAIN.indexOf('@if');
      return [
        [i, b, u].map((arms) => arms.length),
        [i, b, u].every((arms) => arms[0]?.chainAt === ifAt),
        new Set([i, b, u].map((arms) => arms[0]?.armAt)).size,
        i[0]?.armAt === ifAt,
      ];
    })(),
    [[1, 1, 1], true, 3, true]
  );
  const SWITCH = "@switch (mode()) {\n  @case ('a') {\n    <i></i>\n  }\n  @default {\n    <b></b>\n  }\n}";
  check(
    'the @case and @default of a switch share their chain, the @switch\'s, and differ from each other',
    (() => {
      const { i, b } = armsBy(SWITCH);
      const switchAt = SWITCH.indexOf('@switch');
      return [i.length, b.length, i[0]?.chainAt === switchAt, b[0]?.chainAt === switchAt, i[0]?.armAt !== b[0]?.armAt];
    })(),
    [1, 1, true, true, true]
  );
  check(
    'an element outside every block, and one under a @for, has no arms',
    (() => {
      const { i, b } = armsBy('<i></i>\n@for (r of rows; track r) {\n  <b></b>\n}');
      return [i, b];
    })(),
    [[], []]
  );
  check(
    'the cases of a switch on the @for\'s own item are no arms, held apart or not: each item renders its own',
    [true, false].map((casesApart) =>
      armsBy("@for (c of cards; track c) {\n  @switch (c) {\n    @case ('a') {\n      <i></i>\n    }\n  }\n}", { casesApart }).i
    ),
    [[], []]
  );
  check(
    'nested blocks give the arms outermost first',
    (() => {
      const source = '@if (a) {\n  @if (b) {\n    <i></i>\n  }\n}';
      const { i } = armsBy(source);
      return i.map(({ chainAt }) => chainAt);
    })(),
    [0, '@if (a) {\n  '.length]
  );
  check(
    'an @if\'s arm carries its condition, alias and parentheses taken off, and an @else\'s and an @if\'s inside a repeat or an ng-template carry none',
    (() => {
      const { i, b, u, s } = armsBy(
        '@if ((!m()); as v) {\n  <i></i>\n} @else {\n  <b></b>\n}\n@for (r of rows; track r) {\n  @if (!r.open) {\n    <u></u>\n  }\n}\n' +
          '<ng-template #row let-open>\n  @if (!open) {\n    <s></s>\n  }\n</ng-template>'
      );
      return [i, b, u, s].map((arms) => arms.map(({ condition }) => condition));
    })(),
    [['!m()'], [undefined], [undefined], [undefined]]
  );
  const STEPPED =
    '<mat-stepper>\n  <mat-step>\n    <ng-template matStepLabel><b></b></ng-template>\n    <i></i>\n  </mat-step>\n' +
    '  <mat-step>\n    <u></u>\n  </mat-step>\n</mat-stepper>';
  const TABBED = STEPPED.replaceAll('mat-stepper>', 'mat-tab-group>').replaceAll('mat-step>', 'mat-tab>').replace('matStepLabel', 'mat-tab-label');
  check(
    'a mat-step is an arm of the stepper around it and a mat-tab of the tab group around it, the step\'s or tab\'s own tag naming the arm; the stepper and the group take none, nor what a step\'s matStepLabel or a tab\'s mat-tab-label template holds',
    (() => {
      const seen = [STEPPED, TABBED].map((source) => armsBy(source));
      return seen.map((by) => [by['mat-stepper'] ?? by['mat-tab-group'], by.b, by.i, by.u].map((arms) => arms.map(({ chainAt, armAt }) => [chainAt, armAt])));
    })(),
    [[STEPPED, '<mat-step>'], [TABBED, '<mat-tab>']].map(([source, tag]) => [[], [], [[0, source.indexOf(tag)]], [[0, source.lastIndexOf(tag)]]])
  );

  const siblingLines = (source, componentRepeated = false) =>
    scanSiblingLabels(source, componentRepeated).map((hit) => hit.line);
  const SIBLING = (key) => `<button mat-icon-button [attr.aria-label]="'${key}' | translate">x</button>`;
  check(
    'two controls of one template under one bare key, each in an @if of its own: the form\'s two dismissals',
    scanSiblingLabels(
      "@if (suggestedCurrency()) {\n  <button mat-icon-button [attr.aria-label]=\"'common.close' | translate\">\n" +
        '    <mat-icon>close</mat-icon>\n  </button>\n}\n<p>between</p>\n' +
        "@if (suggestedCoordinates()) {\n  <button mat-icon-button [attr.aria-label]=\"'common.close' | translate\">\n" +
        '    <mat-icon>close</mat-icon>\n  </button>\n}'
    ),
    [
      { line: 2, tag: 'button', key: 'common.close', via: 'label', beside: [8] },
      { line: 8, tag: 'button', key: 'common.close', via: 'label', beside: [2] },
    ]
  );
  check(
    'three in three @ifs of their own: the AI page\'s three removes',
    siblingLines(
      ['geminiApiKey', 'openaiApiKey', 'claudeApiKey']
        .map((field) => `@if (${field}()) {\n  ${SIBLING('common.remove')}\n}`)
        .join('\n')
    ),
    [2, 5, 8]
  );
  check(
    'a ternary key shares a key with a plain one when either branch is it',
    scanSiblingLabels(
      "<button [attr.aria-label]=\"(open() ? 'common.close' : 'common.open') | translate\">x</button>\n" + SIBLING('common.close')
    ),
    [
      { line: 1, tag: 'button', key: 'common.close : common.open', via: 'label', beside: [2] },
      { line: 2, tag: 'button', key: 'common.close', via: 'label', beside: [1] },
    ]
  );
  check(
    'two ternaries that share one branch',
    siblingLines(
      "<button [attr.aria-label]=\"(a ? 'x.on' : 'x.off') | translate\">x</button>\n" +
        "<button [attr.aria-label]=\"b ? ('y.on' | translate) : ('x.off' | translate)\">x</button>"
    ),
    [1, 2]
  );
  check(
    'a nested ternary of three bare keys is bare, and a label wrapped whole in parentheses, each beside a plain one under one of its keys',
    [
      "<button [attr.aria-label]=\"a ? ('x.one' | translate) : b ? ('x.two' | translate) : ('x.three' | translate)\">x</button>\n" +
        SIBLING('x.three'),
      "<button [attr.aria-label]=\"('x.three' | translate)\">x</button>\n" + SIBLING('x.three'),
    ].map((source) => siblingLines(source)),
    [
      [1, 2],
      [1, 2],
    ]
  );
  check('two outside every block', siblingLines(`${SIBLING('common.close')}\n${SIBLING('common.close')}`), [1, 2]);
  check(
    'one outside every block and one in an @if',
    siblingLines(`${SIBLING('common.close')}\n@if (open()) {\n  ${SIBLING('common.close')}\n}`),
    [1, 3]
  );
  check(
    'two in one arm of an @if',
    siblingLines(`@if (open()) {\n  ${SIBLING('common.close')}\n  ${SIBLING('common.close')}\n} @else {\n  <p>none</p>\n}`),
    [2, 3]
  );
  check(
    'an arm and an @if nested in that same arm',
    siblingLines(`@if (a) {\n  ${SIBLING('common.close')}\n  @if (b) {\n    ${SIBLING('common.close')}\n  }\n}`),
    [2, 4]
  );
  check(
    'an @if…@else pair beside a third control in an @if of its own: the pair is apart, each is beside the third',
    scanSiblingLabels(
      `@if (a) {\n  ${SIBLING('common.close')}\n} @else {\n  ${SIBLING('common.close')}\n}\n@if (b) {\n  ${SIBLING('common.close')}\n}`
    ).map(({ line, beside }) => [line, beside]),
    [
      [2, [7]],
      [4, [7]],
      [7, [2, 4]],
    ]
  );
  check(
    'a chain does not reach the next @if: two @if…@else chains, one control each in their first arms',
    siblingLines(
      `@if (a) {\n  ${SIBLING('common.close')}\n} @else {\n  <p>a</p>\n}\n@if (b) {\n  ${SIBLING('common.close')}\n} @else {\n  <p>b</p>\n}`
    ),
    [2, 7]
  );
  check(
    'the interpolated literal form beside the bound form',
    siblingLines(`<button aria-label="{{ 'common.close' | translate }}">x</button>\n${SIBLING('common.close')}`),
    [1, 2]
  );
  const CALENDAR = (field, label) =>
    `<mat-form-field>\n  <input matInput [matDatepicker]="${field}Picker">\n` +
    `  <mat-datepicker-toggle\n    matIconSuffix\n    [for]="${field}Picker"\n    [aria-label]="${label}"\n  />\n` +
    `  <mat-datepicker #${field}Picker />\n</mat-form-field>`;
  check(
    'two datepicker toggles under one bare key: the filters\' two calendar buttons before they named their field',
    scanSiblingLabels(
      `${CALENDAR('from', "'datepicker.openCalendar' | translate")}\n${CALENDAR('to', "'datepicker.openCalendar' | translate")}`
    ).map(({ line, tag, beside }) => [line, tag, beside]),
    [
      [6, 'mat-datepicker-toggle', [15]],
      [15, 'mat-datepicker-toggle', [6]],
    ]
  );
  const IF_APART = (first, second) =>
    `@if (${first}) {\n  ${SIBLING('common.retry')}\n}\n@if (${second}) {\n  ${SIBLING('common.retry')}\n}`;
  check(
    '@if (!m()) and @if (n()) can render at once, and so can a negation the condition does not hold whole',
    [
      ['!m()', 'n()'],
      ['!a || b', 'a'],
      ['!a == b', 'a == b'],
      ['!a ? b : c', 'a'],
      ['!a && b || c', 'a'],
      ['!a && b ? c : d', 'a'],
      ['!a && b | async', 'a'],
      ['a ?? !b && c', 'b'],
    ].map(([first, second]) => siblingLines(IF_APART(first, second))),
    [
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
    ]
  );
  check(
    'two comparisons that can both hold render at once: one string twice, in two quotes, two !==, two expressions, two behind one || or one ?? that binds looser, and a loose == or a number, which are not read',
    [
      ["s() === 'a'", "s() === 'a'"],
      ["s() === 'a'", 's() === "a"'],
      ["s() !== 'a'", "s() !== 'b'"],
      ["s() === 'a'", "t() === 'b'"],
      ["u() || s() === 'a'", "u() || s() === 'b'"],
      ["u() ?? s() === 'a'", "u() ?? s() === 'b'"],
      ["s() == 'a'", "s() == 'b'"],
      ['s() === 1', 's() === 2'],
    ].map(([first, second]) => siblingLines(IF_APART(first, second))),
    [
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
    ]
  );
  check(
    'one ng-template stamped by two outlets with two contexts renders @if (convertible) and @if (!convertible) at once: the recurring list\'s rows',
    siblingLines(
      '<ng-container [ngTemplateOutlet]="rows" [ngTemplateOutletContext]="{ groups: declared() }" />\n' +
        '<ng-container [ngTemplateOutlet]="rows" [ngTemplateOutletContext]="{ groups: detected(), convertible: true }" />\n' +
        '<ng-template #rows let-groups="groups" let-convertible="convertible">\n' +
        `  @if (convertible) {\n    ${SIBLING('insights.showAll')}\n  }\n  @if (!convertible) {\n    ${SIBLING('insights.showAll')}\n  }\n` +
        '</ng-template>'
    ),
    [5, 8]
  );
  check(
    'a let- name on an ng-template may shadow a member of the component, so an @if (open) inside it renders beside an @if (!open) outside',
    siblingLines(
      `@if (!open) {\n  ${SIBLING('common.close')}\n}\n<ng-template #panel let-open="expanded">\n  @if (open) {\n    ${SIBLING('common.close')}\n  }\n` +
        '</ng-template>\n<ng-container *ngTemplateOutlet="panel; context: { expanded: true }"></ng-container>'
    ),
    [2, 6]
  );
  check(
    '@if (m()) and @if (!m()) in one ng-template are read as rendering together, erring toward a hit, since its context may shadow m',
    siblingLines(
      `<ng-template #retry>\n  @if (m()) {\n    ${SIBLING('common.retry')}\n  }\n  @if (!m()) {\n    ${SIBLING('common.retry')}\n  }\n</ng-template>`
    ),
    [3, 6]
  );
  check(
    'a condition inside an @for may read the item, so its negation outside the @for is no exclusion',
    siblingLines(
      "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      @if (!card.open) {\n" +
        `        ${SIBLING('common.retry')}\n      }\n    }\n  }\n}\n@if (card.open) {\n  ${SIBLING('common.retry')}\n}`
    ),
    [5, 11]
  );
  check(
    'two once-rendered common.moreActions triggers that show together, a page\'s menu and an editor\'s',
    scanSiblingLabels(`${BARE}</button>\n@if (editing()) {\n  ${BARE}</button>\n}`),
    [
      { line: 1, tag: 'button', key: 'common.moreActions', via: 'label', beside: [3] },
      { line: 3, tag: 'button', key: 'common.moreActions', via: 'label', beside: [1] },
    ]
  );
  check(
    'a once-rendered "More actions" trigger in the interpolated form beside a button under the same key that opens no menu',
    siblingLines(
      `<button [matMenuTriggerFor]="m" aria-label="{{ 'common.moreActions' | translate }}">x</button>\n${SIBLING('common.moreActions')}`
    ),
    [1, 2]
  );
  const FIELD = (key, control = '<input matInput>') =>
    `<mat-form-field>\n  <mat-label>{{ '${key}' | translate }}</mat-label>\n  ${control}\n</mat-form-field>`;
  check(
    'two fields under one bare mat-label key that show together, each reported at its label',
    scanSiblingLabels(`${FIELD('transactions.amount')}\n${FIELD('transactions.amount')}`),
    [
      { line: 2, tag: 'input', key: 'transactions.amount', via: 'field', beside: [6] },
      { line: 6, tag: 'input', key: 'transactions.amount', via: 'field', beside: [2] },
    ]
  );
  check(
    'a mat-select, a select and a textarea are fields too, a label after its control, a ternary of bare keys, a chip grid\'s input',
    [
      siblingLines(`${FIELD('x.kind', '<mat-select [(value)]="k"></mat-select>')}\n${FIELD('x.kind', '<select></select>')}`),
      siblingLines(
        `<mat-form-field>\n  <textarea matInput></textarea>\n  <mat-label>{{ 'x.note' | translate }}</mat-label>\n</mat-form-field>\n${FIELD('x.note')}`
      ),
      siblingLines(
        "<mat-form-field>\n  <mat-label>{{ (a ? 'x.on' : 'x.off') | translate }}</mat-label>\n  <input matInput>\n</mat-form-field>\n" +
          FIELD('x.off')
      ),
      siblingLines(
        `${FIELD('x.tags', '<mat-chip-grid #g>\n    <input [matChipInputFor]="g">\n  </mat-chip-grid>')}\n${FIELD('x.tags')}`
      ),
    ],
    [
      [2, 6],
      [3, 6],
      [2, 6],
      [2, 8],
    ]
  );
  check(
    'a field named by a bare aria-label beside one named by a bare mat-label under its key',
    siblingLines(`<mat-form-field>\n  <input matInput [attr.aria-label]="'x.amount' | translate">\n</mat-form-field>\n${FIELD('x.amount')}`),
    [2, 5]
  );
  const TEXT = (key) => `<button mat-button>{{ '${key}' | translate }}</button>`;
  check(
    'two text-named siblings, each in an @if of its own, read one name',
    scanSiblingLabels(`@if (a) {\n  ${TEXT('common.close')}\n}\n@if (b) {\n  ${TEXT('common.close')}\n}`),
    [
      { line: 2, tag: 'button', key: 'common.close', via: 'text', beside: [5] },
      { line: 5, tag: 'button', key: 'common.close', via: 'text', beside: [2] },
    ]
  );
  check(
    'a label-named control and a text-named one under one key, and a text-named one beside a ternary label holding its key',
    [
      siblingLines(`${SIBLING('common.close')}\n${TEXT('common.close')}`),
      siblingLines(`<button [attr.aria-label]="(open() ? 'common.close' : 'common.open') | translate">x</button>\n${TEXT('common.open')}`),
    ],
    [
      [1, 2],
      [1, 2],
    ]
  );
  check(
    'a text-named link whose text is a ternary of bare keys beside a button under one of them',
    siblingLines(`<a mat-button>{{ (open() ? 'common.close' : 'common.open') | translate }}</a>\n${TEXT('common.open')}`),
    [1, 2]
  );
  const BACK = SIBLING('common.back');
  const TEXT_BACK = TEXT('common.back');
  const STEPS = (bodies, open = 'mat-stepper') =>
    `<${open}>\n${bodies.map((body) => `  <mat-step>\n    ${body}\n  </mat-step>`).join('\n')}\n</${open.split(' ')[0]}>`;
  const TABS = (bodies) => STEPS(bodies).replaceAll('mat-stepper>', 'mat-tab-group>').replaceAll('mat-step>', 'mat-tab>');
  check(
    'a Back outside the stepper beside a step\'s Back, named by its label or by its text: the import wizard\'s header Back, above its steps',
    [BACK, TEXT_BACK].map((back) => siblingLines(`${BACK}\n${STEPS([back, '<p>two</p>'])}`)),
    [
      [1, 4],
      [1, 4],
    ]
  );
  check('two Backs in one step or one tab show together, as a Back outside a tab group does beside a tab\'s, and as one in an outer step or tab does beside one in a step or tab of the stepper or tab group it holds, a step being an arm of the innermost stepper around it and a tab of the innermost tab group', [STEPS, TABS].map((build) => siblingLines(build([`${BACK}\n    ${BACK}`, '<p>two</p>']))).concat([siblingLines(`${BACK}\n${TABS([BACK, '<p>two</p>'])}`)], [STEPS, TABS].map((build) => siblingLines(build([`${BACK}\n    ${build([BACK])}`])))), [[3, 4], [3, 4], [1, 4], [3, 6], [3, 6]]);
  check(
    'the steps of two steppers, or the tabs of two tab groups, side by side are not apart: each shows its own selected step or tab',
    [STEPS, TABS].map((build) => siblingLines(`${build([BACK])}\n${build([BACK])}`)),
    [[3, 8], [3, 8]]
  );
  check(
    'a control in a step\'s or a tab\'s label, an ng-template or an element marked matStepLabel, mat-tab-label or matTabLabel, or a control so marked itself, sits in the header, which shows beside every step\'s or tab\'s content',
    [`<ng-template matStepLabel>${BACK}</ng-template>`, `<span *matStepLabel>${BACK}</span>`, `<ng-template mat-tab-label>${BACK}</ng-template>`, `<ng-template matTabLabel>${BACK}</ng-template>`, `<span *matTabLabel>${BACK}</span>`, BACK.replace('<button', '<button *matStepLabel'), BACK.replace('<button', '<button *matTabLabel')].map((label) =>
      siblingLines((/tab/i.test(label) ? TABS : STEPS)([label, BACK]))
    ),
    Array.from({ length: 7 }, () => [3, 6])
  );
  check(
    'a mat-step with no stepper, or a mat-tab with no tab group, open around it in its template takes no arm',
    ['mat-step', 'mat-tab'].map((tag) => siblingLines(`<${tag}>\n  ${BACK}\n</${tag}>\n<${tag}>\n  ${BACK}\n</${tag}>`)),
    [[2, 5], [2, 5]]
  );
  const HEADER_X = (binding) => `<button mat-icon-button ${binding} [attr.aria-label]="'common.close' | translate">x</button>`;
  const FOOTER_CLOSE = (binding) => `<button mat-button ${binding}>{{ 'common.close' | translate }}</button>`;
  check(
    'a header ✕ and a footer Close under one name that do two things are a pair: two handlers that differ, a handler on one side only, mat-dialog-close on one side only, beside a handler or beside nothing, and two dialog results',
    [
      ['(click)="close()"', '(click)="cancel()"'],
      ['(click)="close()"', 'type="button"'],
      ['mat-dialog-close', 'type="button"'],
      ['mat-dialog-close', '(click)="close()"'],
      ['(click)="save()" mat-dialog-close', '(click)="save()"'],
      ['[mat-dialog-close]="true"', '[mat-dialog-close]="false"'],
    ].map(([header, footer]) => siblingLines(`${HEADER_X(header)}\n${FOOTER_CLOSE(footer)}`)),
    [
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
    ]
  );
  const CHOOSE_V = (close) => `<button mat-button ${close}>{{ 'common.choose' | translate }}</button>`;
  check('a dialog result bound to a name two blocks declare apart, or written into its attribute through an interpolation, is not read: two such Chooses are a pair', [CHOOSE_V('[mat-dialog-close]="v"'), CHOOSE_V('mat-dialog-close="{{ v }}"')].map((choose) => siblingLines(`@if (a(); as v) {\n  ${choose}\n}\n@if (b(); as v) {\n  ${choose}\n}`)), [[2, 5], [2, 5]]);
  check('a press or a dialog result written twice is not read, whichever binding comes first: beside one that runs the first or the last, or closes with it, a pair', [['(click)="close()" (click)="save()"', '(click)="close()"'], ['(click)="save()" (click)="close()"', '(click)="close()"'], ['mat-dialog-close [mat-dialog-close]="saved()"', 'mat-dialog-close'], ['[mat-dialog-close]="saved()" mat-dialog-close', 'mat-dialog-close']].map(([twice, once]) => siblingLines(`${HEADER_X(twice)}\n${FOOTER_CLOSE(once)}`)), Array.from({ length: 4 }, () => [1, 2]));
  const RETRY_RUNS = (handler) => `<button mat-button (click)="${handler}">{{ 'common.retry' | translate }}</button>`;
  check('a handler outside every @for that reads a member named as an @for\'s item, as a name its let gives or as one it declares for each pass is read as saying nothing, which errs toward a pair: only a control under the @for could read the @for\'s names, and every such control is the per-item rule\'s', [['@for (item of items(); track item) {\n  <p>{{ item }}</p>\n}\n', 'item()'], ['@for (r of rows(); track r; let i = $index, e = $even) {\n  <p>{{ i }}</p>\n}\n', 'load(e)'], ['', 'load($index)']].map(([loop, handler]) => siblingLines(`${loop}${RETRY_RUNS(handler)}\n${RETRY_RUNS(handler)}`)), [[4, 5], [4, 5], [1, 2]]);
  const MORE_WITH = (binding) =>
    `<button mat-icon-button ${binding} (click)="$event.stopPropagation()" [attr.aria-label]="'common.moreActions' | translate">x</button>`;
  const VIEW_WITH = (binding) => `<a mat-button ${binding} (click)="dismiss()">{{ 'common.view' | translate }}</a>`;
  const TRACKED_WITH = (binding) => `<button mat-button ${binding} (click)="track()">{{ 'common.continue' | translate }}</button>`;
  const PRESSED = (tag, binding, key = 'common.select') =>
    `<${tag} ${binding} (click)="track()" [attr.aria-label]="'${key}' | translate"></${tag.split(' ')[0]}>`;
  check(
    'two controls under one name that share one handler and act apart some other way are a pair: a page\'s menu and an editor\'s in each spelling of the trigger, two routes, two addresses, a dialog closed on two routes, the stepper moved, a copy, a submit, a reset, a bound type that is not read, another event\'s handler, a button bound two ways, and controls that act on a press by themselves, two toggles on two form controls, two checkboxes, two radio buttons, two button toggles, two chips, two selects, a datepicker\'s toggles for two pickers and two components a role makes buttons, beside which an element a role alone makes a control and a footer Close under one handler are one action',
    [
      [MORE_WITH('[matMenuTriggerFor]="pageMenu"'), MORE_WITH('[matMenuTriggerFor]="editorMenu"')],
      [MORE_WITH('[mat-menu-trigger-for]="pageMenu"'), MORE_WITH('mat-menu-trigger-for')],
      [MORE_WITH('[cdkMenuTriggerFor]="pageMenu"'), MORE_WITH('bind-cdkMenuTriggerFor="editorMenu"')],
      [VIEW_WITH('routerLink="/budgets"'), VIEW_WITH('routerLink="/goals"')],
      [VIEW_WITH(`[routerLink]="['/budgets']"`), VIEW_WITH('bind-routerLink="goalsLink"')],
      [VIEW_WITH('href="/budgets"'), VIEW_WITH('[attr.href]="goalsLink"')],
      [VIEW_WITH('[href]="budgetsLink"'), VIEW_WITH('bind-attr.href="goalsLink"')],
      [VIEW_WITH('mat-dialog-close routerLink="/budgets"'), VIEW_WITH('mat-dialog-close routerLink="/goals"')],
      [TRACKED_WITH('matStepperPrevious'), TRACKED_WITH('type="submit"')],
      [TRACKED_WITH('matStepperNext'), TRACKED_WITH('type="button"')],
      [TRACKED_WITH('cdkStepperNext'), TRACKED_WITH('cdkStepperPrevious')],
      [TRACKED_WITH('[cdkCopyToClipboard]="iban()"'), TRACKED_WITH('type="RESET"')],
      [TRACKED_WITH(`[type]="'submit'"`), TRACKED_WITH('type="button"')],
      [TRACKED_WITH('[attr.type]="kind()"'), TRACKED_WITH('type="button"')],
      [TRACKED_WITH('(keydown.enter)="save()"'), TRACKED_WITH('type="button"')],
      [TRACKED_WITH('on-focus="prefetch()"'), TRACKED_WITH('type="button"')],
      [PRESSED('button type="button"', '[(appPressed)]="alerts"'), PRESSED('button type="button"', 'bindon-appPressed="recap"')],
      [PRESSED('button type="button"', '[(appPressed)]="alerts"'), PRESSED('button type="button"', '')],
      [PRESSED('mat-slide-toggle', 'formControlName="alerts"'), PRESSED('mat-slide-toggle', 'formControlName="recap"')],
      [PRESSED('mat-checkbox', '[formControl]="alerts"'), PRESSED('mat-checkbox', '[formControl]="recap"')],
      [PRESSED('mat-radio-button', 'value="month"'), PRESSED('mat-radio-button', 'value="year"')],
      [PRESSED('mat-button-toggle', 'value="month"'), PRESSED('mat-button-toggle', 'value="year"')],
      [PRESSED('mat-chip-option', 'value="food"'), PRESSED('mat-chip-option', 'value="rent"')],
      [PRESSED('mat-select', '[formControl]="from"'), PRESSED('mat-select', '[formControl]="to"')],
      [PRESSED('mat-datepicker-toggle', '[for]="from"', 'common.openCalendar'), PRESSED('mat-datepicker-toggle', '[for]="to"', 'common.openCalendar')],
      [PRESSED('app-tile role="button" tabindex="0"', 'kind="budgets"', 'common.view'), `${PRESSED('app-tile role="button" tabindex="0"', 'kind="goals"', 'common.view')}\n${PRESSED('div role="button" tabindex="0"', 'id="dismiss"', 'common.close')}\n${FOOTER_CLOSE('(click)="track()"')}`],
    ].map(([first, second]) => siblingLines(`${first}\n${second}`)),
    Array.from({ length: 26 }, () => [1, 2])
  );
  const REMOVE_V = `<button (click)="remove(v)" [attr.aria-label]="'common.remove' | translate">x</button>`;
  const OPEN_PICKER = `<button mat-icon-button type="button" (click)="picker.open()" [attr.aria-label]="'common.openCalendar' | translate">x</button>`;
  const OPEN_RANGE = OPEN_PICKER.replace('picker.open()', 'range.open()').replace('common.openCalendar', 'common.openRange');
  check(
    'one handler that reads a name two blocks declare apart, an as alias, an @let, a let- on an ng-template or a reference in either spelling, acts on two things: a pair; a reference declared once names one element wherever it is read, so one range picker opened from two places is not',
    [
      `@if (a(); as v) {\n  ${REMOVE_V}\n}\n@if (b(); as v) {\n  ${REMOVE_V}\n}`,
      `@if (x()) {\n  @let v = a();\n  ${REMOVE_V}\n}\n@if (y()) {\n  @let v = b();\n  ${REMOVE_V}\n}`,
      `<ng-template #one let-v>${REMOVE_V}</ng-template>\n<ng-template #two let-v>${REMOVE_V}</ng-template>`,
      `@if (a()) {\n  <mat-datepicker #picker />\n  ${OPEN_PICKER}\n}\n@if (b()) {\n  <mat-datepicker #picker />\n  ${OPEN_PICKER}\n}\n<mat-date-range-picker #range />\n${OPEN_RANGE}\n${OPEN_RANGE}`,
      `@if (a()) {\n  <mat-datepicker ref-picker></mat-datepicker>\n  ${OPEN_PICKER}\n}\n@if (b()) {\n  <mat-datepicker\n    ref-picker />\n  ${OPEN_PICKER}\n}`,
    ].map((source) => siblingLines(source)),
    [
      [2, 5],
      [3, 7],
      [1, 2],
      [3, 7],
      [3, 8],
    ]
  );

  check(
    'the two arms of one @if…@else',
    siblingLines(`@if (open()) {\n  ${SIBLING('common.close')}\n} @else {\n  ${SIBLING('common.close')}\n}`),
    []
  );
  check(
    'the three arms of an @if…@else if…@else',
    siblingLines(
      `@if (a) {\n  ${SIBLING('common.close')}\n} @else if (b) {\n  ${SIBLING('common.close')}\n} @else {\n  ${SIBLING('common.close')}\n}`
    ),
    []
  );
  check(
    'two @cases and the @default of a switch that is not on a @for item',
    siblingLines(
      `@switch (mode()) {\n  @case ('a') {\n    ${SIBLING('common.close')}\n  }\n  @case ('b') {\n    ${SIBLING('common.close')}\n  }\n` +
        `  @default {\n    ${SIBLING('common.close')}\n  }\n}`
    ),
    []
  );
  check(
    'a chain nested in one arm: its own two arms are apart',
    siblingLines(`@if (a) {\n  @if (b) {\n    ${SIBLING('common.close')}\n  } @else {\n    ${SIBLING('common.close')}\n  }\n}`),
    []
  );
  check(
    'an arm and an @if nested in the other arm are apart',
    siblingLines(`@if (a) {\n  ${SIBLING('common.close')}\n} @else {\n  @if (b) {\n    ${SIBLING('common.close')}\n  }\n}`),
    []
  );
  check(
    'an arm that closes after an element still hands its chain to the @else',
    siblingLines(
      `@if (a) {\n  <div class="row">\n    ${SIBLING('common.close')}\n  </div>\n} <!-- the other arm --> @else {\n  ${SIBLING('common.close')}\n}`
    ),
    []
  );
  check(
    '@if (!m()) and @if (m() && x()) are apart, the transaction page\'s two totals headers in two projected slots',
    siblingLines(IF_APART('!isMobileViewport()', "isMobileViewport() && totalsState() !== 'hidden'")),
    []
  );
  check(
    'a negation is read in each spelling: !(m()), ! m(), an alias, !!m() against !m(), a conjunct on each side, and one beside a ?? that binds tighter than &&',
    [
      ['!(m())', 'm()'],
      ['! m()', 'm(); as shown'],
      ['!!m()', '!m()'],
      ['!m() && a()', 'b() && m()'],
      ['(m())', '!m() && a()'],
      ['!a && b ?? c', 'a'],
    ].map(([first, second]) => siblingLines(IF_APART(first, second))),
    [[], [], [], [], [], []]
  );
  check(
    'one expression strictly equal to two different strings cannot hold both, in either order, either quote, parenthesised or beside another conjunct: the transaction list\'s three load-error Retries',
    [
      ["windowSource.loadError() === 'prev'", "windowSource.loadError() === 'next'"],
      ["'prev' === s()", "s() === 'initial'"],
      ['s() === "prev"', "(s()) === ('next') && ready()"],
      ["ready() && s()?.kind === 'a'", "s()?.kind === 'b'"],
    ].map(([first, second]) => [siblingLines(IF_APART(first, second)), siblingLines(IF_APART(first, second).replaceAll(SIBLING('common.retry'), TEXT('common.retry')))]),
    [
      [[], []],
      [[], []],
      [[], []],
      [[], []],
    ]
  );
  check(
    'apart below a shared arm',
    siblingLines(
      `@if (open()) {\n  @if (!m()) {\n    ${SIBLING('common.retry')}\n  }\n  @if (m()) {\n    ${SIBLING('common.retry')}\n  }\n}`
    ),
    []
  );
  check(
    'Backs in the mat-steps of one stepper or the mat-tabs of one tab group are apart, one in an @if of its step or tab too, named by their label or by their text: the stepper or the group shows the selected one\'s content and makes every other inert, the import wizard\'s steps and the budgets and reports pages\' tabs',
    [STEPS, TABS].flatMap((build) => [BACK, TEXT_BACK].map((back) => siblingLines(build([back, back, `@if (failed()) {\n      ${back}\n    }`])))),
    [[], [], [], []]
  );
  check(
    'a stepper in each spelling MatStepper\'s selector takes holds its steps apart',
    ['mat-horizontal-stepper', 'mat-vertical-stepper', 'div matStepper'].map((open) => siblingLines(STEPS([BACK, BACK], open))),
    [[], [], []]
  );
  check(
    'a stepper or a tab group in a step or a tab: its steps or tabs are apart from each other and from the outer one\'s others',
    [STEPS, TABS].flatMap((outer) => [STEPS, TABS].map((inner) => siblingLines(outer([inner([BACK, BACK]).replaceAll('\n', '\n    '), BACK])))),
    [[], [], [], []]
  );
  check(
    'a header ✕ and a footer Close that end in one handler, or both close the dialog with one result, are one action offered twice, in each spelling: a dialog\'s two ways out',
    [
      ['(click)="close()"', '(click)="close()"'],
      ['(click)="close()"', 'on-click="close()"'],
      ['(click)="close()"', '(click)=" (close());  "'],
      ['(click)="close($event)"', '(click)="close($event)"'],
      ['mat-dialog-close', 'mat-dialog-close'],
      ['mat-dialog-close', 'matDialogClose'],
      ['mat-dialog-close=""', `[mat-dialog-close]="''"`],
      ['[mat-dialog-close]="true"', '[matDialogClose]="true"'],
      ['(click)="save()" mat-dialog-close', 'mat-dialog-close (click)="save()"'],
    ].map(([header, footer]) => siblingLines(`${HEADER_X(header)}\n${FOOTER_CLOSE(footer)}`)),
    [[], [], [], [], [], [], [], [], []]
  );
  check(
    'what acts on no press of its own leaves one action offered twice: a type of button in any case or bound, a key that runs the press\'s own handler in either spelling, a link\'s active class, a tooltip',
    [
      ['(click)="close()" type="button"', 'type="BUTTON" (click)="close()"'],
      ['(click)="close()"', `[type]="'button'" (click)="close()"`],
      ['(click)="close()" (keydown.enter)="close()"', '(click)="close()"'],
      ['on-keydown.space="close();" (click)="close()"', '(click)="close()"'],
      ['(click)="close()" routerLinkActive="active"', '(click)="close()" [matTooltip]="hint"'],
      ['mat-dialog-close type="button"', 'mat-dialog-close'],
    ].map(([header, footer]) => siblingLines(`${HEADER_X(header)}\n${FOOTER_CLOSE(footer)}`)),
    [[], [], [], [], [], []]
  );
  check(
    'one repeated control is the per-item rule\'s, not this one\'s',
    [
      siblingLines(`@for (r of rows; track r.id) {\n  ${SIBLING('common.remove')}\n}`),
      itemlessLines(`@for (r of rows; track r.id) {\n  ${SIBLING('common.remove')}\n}`),
    ],
    [[], [2]]
  );
  check(
    'a repeated control beside one rendered once under its key: the per-item rule reports the repeated one',
    [
      siblingLines(`@for (r of rows; track r.id) {\n  ${SIBLING('common.remove')}\n}\n${SIBLING('common.remove')}`),
      itemlessLines(`@for (r of rows; track r.id) {\n  ${SIBLING('common.remove')}\n}\n${SIBLING('common.remove')}`),
    ],
    [[], [2]]
  );
  check(
    'two cases of a switch on the @for\'s own item under one key are the per-item rule\'s',
    (() => {
      const source =
        "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      " + SIBLING('common.viewAll') +
        "\n    }\n    @case ('b') {\n      " + SIBLING('common.viewAll') + '\n    }\n  }\n}';
      return [siblingLines(source), itemlessLines(source)];
    })(),
    [[], [4, 7]]
  );
  check(
    'a key one case of a switch on the @for\'s own item gives plain and another inside a ternary is the per-item rule\'s',
    (() => {
      const source =
        "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      " + SIBLING('common.close') +
        "\n    }\n    @case ('b') {\n      <button [attr.aria-label]=\"(x ? 'common.close' : 'common.open') | translate\">x</button>\n" +
        '    }\n  }\n}';
      return [siblingLines(source), itemlessLines(source)];
    })(),
    [[], [4, 7]]
  );
  check(
    'a key one case of each of two switches on the @for\'s own item reaches, plain and in a ternary, is the per-item rule\'s: two cards render it',
    (() => {
      const source = twoSwitches(
        SIBLING('common.close'),
        "<button [attr.aria-label]=\"(x ? 'common.close' : 'common.open') | translate\">x</button>"
      );
      return [siblingLines(source), itemlessLines(source)];
    })(),
    [[], [4, 9]]
  );
  check(
    'controls of a component another template stamps per item are the per-item rule\'s',
    siblingLines(`${SIBLING('common.close')}\n${SIBLING('common.close')}`, true),
    []
  );
  check(
    'a name built in TypeScript is read by neither the sixth rule nor the ninth, a limit: its component spec reads it, the form\'s type toggles and the preview table\'s split buttons',
    [
      siblingLines(
        "<button [attr.aria-label]=\"typeButtonLabel('expense')\">x</button>\n<button [attr.aria-label]=\"typeButtonLabel('expense')\">x</button>"
      ),
      itemlessLines('@for (row of rows; track row.id) {\n  <button [attr.aria-label]="splitLabel(row)">x</button>\n}'),
    ],
    [[], []]
  );
  check(
    'a key with parameters on each: the AI page\'s removes, fixed',
    siblingLines(
      ['Gemini', 'OpenAI', 'Claude']
        .map(
          (provider) =>
            `@if (key${provider}()) {\n  <button [attr.aria-label]="'settings.removeApiKey' | translate: { provider: '${provider}' }">x</button>\n}`
        )
        .join('\n')
    ),
    []
  );
  check(
    'a key of its own on each: the form\'s two dismissals, fixed',
    siblingLines(
      `@if (a) {\n  ${SIBLING('transactions.dismissCurrencySuggestion')}\n}\n@if (b) {\n  ${SIBLING('transactions.dismissPositionSuggestion')}\n}`
    ),
    []
  );
  check(
    'two datepicker toggles each naming its field through a slot: the filters\' calendar buttons, fixed',
    siblingLines(
      CALENDAR('from', "'datepicker.openCalendarFor' | translate: { field: ('transactions.from' | translate) }") +
        '\n' +
        CALENDAR('to', "'datepicker.openCalendarFor' | translate: { field: ('transactions.to' | translate) }")
    ),
    []
  );
  check(
    'a commented-out sibling is no sibling',
    siblingLines(`${SIBLING('common.close')}\n<!-- ${SIBLING('common.close')} -->`),
    []
  );
  check(
    '"More actions" triggers the fourth rule reports, in an @for or in a case of a switch on its item, are reported there once, beside a page\'s own',
    [
      `@for (c of list; track c.id) {\n  ${BARE}</button>\n  ${BARE}</button>\n}`,
      "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      " + BARE + '</button>\n    }\n  }\n}\n' + `${BARE}</button>`,
    ].map((source) => [siblingLines(source), itemlessLines(source), menuLines(source)]),
    [
      [[], [], [2, 3]],
      [[], [], [4]],
    ]
  );
  check(
    'a "More actions" trigger of a component the fourth rule reads as repeated is its, beside a sibling or not',
    [scanSiblingLabels(`${BARE}</button>\n${BARE}</button>`, false, null, true), menuLines(`${BARE}</button>\n${BARE}</button>`, true)],
    [[], [1, 2]]
  );
  check(
    'two fields under one bare mat-label key in the two arms of an @if…@else, or in two @ifs that exclude each other',
    [
      siblingLines(`@if (a) {\n  ${FIELD('x.amount')}\n} @else {\n  ${FIELD('x.amount')}\n}`),
      siblingLines(`@if (!a) {\n  ${FIELD('x.amount')}\n}\n@if (a) {\n  ${FIELD('x.amount')}\n}`),
    ],
    [[], []]
  );
  check(
    'a field is set beside fields only: a Search field and the Search button beside it are told apart by their role',
    siblingLines(`${FIELD('common.search')}\n${SIBLING('common.search')}`),
    []
  );
  check(
    'a field its own aria-label or aria-labelledby names is not read by its mat-label',
    ['[attr.aria-label]="\'x.keyFor\' | translate: { p: 1 }"', 'aria-labelledby="t"', '[aria-label]="label()"'].map((name) =>
      siblingLines(`${FIELD('x.key', `<input matInput ${name}>`)}\n${FIELD('x.key')}`)
    ),
    [[], [], []]
  );
  const LABELLED = (label) => `<mat-form-field>\n  ${label}\n  <input matInput>\n</mat-form-field>`;
  check(
    'a mat-label with parameters or beside a component names the field with something of its own, and one with no key ' +
      'is no key, even beside another that reads alike',
    [
      `${LABELLED("<mat-label>{{ 'x.key' | translate: { n: 1 } }}</mat-label>")}\n${FIELD('x.key')}`,
      `${LABELLED("<mat-label>{{ 'x.key' | translate }} <app-badge /></mat-label>")}\n${FIELD('x.key')}`,
      `${LABELLED('<mat-label>Key</mat-label>')}\n${LABELLED('<mat-label>Key</mat-label>')}`,
    ].map((source) => siblingLines(source)),
    [[], [], []]
  );
  check(
    'a form field holding two controls, a date range, or none is not read by its label, and a mat-label outside a field names nothing',
    [
      siblingLines(
        `${FIELD('x.range', '<mat-date-range-input>\n    <input matStartDate>\n    <input matEndDate>\n  </mat-date-range-input>')}\n${FIELD('x.range')}`
      ),
      siblingLines(`${FIELD('x.range', '<span></span>')}\n${FIELD('x.range')}`),
      siblingLines(`<mat-label>{{ 'x.range' | translate }}</mat-label>\n<input>\n${FIELD('x.range')}`),
    ],
    [[], [], []]
  );
  check(
    'a field stamped once per item, named by a bare mat-label, is no sibling, and the per-item rule reads it at its label, as the goal form\'s item rows and the split parts\' rows were',
    (() => {
      const source = `@for (p of parts; track p.id) {\n  ${FIELD('x.amount')}\n}`;
      return [siblingLines(source), scanItemlessLabels(source)];
    })(),
    [[], [{ line: 3, tag: 'input', key: 'x.amount', via: 'field' }]]
  );
  check(
    'the per-item rule fails a field stamped once per item under a bare mat-label, at the label, by its own repeat or another template\'s, and passes one rendered once and one its own slotted aria-label names, an input by the attribute and a select by Material\'s input',
    [
      [{ key: 'form', selector: null, source: `@for (p of parts; track p.id) {\n  ${FIELD('x.amount')}\n}`, offset: 0 }],
      [
        { key: 'list', selector: 'app-list', source: '@for (row of rows(); track row.id) {\n  <app-row />\n}', offset: 0 },
        { key: 'row', selector: 'app-row', source: FIELD('x.amount', '<mat-select></mat-select>'), offset: 10 },
      ],
      [{ key: 'page', selector: null, source: FIELD('x.amount'), offset: 0 }],
      [
        {
          key: 'form',
          selector: null,
          source:
            `@for (p of parts; track p.id; let i = $index) {\n` +
            `  ${FIELD('x.amount', `<input matInput [attr.aria-label]="'x.amountOf' | translate: { position: i + 1 }">`)}\n` +
            `  ${FIELD('x.kind', `<mat-select [aria-label]="'x.kindOf' | translate: { position: i + 1 }"></mat-select>`)}\n}`,
          offset: 0,
        },
      ],
    ].map((templates) => {
      const found = scanItemlessAcross(templates);
      return { itemless: found.hits, unread: 'unread' in found };
    }),
    [
      { itemless: [{ site: 'form:3', tag: 'input', key: 'x.amount', via: 'field' }], unread: false },
      { itemless: [{ site: 'row:12', tag: 'mat-select', key: 'x.amount', via: 'field' }], unread: false },
      { itemless: [], unread: false },
      { itemless: [], unread: false },
    ]
  );
  const GOAL_FORM_TEMPLATE = join(SOURCE_DIR, 'features/budgets/goals/goal-form/goal-form.component.html');
  check(
    'the field hint\'s model is a binding the goal form carries; if it left the goal form, update ITEMLESS_FIELD_MODEL',
    existsSync(GOAL_FORM_TEMPLATE) &&
      readFileSync(GOAL_FORM_TEMPLATE, 'utf8').includes(`[attr.aria-label]="${ITEMLESS_FIELD_MODEL}"`),
    true
  );
  check(
    'the field hint keeps the label, adds a slotted aria-label that holds its words, and quotes its model',
    [
      itemlessFieldHint().startsWith('keep the mat-label, add the item'),
      itemlessFieldHint().includes('[attr.aria-label]'),
      itemlessFieldHint().includes(ITEMLESS_FIELD_MODEL),
    ],
    [true, true, true]
  );

  const siblingsAcross = (templates) => {
    const { hits, keys, apart } = scanItemlessAcross(templates);
    return {
      sibling: scanSiblingsAcross(templates, { keys, apart }).hits.map((hit) => hit.site),
      itemless: hits.map((hit) => hit.site),
    };
  };
  const TWO_APART = `@if (a()) {\n  ${SIBLING('common.close')}\n}\n@if (b()) {\n  ${SIBLING('common.close')}\n}`;
  check(
    'a component another template stamps per item leaves its controls to the per-item rule, and one stamped once does not, through the run\'s path',
    [
      siblingsAcross([
        { key: 'list', selector: 'app-list', source: '@for (row of rows(); track row.id) {\n  <app-row />\n}', offset: 0 },
        { key: 'row', selector: 'app-row', source: TWO_APART, offset: 0 },
      ]),
      siblingsAcross([
        { key: 'page', selector: 'app-page', source: '<app-row />', offset: 0 },
        { key: 'row', selector: 'app-row', source: TWO_APART, offset: 0 },
      ]),
    ],
    [
      { sibling: [], itemless: ['row:2', 'row:5'] },
      { sibling: ['row:2', 'row:5'], itemless: [] },
    ]
  );
  check(
    'a key two cases of one held-apart switch reach through what they stamp is the per-item rule\'s, through the run\'s path',
    siblingsAcross([
      {
        key: 'dashboard',
        selector: 'app-dashboard',
        source:
          "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      <app-a />\n    }\n" +
          "    @case ('b') {\n      <app-b />\n    }\n  }\n}",
        offset: 0,
      },
      { key: 'a', selector: 'app-a', source: TWO_APART, offset: 0 },
      { key: 'b', selector: 'app-b', source: SIBLING('common.close'), offset: 0 },
    ]),
    { sibling: [], itemless: ['a:2', 'a:5', 'b:1'] }
  );
  {
    const templates = [
      {
        key: 'dashboard',
        selector: 'app-dashboard',
        source: "@for (card of cards(); track card) {\n  @switch (card) {\n    @case ('a') {\n      <app-a />\n    }\n  }\n}",
        offset: 0,
      },
      { key: 'a', selector: 'app-a', source: `${BARE}</button>\n${BARE}</button>`, offset: 0 },
    ];
    check(
      'two "More actions" triggers of a component one held-apart case stamps are no siblings, since the fourth rule ' +
        'reads that component as repeated and reports both, through the run\'s path',
      [siblingsAcross(templates), menuLines(templates[1].source, repeatedTemplates(templates).has('a'))],
      [{ sibling: [], itemless: [] }, [1, 2]]
    );
  }
  {
    const templates = [{ key: 'inline', selector: 'app-inline', source: TWO_APART, offset: 10 }];
    const { keys, apart } = scanItemlessAcross(templates);
    check(
      'an inline template\'s hits, and the lines beside them, count from its file, through the run\'s path',
      scanSiblingsAcross(templates, { keys, apart }),
      {
        hits: [
          { site: 'inline:12', tag: 'button', key: 'common.close', via: 'label', beside: [15] },
          { site: 'inline:15', tag: 'button', key: 'common.close', via: 'label', beside: [12] },
        ],
        read: 2,
      }
    );
  }
  {
    const source = `@if (a()) {\n  ${TEXT('common.retry')}\n}\n${SIBLING('common.retry')}\n<button mat-button [attr.aria-label]="'x.keyFor' | translate: { k: 1 }">{{ 'common.retry' | translate }}</button>`;
    const templates = [{ key: 'list', selector: 'app-list', source, offset: 0 }];
    const { keys, apart } = scanItemlessAcross(templates);
    check(
      'a text-named control is read and counted beside a label-named one through the run\'s path, each hit saying where its name comes from, and one its own aria-label names is not read by its text',
      scanSiblingsAcross(templates, { keys, apart }),
      {
        hits: [
          { site: 'list:2', tag: 'button', key: 'common.retry', via: 'text', beside: [4] },
          { site: 'list:4', tag: 'button', key: 'common.retry', via: 'label', beside: [2] },
        ],
        read: 2,
      }
    );
  }
  const stamped = (key, source, offset = 0) => ({ key, selector: `app-${key}`, source, offset });
  const onPage = (templates) => {
    const { keys, apart } = scanItemlessAcross(templates);
    return scanSiblingsAcross(templates, { keys, apart })
      .hits.filter((hit) => hit.page !== undefined)
      .map(({ site, beside, page }) => [site, beside, page]);
  };
  check(
    'two children a page stamps once, under one bare key, are a pair, each reported once beside the other, on the page that stamps them: the dashboard\'s budget alert and weekly recap dismissals',
    onPage([
      stamped('page', '<app-a />\n<app-b />'),
      stamped('a', SIBLING('common.close')),
      stamped('b', `<p>recap</p>\n${SIBLING('common.close')}`),
    ]),
    [
      ['a:1', ['b:2'], 'page'],
      ['b:2', ['a:1'], 'page'],
    ]
  );
  check(
    'a page\'s own control beside a grandchild\'s, through the child that stamps it, is a pair, and so is a text-named one, and a child\'s whose text holds two keys beside the page\'s under one of them: the totals\' Retry and the list\'s, its load-error Retries among them',
    [
      onPage([
        stamped('page', `${SIBLING('common.retry')}\n<app-a />`),
        stamped('a', '<div>\n  <app-b />\n</div>'),
        stamped('b', SIBLING('common.retry')),
      ]),
      onPage([stamped('page', `${TEXT('common.retry')}\n<app-a />`), stamped('a', TEXT('common.retry'))]),
      onPage([stamped('page', `${TEXT('common.retry')}\n<app-a />`), stamped('a', "<button mat-button>{{ 'x.loadError' | translate }} · {{ 'common.retry' | translate }}</button>")]),
    ],
    [
      [
        ['b:1', ['page:1'], 'page'],
        ['page:1', ['b:1'], 'page'],
      ],
      [
        ['a:1', ['page:1'], 'page'],
        ['page:1', ['a:1'], 'page'],
      ],
      [['a:1', ['page:1'], 'page'], ['page:1', ['a:1'], 'page']],
    ]
  );
  check(
    'children a page stamps in the two arms of an @if…@else, or under two @ifs of the page that exclude each other, are no pair, and neither is a child beside the page\'s control in the other arm',
    [
      '@if (x()) {\n  <app-a />\n} @else {\n  <app-b />\n}',
      '@if (!m()) {\n  <app-a />\n}\n@if (m()) {\n  <app-b />\n}',
      `@if (x()) {\n  <app-a />\n} @else {\n  ${SIBLING('common.close')}\n}`,
    ].map((page) =>
      onPage([stamped('page', page), stamped('a', SIBLING('common.close')), stamped('b', SIBLING('common.close'))])
    ),
    [[], [], []]
  );
  check(
    'children a page stamps in an @for are the per-item rule\'s, through the run\'s path',
    siblingsAcross([
      stamped('page', '@for (r of rows(); track r) {\n  <app-a />\n  <app-b />\n}'),
      stamped('a', SIBLING('common.close')),
      stamped('b', SIBLING('common.close')),
    ]),
    { sibling: [], itemless: ['a:1', 'b:1'] }
  );
  check(
    'a child\'s arms and conditions are its own: an @else in one child is no arm of an @if in another, and !open() in one no negation of open() in another',
    [
      [
        `@if (open()) {\n  ${SIBLING('common.close')}\n} @else {\n  <p>a</p>\n}`,
        `@if (open()) {\n  <p>b</p>\n} @else {\n  ${SIBLING('common.close')}\n}`,
      ],
      [`@if (!open()) {\n  ${SIBLING('common.close')}\n}`, `@if (open()) {\n  ${SIBLING('common.close')}\n}`],
    ].map(([a, b]) => onPage([stamped('page', '<app-a />\n<app-b />'), stamped('a', a), stamped('b', b)]).map(([site]) => site)),
    [
      ['a:2', 'b:4'],
      ['a:2', 'b:2'],
    ]
  );
  const DIALOG_HEADER = (click) =>
    `<h2 mat-dialog-title>t</h2>\n<button mat-icon-button ${click} [attr.aria-label]="'common.close' | translate">x</button>`;
  const DIALOG = (stamp, footer) =>
    `${stamp}\n<mat-dialog-content>body</mat-dialog-content>\n<button mat-button ${footer}>{{ 'common.close' | translate }}</button>`;
  check(
    'a dialog header\'s close beside the footer Close is one action when the header\'s closed.emit() is bound on its stamp to the footer\'s handler, in either spelling, or both close the dialog: the note, receipt viewer and receipt images dialogs',
    [
      [DIALOG_HEADER('(click)="closed.emit()"'), DIALOG('<app-header (closed)="close()" />', '(click)="close()"')],
      [DIALOG_HEADER('(click)="closed.emit()"'), DIALOG('<app-header on-closed="close()" />', 'on-click="close()"')],
      [DIALOG_HEADER('mat-dialog-close'), DIALOG('<app-header />', 'mat-dialog-close')],
      [DIALOG_HEADER('(click)="closed.emit()"'), DIALOG('<app-relay (closed)="close()" />', '(click)="close()"')],
    ].map(([header, dialog]) =>
      onPage([
        stamped('dialog', dialog),
        stamped('header', header),
        stamped('relay', '<app-header (closed)="closed.emit()" />'),
      ])
    ),
    [[], [], [], []]
  );
  check(
    'a dialog header\'s close and a footer Close that do two things are a pair: a stamp bound to another handler, a stamp with no binding, an emit with an argument, and the child\'s own handler of the same name',
    [
      [DIALOG_HEADER('(click)="closed.emit()"'), DIALOG('<app-header (closed)="cancel()" />', '(click)="close()"')],
      [DIALOG_HEADER('(click)="closed.emit()"'), DIALOG('<app-header />', '(click)="close()"')],
      [DIALOG_HEADER('(click)="closed.emit(true)"'), DIALOG('<app-header (closed)="close()" />', '(click)="close()"')],
      [DIALOG_HEADER('(click)="close()"'), DIALOG('<app-header />', '(click)="close()"')],
    ].map(([header, dialog]) =>
      onPage([stamped('dialog', dialog), stamped('header', header)]).map(([site, beside]) => [site, beside])
    ),
    [
      [
        ['dialog:3', ['header:2']],
        ['header:2', ['dialog:3']],
      ],
      [
        ['dialog:3', ['header:2']],
        ['header:2', ['dialog:3']],
      ],
      [
        ['dialog:3', ['header:2']],
        ['header:2', ['dialog:3']],
      ],
      [
        ['dialog:3', ['header:2']],
        ['header:2', ['dialog:3']],
      ],
    ]
  );
  check(
    'two children\'s emits bound on their stamps to one handler that reads a name two blocks of the page declare apart act on two things: a pair',
    onPage([
      stamped(
        'page',
        '@if (a(); as v) {\n  <app-x (closed)="drop(v)" />\n}\n@if (b(); as v) {\n  <app-y (closed)="drop(v)" />\n}'
      ),
      stamped('x', DIALOG_HEADER('(click)="closed.emit()"')),
      stamped('y', DIALOG_HEADER('(click)="closed.emit()"')),
    ]).map(([site, beside]) => [site, beside]),
    [
      ['x:2', ['y:2']],
      ['y:2', ['x:2']],
    ]
  );
  check(
    'an inline template that stamps a child is read with it, both sites counted from their files: the receipt limit dialog and the shared dialog header',
    [
      onPage([
        stamped('limit', DIALOG('<app-header (closed)="close()" />', '(click)="close()"'), 22),
        stamped('header', DIALOG_HEADER('(click)="closed.emit()"'), 25),
      ]),
      onPage([
        stamped('limit', DIALOG('<app-header (closed)="close()" />', '(click)="dismiss()"'), 22),
        stamped('header', DIALOG_HEADER('(click)="closed.emit()"'), 25),
      ]),
    ],
    [
      [],
      [
        ['header:27', ['limit:25'], 'limit'],
        ['limit:25', ['header:27'], 'limit'],
      ],
    ]
  );
  check(
    'a pair two pages reach, one stamping the other, is reported once, on the nearer page',
    onPage([
      stamped('shell', '<app-page />'),
      stamped('page', '<app-a />\n<app-b />'),
      stamped('a', SIBLING('common.close')),
      stamped('b', SIBLING('common.close')),
    ]),
    [
      ['a:1', ['b:1'], 'page'],
      ['b:1', ['a:1'], 'page'],
    ]
  );
  check(
    'a component that stamps itself is read once around the loop',
    onPage([stamped('page', `<app-a />\n${SIBLING('common.close')}`), stamped('a', `${SIBLING('common.close')}\n<app-a />`)]),
    [
      ['a:1', ['page:2'], 'page'],
      ['page:2', ['a:1'], 'page'],
    ]
  );
  check('two components that stamp each other are read once around the loop, as one that stamps itself is: an ancestor stamped again is not read again', onPage([stamped('page', '<app-a />'), stamped('a', `${SIBLING('common.close')}\n<app-b />`), stamped('b', `${SIBLING('common.close')}\n<app-a />`)]), [['a:1', ['b:1'], 'a'], ['b:1', ['a:1'], 'a']]);
  check('a field and a button of two components on one page under one key are not set beside each other, told apart by their role as in one template, though two fields are', [onPage([stamped('page', `${TEXT('common.search')}\n<app-a />`), stamped('a', FIELD('common.search'))]), onPage([stamped('page', `${FIELD('common.search')}\n<app-a />`), stamped('a', FIELD('common.search'))])], [[], [['a:2', ['page:2'], 'page'], ['page:2', ['a:2'], 'page']]]);
  check('two components closing the dialog with a bound result of one text close it with two results, each read in its own component: a pair', onPage([stamped('page', `${FOOTER_CLOSE('[mat-dialog-close]="result"')}\n<app-a />`), stamped('a', FOOTER_CLOSE('[mat-dialog-close]="result"'))]), [['a:1', ['page:1'], 'page'], ['page:1', ['a:1'], 'page']]);
  check('the ninth rule counts the controls its hits name, each once: the shared dialog header\'s close beside the footer Close of two dialogs that stamp it and run their own handler is one control, though it has a hit on each page', (() => { const templates = [stamped('d1', DIALOG('<app-header />', '(click)="close()"')), stamped('d2', DIALOG('<app-header />', '(click)="close()"')), stamped('header', DIALOG_HEADER('(click)="closed.emit()"'))]; const { keys, apart } = scanItemlessAcross(templates); return siblingCounts(scanSiblingsAcross(templates, { keys, apart }).hits); })(), { controls: 3, byText: 2, onPage: 3 });
  check(
    'one component stamped twice by one page is read once, a limit the header lists: its two copies\' controls share one file',
    onPage([stamped('page', '<app-a />\n<app-a />'), stamped('a', SIBLING('common.close'))]),
    []
  );

  const AI_PAGE_TEMPLATE = join(SOURCE_DIR, 'features/settings/ai-settings-page/ai-settings-page.component.html');
  check(
    'the sibling hint\'s model is a binding the AI page carries; if it left the AI page, update SIBLING_MODEL',
    existsSync(AI_PAGE_TEMPLATE) && readFileSync(AI_PAGE_TEMPLATE, 'utf8').includes(`[attr.aria-label]="${SIBLING_MODEL}"`),
    true
  );
  check(
    'the sibling hint names each control by what it acts on and quotes its model',
    [siblingHint().startsWith('name each by what it acts on'), siblingHint().includes(SIBLING_MODEL)],
    [true, true]
  );
  check(
    'the sibling hint for a control named by its text has its model on the AI page too, a Test Key named by its provider; if it left the AI page, update SIBLING_TEXT_MODEL',
    existsSync(AI_PAGE_TEMPLATE) && readFileSync(AI_PAGE_TEMPLATE, 'utf8').includes(`[attr.aria-label]="${SIBLING_TEXT_MODEL}"`),
    true
  );
  check(
    'the sibling hint for a control named by its text keeps the words it shows, says what it acts on and quotes its model',
    [siblingTextHint().startsWith('keep the words it shows, add what it acts on'), siblingTextHint().includes(SIBLING_TEXT_MODEL)],
    [true, true]
  );

  const groupTags = (source) => scanUnnamedGroups(source).map((hit) => `${hit.line} ${hit.tag}`);
  check(
    'a single-choice toggle group with no name, its tag over several lines',
    groupTags('<div>\n  <mat-button-toggle-group\n    [(ngModel)]="selectedType"\n  >\n    <mat-button-toggle value="a">A</mat-button-toggle>\n  </mat-button-toggle-group>\n</div>'),
    ['2 mat-button-toggle-group']
  );
  check(
    'a radio group with no name',
    groupTags('<mat-radio-group [(ngModel)]="format">\n  <mat-radio-button value="csv">CSV</mat-radio-button>\n</mat-radio-group>'),
    ['1 mat-radio-group']
  );
  check('an element with a literal radiogroup role and no name', groupTags('<div role="radiogroup"><span role="radio">A</span></div>'), ['1 div']);
  check(
    'a radiogroup role in single quotes is read as in double quotes',
    groupTags("<div role='radiogroup'><span role=\"radio\">A</span></div>"),
    ['1 div']
  );
  check(
    'a blank aria-label or aria-labelledby names nothing',
    groupTags('<mat-button-toggle-group aria-label="">\n</mat-button-toggle-group>\n<mat-radio-group [attr.aria-labelledby]=" "></mat-radio-group>'),
    ['1 mat-button-toggle-group', '3 mat-radio-group']
  );
  check(
    'a literal multiple="false" or a [multiple] bound to false is single-choice',
    groupTags('<mat-button-toggle-group multiple="false"></mat-button-toggle-group>\n<mat-button-toggle-group [multiple]="false"></mat-button-toggle-group>'),
    ['1 mat-button-toggle-group', '2 mat-button-toggle-group']
  );
  check(
    'a group inside a block that may not render is read all the same',
    groupTags('@if (open()) {\n  <mat-button-toggle-group [value]="v()"></mat-button-toggle-group>\n}'),
    ['2 mat-button-toggle-group']
  );
  check(
    'a toggle group whose [multiple] is bound to an expression may be single, so with no name it hits, and so does an interpolated multiple',
    groupTags(
      '<mat-button-toggle-group [multiple]="many()"></mat-button-toggle-group>\n' +
        '<mat-button-toggle-group multiple="{{ many() }}"></mat-button-toggle-group>'
    ),
    ['1 mat-button-toggle-group', '2 mat-button-toggle-group']
  );
  const boundRoles = (source) => scanBoundRoles(source).map(({ line, tag, attr }) => `${line} ${tag} ${attr}`);
  check(
    '[attr.role]="radiogroup" on a div is refused, and a role bound in each spelling, at the binding\'s own line',
    boundRoles(
      `<div [attr.role]="'radiogroup'"></div>\n<span\n  class="x"\n  [role]="kind()"\n></span>\n` +
        '<i bind-attr.role="kind()"></i>\n<b bind-role="kind()"></b>\n<u role="{{ kind() }}"></u>'
    ),
    ['1 div [attr.role]', '4 span [role]', '6 i bind-attr.role', '7 b bind-role', '8 u role']
  );
  const hostRoles = (source) =>
    scanHostRoles(source).map(({ line, attr, bound }) => `${line} ${attr} ${bound ? 'bound' : 'unnamed'}`);
  check(
    'a host role="radiogroup" with no name, in a component\'s host metadata or a directive\'s, its key quoted or not, or with a blank name',
    [
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup' },\n  template: '',\n})\nexport class Period {}",
      "@Directive({\n  selector: '[appChoice]',\n  host: {\n    '(keydown)': 'onKey($event)',\n    'role': \"radiogroup\",\n  },\n})\nexport class Choice {}",
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup', 'aria-label': ' ' },\n})\nexport class Period {}",
    ].map(hostRoles),
    [['3 role unnamed'], ['5 role unnamed'], ['3 role unnamed']]
  );
  check(
    'a role bound in host metadata or by @HostBinding is refused, as one bound in a template is, and so is a host role that is no string literal',
    hostRoles(
      "@Component({\n  selector: 'app-choice',\n  host: { '[attr.role]': 'kind()', '[role]': 'kind()', role: ROLE },\n})\n" +
        "export class Choice {\n  @HostBinding('attr.role') get role() { return 'radiogroup'; }\n  @HostBinding(\"role\") other = 'group';\n}"
    ),
    ['3 [attr.role] bound', '3 [role] bound', '3 role bound', '6 [attr.role] bound', '7 [role] bound']
  );
  check(
    'a host radiogroup named only by a Renderer2 or setAttribute at run time hits, a limit: a name written imperatively is not read',
    [
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup' },\n  template: '',\n})\n" +
        "export class Period {\n  constructor() {\n    inject(Renderer2).setAttribute(inject(ElementRef).nativeElement, 'aria-label', 'Period');\n  }\n}",
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup' },\n  template: '',\n})\n" +
        'export class Period implements OnInit {\n  private readonly host = inject(ElementRef<HTMLElement>);\n' +
        "  ngOnInit() {\n    this.host.nativeElement.setAttribute('aria-label', 'Period');\n  }\n}",
    ].map(hostRoles),
    [['3 role unnamed'], ['3 role unnamed']]
  );

  check(
    'a group named in any spelling, each landing on the host the role is on',
    groupTags(
      `<mat-button-toggle-group ${GROUP_MODEL}></mat-button-toggle-group>\n` +
        '<mat-button-toggle-group aria-labelledby="theme-label"></mat-button-toggle-group>\n' +
        '<mat-radio-group aria-label="Format"></mat-radio-group>\n' +
        `<mat-radio-group aria-label="{{ 'reports.format' | translate }}"></mat-radio-group>\n` +
        `<div role="radiogroup" [aria-label]="'dashboard.period' | translate"></div>\n` +
        '<div role="radiogroup" [attr.aria-labelledby]="labelId"></div>'
    ),
    []
  );
  check(
    'a multiple toggle group renders role="group" and is not read: a literal multiple, multiple="true" or [multiple] bound to true',
    groupTags(
      '<mat-button-toggle-group multiple></mat-button-toggle-group>\n<mat-button-toggle-group multiple="true"></mat-button-toggle-group>\n' +
        '<mat-button-toggle-group [multiple]="true"></mat-button-toggle-group>'
    ),
    []
  );
  check(
    'a toggle group whose [multiple] is bound to an expression is named, harmless on a multiple group',
    groupTags(`<mat-button-toggle-group [multiple]="many()" ${GROUP_MODEL}></mat-button-toggle-group>`),
    []
  );
  check(
    'a literal role, a role inside another attribute\'s value or name, and a commented-out binding are not bound roles',
    boundRoles(
      '<div role="radiogroup" aria-label="x"></div>\n<div [title]="role"></div>\n<div data-role="{{ r }}"></div>\n' +
        '<!-- <div [attr.role]="r"></div> -->'
    ),
    []
  );
  check(
    'a host radiogroup named in host metadata in any spelling or by @HostBinding, and a host with another role, none, or one commented out beside a real entry',
    [
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup', 'aria-label': 'Period' },\n})\nexport class Period {}",
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup', '[attr.aria-labelledby]': 'labelId' },\n})\nexport class Period {}",
      "@Component({\n  selector: 'app-period',\n  host: { role: 'radiogroup' },\n})\nexport class Period {\n  @HostBinding('attr.aria-label') label = 'Period';\n}",
      "@Component({\n  selector: 'app-row',\n  host: { role: 'listitem', '(click)': 'open()' },\n})\nexport class Row {}",
      "@Component({\n  selector: 'app-shell',\n  host: {\n    // '(click)': 'open()', role: 'radiogroup',\n    '(document:keydown.escape)': 'onEscape()',\n  },\n})\nexport class Shell {}",
    ].map(hostRoles),
    [[], [], [], [], []]
  );
  check(
    'a host object outside a decorated class is not read, nor a host binding of anything but a role',
    [
      "export const server = { host: { role: 'radiogroup' } };",
      "@Component({ selector: 'app-x', templateUrl: './x.html' })\nexport class X {\n  @HostBinding('class.hidden') hidden = false;\n}",
    ].map(hostRoles),
    [[], []]
  );
  check(
    'a role written imperatively is not read, a limit: a host a Renderer2 or setAttribute makes a radiogroup at run time is not seen, and passes with no name',
    [
      "@Component({ selector: 'app-period', template: '' })\nexport class Period {\n  constructor() {\n" +
        "    inject(Renderer2).setAttribute(inject(ElementRef).nativeElement, 'role', 'radiogroup');\n  }\n}",
      "@Directive({ selector: '[appChoice]' })\nexport class Choice implements OnInit {\n" +
        '  private readonly host = inject(ElementRef<HTMLElement>);\n' +
        "  ngOnInit() {\n    this.host.nativeElement.setAttribute('role', 'radiogroup');\n  }\n}",
    ].map(hostRoles),
    [[], []]
  );
  check(
    'a toggle, a radio button and other roles are not groups',
    groupTags('<mat-button-toggle value="a">A</mat-button-toggle>\n<mat-radio-button value="b">B</mat-radio-button>\n<div role="group"></div>'),
    []
  );
  check('a commented-out group is no group', groupTags('<!-- <mat-button-toggle-group></mat-button-toggle-group> -->'), []);

  const CATEGORY_MANAGER_TEMPLATE = join(SOURCE_DIR, 'features/settings/category-manager/category-manager.component.html');
  check(
    'the group hint\'s model is a binding the category manager carries; if it left the category manager, update GROUP_MODEL',
    existsSync(CATEGORY_MANAGER_TEMPLATE) && readFileSync(CATEGORY_MANAGER_TEMPLATE, 'utf8').includes(GROUP_MODEL),
    true
  );
  check(
    'the group hint asks for a name that says what is chosen and quotes its model',
    [groupHint().startsWith('name the group with a key that says what it chooses'), groupHint().includes(GROUP_MODEL)],
    [true, true]
  );

  /**
   * Small catalogs for the eleventh rule, from rows `{ key: [en, ja, tc] }`, a
   * value left undefined where that catalog lacks the key.
   */
  const catalogsOf = (rows) => {
    const catalogs = { en: {}, ja: {}, tc: {} };
    for (const [key, values] of Object.entries(rows)) {
      Object.keys(catalogs).forEach((locale, i) => {
        if (values[i] === undefined) return;
        const parts = key.split('.');
        const parent = parts.slice(0, -1).reduce((node, part) => (node[part] ??= {}), catalogs[locale]);
        parent[parts.at(-1)] = values[i];
      });
    }
    return catalogs;
  };
  /** The eleventh rule's hits over `source` and the catalogs `rows` give, each `line locale key shown`, sorted. */
  const labelHits = (source, rows) =>
    scanLabelInName(source, catalogsOf(rows))
      .map(({ line, locale, key, shown }) => `${line} ${locale} ${key} ${shown}`)
      .sort();
  const VIEW_ROWS = {
    't.view': ['View transactions', '取引を表示', '檢視交易'],
    't.viewNamed': ['View transactions for {{name}}', '「{{name}}」の取引を表示', '檢視「{{name}}」的交易'],
  };
  const VIEW_BUTTON = `<button [attr.aria-label]="'t.viewNamed' | translate: { name: goal.name }">{{ 't.view' | translate }}</button>`;
  const ROW_ROWS = {
    'r.hide': ['Hide rows', '行を隠す', '隱藏列'],
    'r.show': ['Show rows', '行を表示', '顯示列'],
    'r.busy': ['Loading rows', '行を読み込み中', '正在載入列'],
    'r.hideNamed': ['Hide rows: {{name}}', '「{{name}}」の行を隠す', '隱藏列：「{{name}}」'],
    'r.showNamed': ['Show rows: {{name}}', '「{{name}}」の行を表示', '顯示列：「{{name}}」'],
    'r.busyNamed': ['Loading rows: {{name}}', '「{{name}}」の行を読み込み中', '正在載入列：「{{name}}」'],
    'r.hideNamedWith': ['Hide rows: {{name}} ({{detail}})', '「{{name}}」（{{detail}}）の行を隠す', '隱藏列：「{{name}}」（{{detail}}）'],
    'r.showNamedWith': ['Show rows: {{name}} ({{detail}})', '「{{name}}」（{{detail}}）の行を表示', '顯示列：「{{name}}」（{{detail}}）'],
  };
  const ROWS_LABEL = `(open() ? 'r.hideNamed' : 'r.showNamed') | translate: { name: n }`;
  check(
    'a name that splits the shown words fails in that locale only: tc 檢視「x」的交易 beside 檢視交易, where en and ja hold them',
    labelHits(VIEW_BUTTON, VIEW_ROWS),
    ['1 tc t.viewNamed t.view']
  );
  check(
    'a name that holds the shown words only inside a longer word does not hold them: "Edit" in "Credit card"',
    labelHits(
      `<button [attr.aria-label]="'c.card' | translate">{{ 'c.edit' | translate }}</button>`,
      { 'c.edit': ['Edit', '編集', '編輯'], 'c.card': ['Credit card', 'カードを編集', '編輯卡片'] }
    ),
    ['1 en c.card c.edit']
  );
  check(
    'a placeholder is words the control shows, held in place: "Pay {{name}}" is not held by "Pay rent to {{name}}"',
    labelHits(`<button [attr.aria-label]="'b.payRent' | translate: { name: p }">{{ 'b.pay' | translate: { name: p } }}</button>`, {
      'b.pay': ['Pay {{name}}', '{{name}}に支払う', '支付給 {{name}}'],
      'b.payRent': ['Pay rent to {{name}}', '{{name}}に家賃を支払う', '支付房租給 {{name}}'],
    }),
    ['1 en b.payRent b.pay', '1 ja b.payRent b.pay', '1 tc b.payRent b.pay']
  );
  check(
    'a label null in one state is read in the other, beside words outside every block, which show in both, at the label\'s line',
    labelHits(
      `<button\n  [attr.aria-label]="busy() ? ('s.saving' | translate) : null"\n>\n  {{ 's.save' | translate }}\n</button>`,
      { 's.save': ['Save', '保存', '儲存'], 's.saving': ['Saving changes', '変更を保存中', '正在儲存變更'] }
    ),
    ['2 en s.saving s.save']
  );
  check(
    'each key a control shows is held on its own, in each block the label speaks beside: Show less, and a load error beside Retry',
    [
      `<button [attr.aria-label]="'m.named' | translate">\n  @if (more()) {\n    {{ 'm.more' | translate }}\n  } @else {\n    {{ 'm.less' | translate }}\n  }\n</button>`,
      `<button [attr.aria-label]="'m.retryNamed' | translate">{{ 'm.error' | translate }} {{ 'm.retry' | translate }}</button>`,
    ].map((source) =>
      labelHits(source, {
        'm.more': ['Show more', 'さらに表示', '顯示更多'],
        'm.less': ['Show less', '表示を減らす', '顯示較少'],
        'm.named': ['Show more of the list', 'リストをさらに表示', '顯示更多清單'],
        'm.error': ["Couldn't load", '読み込めません', '無法載入'],
        'm.retry': ['Retry', '再試行', '重試'],
        'm.retryNamed': ['Retry loading transactions', '取引の読み込みを再試行', '重試載入交易'],
      })
    ),
    [
      ['1 en m.named m.less', '1 ja m.named m.less', '1 tc m.named m.less'],
      ['1 en m.retryNamed m.error', '1 ja m.retryNamed m.error', '1 tc m.retryNamed m.error'],
    ]
  );
  check(
    'ternary branches on two conditions that read apart are each set beside each: every pair is compared',
    labelHits(`<button [attr.aria-label]="${ROWS_LABEL}">{{ (shown() ? 'r.hide' : 'r.show') | translate }}</button>`, ROW_ROWS),
    [
      '1 en r.hideNamed r.show',
      '1 en r.showNamed r.hide',
      '1 ja r.hideNamed r.show',
      '1 ja r.showNamed r.hide',
      '1 tc r.hideNamed r.show',
      '1 tc r.showNamed r.hide',
    ]
  );
  check(
    'a plain name beside a plural is held to every member, and a plural beside a plain shown text in each',
    [
      `<button [attr.aria-label]="'p.rowsGone' | translate: { count: n, name: f }">{{ 'p.rows' | translate: { count: n } }}</button>`,
      `<button [attr.aria-label]="'p.rowsFrom' | translate: { count: n, name: f }">{{ 'p.delete' | translate }}</button>`,
    ].map((source) =>
      labelHits(source, {
        'p.rows': [{ one: 'Delete {{count}} row', other: 'Delete {{count}} rows' }, '{{count}}行を削除', '刪除 {{count}} 列'],
        'p.rowsGone': ['Delete {{count}} row from {{name}}', '「{{name}}」から{{count}}行を削除', '從「{{name}}」刪除 {{count}} 列'],
        'p.rowsFrom': [
          { one: 'Delete {{count}} row from {{name}}', other: 'Remove {{count}} rows from {{name}}' },
          '「{{name}}」から{{count}}行を削除',
          '從「{{name}}」刪除 {{count}} 列',
        ],
        'p.delete': ['Delete', '削除', '刪除'],
      })
    ),
    [['1 en p.rowsGone p.rows'], ['1 en p.rowsFrom p.delete']]
  );
  check(
    'a name reaches the control in the spellings the eighth rule reads: a toggle\'s [aria-label] input, a chip\'s aria-label and a plain control\'s [attr.aria-label], and not a toggle\'s or a chip\'s [attr.aria-label]',
    labelHits(
      [
        `<mat-slide-toggle [attr.aria-label]="'x.named' | translate">{{ 'x.shown' | translate }}</mat-slide-toggle>`,
        `<mat-slide-toggle [aria-label]="'x.named' | translate">{{ 'x.shown' | translate }}</mat-slide-toggle>`,
        `<mat-chip-option [attr.aria-label]="'x.named' | translate">{{ 'x.shown' | translate }}</mat-chip-option>`,
        `<mat-chip-option aria-label="{{ 'x.named' | translate }}">{{ 'x.shown' | translate }}</mat-chip-option>`,
        `<div role="button" [attr.aria-label]="'x.named' | translate">{{ 'x.shown' | translate }}</div>`,
      ].join('\n'),
      { 'x.shown': ['High contrast', 'ハイコントラスト', '高對比'], 'x.named': ['Stronger colours', 'コントラストを強める', '加強對比'] }
    ),
    [
      '2 en x.named x.shown',
      '2 ja x.named x.shown',
      '2 tc x.named x.shown',
      '4 en x.named x.shown',
      '4 ja x.named x.shown',
      '4 tc x.named x.shown',
      '5 en x.named x.shown',
      '5 ja x.named x.shown',
      '5 tc x.named x.shown',
    ]
  );
  check(
    'a name that holds the shown words in each locale passes: tc 檢視交易：「x」 keeps 檢視交易 whole',
    labelHits(VIEW_BUTTON, { ...VIEW_ROWS, 't.viewNamed': [...VIEW_ROWS['t.viewNamed'].slice(0, 2), '檢視交易：「{{name}}」'] }),
    []
  );
  check(
    'placeholders are kept literal on both sides: the import record\'s View transactions holds its count where it stands',
    labelHits(
      '<button\n  [attr.aria-label]="\n    \'i.viewFrom\'\n      | translate: { count: item.ids.length, name: item.fileName, date: formatDate(item.importedAt) }\n  "\n>\n' +
        "  {{ 'i.view' | translate: { count: item.ids.length } }}\n</button>",
      {
        'i.view': ['View transactions ({{count}})', '{{count}}件の取引を表示', '查看 {{count}} 筆交易'],
        'i.viewFrom': [
          'View transactions ({{count}}) from {{name}} ({{date}})',
          '「{{name}}」（{{date}}）の{{count}}件の取引を表示',
          '查看 {{count}} 筆交易：「{{name}}」（{{date}}）',
        ],
      }
    ),
    []
  );
  check(
    'a label null in a state is not read in that state: the camera\'s process button and the form\'s submit, whose label speaks only while a spinner shows',
    [
      '<button\n  [attr.aria-busy]="isProcessing()"\n' +
        `  [attr.aria-label]="isProcessing() ? (imageCount() > 1 ? ('c.processMany' | translate) : ('c.process' | translate)) : null"\n>\n` +
        '  @if (isProcessing()) {\n    <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>\n  } @else {\n' +
        "    @if (imageCount() > 1) {\n      {{ 'c.processMany' | translate }}\n    } @else {\n      {{ 'c.process' | translate }}\n    }\n  }\n</button>",
      '<button\n  type="submit"\n' +
        `  [attr.aria-label]="isSubmitting() ? (data.mode === 'add' ? ('f.add' | translate) : ('f.save' | translate)) : null"\n>\n` +
        '  @if (isSubmitting()) {\n    <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>\n  } @else {\n' +
        "    {{ data.mode === 'add' ? ('f.add' | translate) : ('f.save' | translate) }}\n  }\n</button>",
    ].map((source) =>
      labelHits(source, {
        'c.process': ['Process with AI', 'AIで処理', '使用 AI 處理'],
        'c.processMany': ['Process all with AI', 'すべてAIで処理', '使用 AI 處理全部'],
        'f.add': ['Add transaction', '取引を追加', '新增交易'],
        'f.save': ['Save changes', '変更を保存', '儲存變更'],
      })
    ),
    [[], []]
  );
  check(
    'ternary branches and blocks are paired by a condition that reads alike, or by its negation, nested or in an @else if: the insight card\'s Show and Hide',
    [
      `<button [attr.aria-label]="${ROWS_LABEL}">{{ (open() ? 'r.hide' : 'r.show') | translate }}</button>`,
      `<button [attr.aria-label]="${ROWS_LABEL}">@if (open()) { {{ 'r.hide' | translate }} } @else { {{ 'r.show' | translate }} }</button>`,
      `<button [attr.aria-label]="!open() ? ('r.showNamed' | translate: { name: n }) : ('r.hideNamed' | translate: { name: n })">` +
        `@if (open()) { {{ 'r.hide' | translate }} } @else { {{ 'r.show' | translate }} }</button>`,
      '<button [attr.aria-label]="\n  (open()\n    ? (detail() ? \'r.hideNamedWith\' : \'r.hideNamed\')\n    : (detail() ? \'r.showNamedWith\' : \'r.showNamed\'))\n' +
        "    | translate: { name: n, detail: d }\n\">{{ (open() ? 'r.hide' : 'r.show') | translate }}</button>",
      `<button [attr.aria-label]="open() ? ('r.hideNamed' | translate: { name: n }) : busy() ? ('r.busyNamed' | translate: { name: n }) : ('r.showNamed' | translate: { name: n })">` +
        "@if (open()) { {{ 'r.hide' | translate }} } @else if (busy()) { {{ 'r.busy' | translate }} } @else { {{ 'r.show' | translate }} }</button>",
    ].map((source) => labelHits(source, ROW_ROWS)),
    [[], [], [], [], []]
  );
  check(
    'a plural is compared by category: "Delete {{count}} row" in the one form, "Delete {{count}} rows" in the other',
    labelHits(`<button [attr.aria-label]="'p.rowsFrom' | translate: { count: n, name: f }">{{ 'p.rows' | translate: { count: n } }}</button>`, {
      'p.rows': [{ one: 'Delete {{count}} row', other: 'Delete {{count}} rows' }, '{{count}}行を削除', '刪除 {{count}} 列'],
      'p.rowsFrom': [
        { one: 'Delete {{count}} row from {{name}}', other: 'Delete {{count}} rows from {{name}}' },
        '「{{name}}」から{{count}}行を削除',
        '從「{{name}}」刪除 {{count}} 列',
      ],
    }),
    []
  );
  check(
    'a plural that lacks a category beside one that holds it is read there as its other, on either side, as TranslationService picks a member: a name of rows from {{name}} lacks the row the one form shows, and a name of row shows no rows',
    [
      {
        'p.rows': [{ one: 'Delete {{count}} row', other: 'Delete {{count}} rows' }, '{{count}}行を削除', '刪除 {{count}} 列'],
        'p.rowsFrom': [{ other: 'Delete {{count}} rows from {{name}}' }, '「{{name}}」から{{count}}行を削除', '從「{{name}}」刪除 {{count}} 列'],
      },
      {
        'p.rows': [{ other: 'Delete {{count}} rows' }, '{{count}}行を削除', '刪除 {{count}} 列'],
        'p.rowsFrom': [
          { one: 'Delete {{count}} row from {{name}}', other: 'Delete {{count}} rows from {{name}}' },
          '「{{name}}」から{{count}}行を削除',
          '從「{{name}}」刪除 {{count}} 列',
        ],
      },
    ].map((rows) =>
      scanLabelInName(
        `<button [attr.aria-label]="'p.rowsFrom' | translate: { count: n, name: f }">{{ 'p.rows' | translate: { count: n } }}</button>`,
        catalogsOf(rows)
      ).map(({ locale, reads, shows }) => `${locale} ${reads} | ${shows}`)
    ),
    [
      ['en Delete {{count}} rows from {{name}} | Delete {{count}} row'],
      ['en Delete {{count}} row from {{name}} | Delete {{count}} rows'],
    ]
  );
  check(
    'a trailing ellipsis is folded on both sides: Search… shows the word Search transactions... holds',
    labelHits(`<button [attr.aria-label]="'e.searchAll' | translate">{{ 'e.search' | translate }}</button>`, {
      'e.search': ['Search…', '検索...', '搜尋…'],
      'e.searchAll': ['Search transactions...', '取引を検索…', '搜尋交易'],
    }),
    []
  );
  const EDGE_ROWS = {
    'q.notes': ['Notes:', 'メモ：', '備註：'],
    'q.notesFor': ['Notes for {{description}}', '「{{description}}」のメモ', '「{{description}}」的備註'],
    'q.add': ['+ Add', '＋ 追加', '+ 新增'],
    'q.addOne': ['Add a transaction', '取引を追加', '新增交易'],
    'q.next': ['Next ›', '次 ›', '下一頁 ›'],
    'q.nextPage': ['Next page', '次のページ', '下一頁'],
    'q.retry': ['Retry?', '再試行？', '重試？'],
    'q.retryTotals': ['Retry loading totals', '合計の読み込みを再試行', '重試載入總計'],
    'q.cross': ['×', '×', '×'],
    'q.close': ['Close', '閉じる', '關閉'],
    'q.notesToday': ['Notes: today', 'メモ：今日', '備註：今天'],
    'q.notesTodayFor': ['Notes today', '今日のメモ', '今天的備註'],
  };
  check(
    'marks a voice user does not say are folded at the edges of both sentences, a colon, a leading plus, an arrow and a question mark, in their full-width forms too, and shown words with no letter or digit are not held to the name, but a mark inside the words stands: Notes: is held by Notes for {{description}}, a lone × by Close',
    readLabelInName(
      [
        `<button [attr.aria-label]="'q.notesFor' | translate: { description: d }">{{ 'q.notes' | translate }}</button>`,
        `<button aria-label="{{ 'q.addOne' | translate }}">{{ 'q.add' | translate }}</button>`,
        `<button aria-label="{{ 'q.nextPage' | translate }}">{{ 'q.next' | translate }}</button>`,
        `<button aria-label="{{ 'q.retryTotals' | translate }}">{{ 'q.retry' | translate }}</button>`,
        `<button aria-label="{{ 'q.close' | translate }}">{{ 'q.cross' | translate }}</button>`,
        `<button aria-label="{{ 'q.notesTodayFor' | translate }}">{{ 'q.notesToday' | translate }}</button>`,
      ].join('\n'),
      catalogsOf(EDGE_ROWS)
    ).map(({ line, pairs, hits }) => `${line} ${pairs} ${hits.map(({ locale }) => locale).join(' ')}`.trim()),
    ['1 1', '2 1', '3 1', '4 1', '5 1', '6 1 en ja tc']
  );
  check(
    'shown words that fold to nothing are not held to the name and throw nothing: an ellipsis alone',
    (() => {
      try {
        return labelHits(`<button aria-label="{{ 'q.close' | translate }}">{{ 'q.more' | translate }}</button>`, {
          ...EDGE_ROWS,
          'q.more': ['…', '...', '…'],
        });
      } catch (error) {
        return error.message;
      }
    })(),
    []
  );
  check(
    'words are compared as the catalogs write them, past the marks at the edges, a limit: a space between Latin and kana, a full-width letter, a space between Latin and Han, another okurigana and a curly apostrophe read as other words, while a trailing stop is folded',
    labelHits(
      [
        `<button aria-label="{{ 'w.processNamed' | translate }}">{{ 'w.process' | translate }}</button>`,
        `<button aria-label="{{ 'w.keyNamed' | translate }}">{{ 'w.key' | translate }}</button>`,
        `<button aria-label="{{ 'w.revokeNamed' | translate }}">{{ 'w.revoke' | translate }}</button>`,
        `<button aria-label="{{ 'w.discardNamed' | translate }}">{{ 'w.discard' | translate }}</button>`,
        `<button aria-label="{{ 'w.retryNamed' | translate }}">{{ 'w.retry' | translate }}</button>`,
      ].join('\n'),
      {
        'w.process': ['Process with AI', 'AIで処理', '使用 AI 處理'],
        'w.processNamed': ['Process with AI', 'AI で処理', '使用 AI 處理'],
        'w.key': ['Get an API key', 'APIキーを取得', '取得 API 金鑰'],
        'w.keyNamed': ['Get an API key for Gemini', 'ＡＰＩキーを取得', '取得API金鑰'],
        'w.revoke': ['Revoke', '取り消す', '撤銷'],
        'w.revokeNamed': ['Revoke the invite', '招待を取消す', '撤銷邀請'],
        'w.discard': ["Don't save", '保存しない', '不儲存'],
        'w.discardNamed': ['Don’t save changes', '変更を保存しない', '不儲存變更'],
        'w.retry': ['Retry.', '再試行。', '重試。'],
        'w.retryNamed': ['Retry loading', '読み込みを再試行', '重試載入'],
      }
    ),
    [
      '1 ja w.processNamed w.process',
      '2 ja w.keyNamed w.key',
      '2 tc w.keyNamed w.key',
      '3 ja w.revokeNamed w.revoke',
      '4 en w.discardNamed w.discard',
    ]
  );
  check(
    'a name built in TypeScript, bound to a member or written as a literal word is not read: a method, a member, a fallback, and a literal word',
    labelHits(
      [
        `<button [attr.aria-label]="splitLabel(row)">{{ 'p.split' | translate }}</button>`,
        `<mat-button-toggle value="expense" [aria-label]="typeButtonLabel('expense')">{{ 'p.expense' | translate }}</mat-button-toggle>`,
        `<button [attr.aria-label]="label">{{ 'p.split' | translate }}</button>`,
        `<button [attr.aria-label]="label() || ('p.other' | translate)">{{ 'p.split' | translate }}</button>`,
        `<button aria-label="Other">{{ 'p.split' | translate }}</button>`,
      ].join('\n'),
      { 'p.split': ['Split', '分割', '拆分'], 'p.expense': ['Expense', '支出', '支出'], 'p.other': ['Something else', '別のもの', '其他'] }
    ),
    []
  );
  check(
    'a label branch that is a method\'s or a member\'s value is a name built in TypeScript, not read in its state, while the key beside it is read in its own: each button pairs its key with the words it shows in that key\'s state, and the words it shows while a method or a member names it with no name',
    readLabelInName(
      [
        `<button [attr.aria-label]="busy() ? progressLabel() : ('s.saveNamed' | translate: { name: n })">` +
          "@if (busy()) { {{ 's.saving' | translate }} } @else { {{ 's.save' | translate }} }</button>",
        `<button [attr.aria-label]="busy() ? ('s.savingNamed' | translate: { name: n }) : label">` +
          "@if (busy()) { {{ 's.saving' | translate }} } @else { {{ 's.save' | translate }} }</button>",
      ].join('\n'),
      catalogsOf({
        's.save': ['Save', '保存', '儲存'],
        's.saving': ['Saving', '保存中', '儲存中'],
        's.saveNamed': ['Save {{name}}', '{{name}}を保存', '儲存{{name}}'],
        's.savingNamed': ['Still saving {{name}}', '{{name}}を保存中', '正在儲存中：{{name}}'],
      })
    ).map(({ line, labels, shown, pairs, hits }) => ({ line, labels, shown, pairs, hits: hits.map(({ locale }) => locale) })),
    [
      { line: 1, labels: ['s.saveNamed'], shown: ['s.saving', 's.save'], pairs: 1, hits: [] },
      { line: 2, labels: ['s.savingNamed'], shown: ['s.saving', 's.save'], pairs: 1, hits: [] },
    ]
  );
  check(
    'a field\'s placeholder is no words it shows: a search input in a field with no mat-label and a notes box outside one',
    labelHits(
      `<mat-form-field>\n  <input matInput [attr.aria-label]="'s.searchLabel' | translate" [placeholder]="'s.search' | translate" />\n</mat-form-field>\n` +
        `<textarea matInput [attr.aria-label]="'s.notesLabel' | translate" placeholder="{{ 's.notes' | translate }}"></textarea>`,
      {
        's.search': ['Search', '検索', '搜尋'],
        's.searchLabel': ['Find a transaction', '取引を探す', '尋找交易'],
        's.notes': ['Notes', 'メモ', '備註'],
        's.notesLabel': ['Comments', 'コメント', '評論'],
      }
    ),
    []
  );
  const FIELD_ROWS = {
    'a.search': ['Search', '検索', '搜尋'],
    'a.find': ['Find a transaction', '取引を探す', '尋找交易'],
    'a.searchIn': ['Search in transactions', '取引を検索', '搜尋交易'],
    'a.ph': ['Type a word', '単語を入力', '輸入字詞'],
  };
  check(
    'a field shows its mat-label, the label MatFormField renders for its control, so an aria-label on the control is held to it and not to the placeholder: Find a transaction lacks the Search shown above it, Search in transactions holds it',
    labelHits(
      `<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n` +
        `  <input matInput aria-label="{{ 'a.find' | translate }}" placeholder="{{ 'a.ph' | translate }}" />\n</mat-form-field>\n` +
        `<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n` +
        `  <mat-select [aria-label]="'a.searchIn' | translate"></mat-select>\n</mat-form-field>`,
      FIELD_ROWS
    ),
    ['3 en a.find a.search', '3 ja a.find a.search', '3 tc a.find a.search']
  );
  check(
    'a field is read only where its innermost mat-form-field holds one mat-label and one control an aria-label names: not a date range\'s two inputs, two labels, a control an aria-labelledby names, or one its mat-label names',
    labelHits(
      [
        `<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n  <mat-date-range-input>\n` +
          `    <input matStartDate aria-label="{{ 'a.find' | translate }}" />\n    <input matEndDate aria-label="{{ 'a.find' | translate }}" />\n` +
          `  </mat-date-range-input>\n</mat-form-field>`,
        `<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n  <mat-label>{{ 'a.ph' | translate }}</mat-label>\n` +
          `  <input matInput aria-label="{{ 'a.find' | translate }}" />\n</mat-form-field>`,
        `<span id="find-label">{{ 'a.find' | translate }}</span>\n<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n` +
          `  <input matInput aria-labelledby="find-label" />\n</mat-form-field>`,
        `<mat-form-field>\n  <mat-label>{{ 'a.search' | translate }}</mat-label>\n  <input matInput [placeholder]="'a.ph' | translate" />\n</mat-form-field>`,
      ].join('\n'),
      FIELD_ROWS
    ),
    []
  );
  const HIDDEN_ROWS = {
    'h.shown': ['Retry', '再試行', '重試'],
    'h.named': ['Retry loading totals', '合計の取得を再試行', '重試取得總計'],
    'h.icon': ['refresh', 'refresh', 'refresh'],
    'h.hidden': ['Unavailable', '利用不可', '無法使用'],
  };
  check(
    'a mat-icon\'s ligature is no words its control shows, and an element an aria-hidden takes out of the name shows its words all the same, literal or bound: Unavailable beside Retry is held to the name',
    labelHits(
      `<button [attr.aria-label]="'h.named' | translate">\n  <mat-icon>{{ 'h.icon' | translate }}</mat-icon>\n` +
        `  <span aria-hidden="true">{{ 'h.hidden' | translate }}</span>\n  {{ 'h.shown' | translate }}\n</button>\n` +
        `<button [attr.aria-label]="'h.named' | translate">\n` +
        `  <span [attr.aria-hidden]="quiet()">{{ 'h.hidden' | translate }}</span>\n  {{ 'h.shown' | translate }}\n</button>`,
      HIDDEN_ROWS
    ),
    [
      '1 en h.named h.hidden',
      '1 ja h.named h.hidden',
      '1 tc h.named h.hidden',
      '6 en h.named h.hidden',
      '6 ja h.named h.hidden',
      '6 tc h.named h.hidden',
    ]
  );
  check(
    'a control a literal aria-hidden="true" hides, on itself or around it, has no name to hold and is not read',
    labelHits(
      `<div aria-hidden="true">\n  <button tabindex="-1" [attr.aria-label]="'h.named' | translate">{{ 'h.hidden' | translate }}</button>\n</div>\n` +
        `<button aria-hidden="true" tabindex="-1" [attr.aria-label]="'h.named' | translate">{{ 'h.hidden' | translate }}</button>`,
      HIDDEN_ROWS
    ),
    []
  );
  const SIGHT_ROWS = {
    'a.close': ['Close', '閉じる', '關閉'],
    'a.closeDialog': ['Dismiss dialog', 'ダイアログを消す', '關閉對話框'],
  };
  check(
    'words an element whose literal class is cdk-visually-hidden or sr-only holds, on itself or around it, are no words its control shows, though they stand in its name; a class bound or written as a variant is read as showing',
    labelHits(
      [
        `<button aria-label="{{ 'a.close' | translate }}">\n  <mat-icon>close</mat-icon>\n  <span class="cdk-visually-hidden">{{ 'a.closeDialog' | translate }}</span>\n</button>`,
        `<button aria-label="{{ 'a.close' | translate }}"><span class="label sr-only"><b>{{ 'a.closeDialog' | translate }}</b></span></button>`,
        `<button class="cdk-visually-hidden" aria-label="{{ 'a.close' | translate }}">{{ 'a.closeDialog' | translate }}</button>`,
        `<button aria-label="{{ 'a.close' | translate }}"><span class="label">{{ 'a.closeDialog' | translate }}</span></button>`,
        `<button aria-label="{{ 'a.close' | translate }}"><span [class.cdk-visually-hidden]="narrow()">{{ 'a.closeDialog' | translate }}</span></button>`,
        `<button aria-label="{{ 'a.close' | translate }}"><span class="md:sr-only">{{ 'a.closeDialog' | translate }}</span></button>`,
      ].join('\n'),
      SIGHT_ROWS
    ),
    [
      '7 en a.close a.closeDialog',
      '7 ja a.close a.closeDialog',
      '7 tc a.close a.closeDialog',
      '8 en a.close a.closeDialog',
      '8 ja a.close a.closeDialog',
      '8 tc a.close a.closeDialog',
      '9 en a.close a.closeDialog',
      '9 ja a.close a.closeDialog',
      '9 tc a.close a.closeDialog',
    ]
  );
  const CHIP_ROWS = {
    'b.x': ['Close', '閉じる', '關閉'],
    'b.y': ['Close panel', 'パネルを閉じる', '關閉面板'],
    'b.s': ['Remove', '削除', '移除'],
  };
  check(
    'what a chip projects into a cell of its own, outside the action its name lands on, is no words that action shows: a remove button, a trailing icon and a chip row\'s edit button written directly inside it; one written deeper, an edit button in a chip option, and a control inside an element with a button\'s role are read as the outer one\'s words',
    labelHits(
      [
        `<mat-chip-row aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }}<button matChipRemove>{{ 'b.s' | translate }}</button></mat-chip-row>`,
        `<mat-chip-option aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }} @if (removable) { <span matChipTrailingIcon>{{ 'b.s' | translate }}</span> }</mat-chip-option>`,
        `<mat-chip-row aria-label="{{ 'b.y' | translate }}"><button matChipEdit>{{ 'b.s' | translate }}</button>{{ 'b.x' | translate }}</mat-chip-row>`,
        `<mat-basic-chip-row aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }}<mat-chip-trailing-icon>{{ 'b.s' | translate }}</mat-chip-trailing-icon></mat-basic-chip-row>`,
        `<mat-chip-option aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }}<span><button matChipRemove>{{ 'b.s' | translate }}</button></span></mat-chip-option>`,
        `<mat-chip-option aria-label="{{ 'b.y' | translate }}"><button matChipEdit>{{ 'b.s' | translate }}</button>{{ 'b.x' | translate }}</mat-chip-option>`,
        `<div role="button" aria-label="{{ 'b.y' | translate }}">{{ 'b.x' | translate }}<button>{{ 'b.s' | translate }}</button></div>`,
      ].join('\n'),
      CHIP_ROWS
    ),
    [
      '5 en b.y b.s',
      '5 ja b.y b.s',
      '5 tc b.y b.s',
      '6 en b.y b.s',
      '6 ja b.y b.s',
      '6 tc b.y b.s',
      '7 en b.y b.s',
      '7 ja b.y b.s',
      '7 tc b.y b.s',
    ]
  );
  check(
    'an aria-label beside an aria-labelledby is not the name, and is not read',
    labelHits(
      `<button aria-labelledby="totals-label" [attr.aria-label]="'x.named' | translate">{{ 'x.shown' | translate }}</button>`,
      { 'x.shown': ['High contrast', 'ハイコントラスト', '高對比'], 'x.named': ['Stronger colours', 'コントラストを強める', '加強對比'] }
    ),
    []
  );
  check(
    'a key a catalog lacks is not read in that locale, which check-i18n.mjs reports: tc without the name passes here',
    labelHits(VIEW_BUTTON, { ...VIEW_ROWS, 't.viewNamed': [...VIEW_ROWS['t.viewNamed'].slice(0, 2), undefined] }),
    []
  );
  check(
    'shown words that are no catalog key are not read: an item\'s own words, and a key the item holds',
    labelHits(
      `<button [attr.aria-label]="'d.named' | translate">{{ row.description }}</button>\n` +
        `<button [attr.aria-label]="'d.named' | translate">{{ category.name | translate }}</button>`,
      {
        'd.named': ['Edit the description', '説明を編集', '編輯說明'],
        'row.description': ['Coffee', 'コーヒー', '咖啡'],
        'category.name': ['Groceries', '食料品', '日用品'],
      }
    ),
    []
  );
  check(
    'the eleventh rule reads each control that quotes keys in its name and in its words, however its states pair, and counts the pairs that can show together',
    (() => {
      const reads = readLabelInName(
        `${VIEW_BUTTON}\n` +
          `<button [attr.aria-label]="busy() ? ('s.saving' | translate) : null">@if (busy()) { <mat-spinner aria-hidden="true"></mat-spinner> } @else { {{ 's.save' | translate }} }</button>\n` +
          `<button [attr.aria-label]="splitLabel(row)">{{ 'p.split' | translate }}</button>\n` +
          `<button [attr.aria-label]="'p.split' | translate"><mat-icon>call_split</mat-icon></button>`,
        catalogsOf({ ...VIEW_ROWS, 's.save': ['Save', '保存', '儲存'], 's.saving': ['Saving', '保存中', '儲存中'] })
      );
      return reads.map(({ line, labels, shown, pairs }) => ({ line, labels, shown, pairs }));
    })(),
    [
      { line: 1, labels: ['t.viewNamed'], shown: ['t.view'], pairs: 1 },
      { line: 2, labels: ['s.saving'], shown: ['s.save'], pairs: 0 },
    ]
  );
  const SLOT_ROWS = {
    'e.edit': ['Edit', '編集', '編輯'],
    'e.editNamed': ['Edit{{description}}', '{{description}}を編集', '編輯{{description}}'],
    'e.editNow': ['Edit now', '今すぐ編集', '立即編輯'],
    'e.editNowNamed': ['Edit{{description}} now', '{{description}}を今すぐ編集', '立即編輯{{description}}'],
    'b.pay': ['Pay {{name}}', '{{name}}に支払う', '支付給 {{name}}'],
    'b.payNow': ['Pay {{name}} now', '今すぐ{{name}}に支払う', '立即支付給 {{name}}'],
  };
  check(
    'a placeholder is read as a word of letters, so one glued to a letter splits the word beside it as the words that fill it do, and one beside a Han or kana character stands apart: en Edit{{description}} does not hold Edit, ja {{description}}を編集 and tc 編輯{{description}} hold theirs',
    labelHits(
      `<button [attr.aria-label]="'e.editNamed' | translate: { description: d }">{{ 'e.edit' | translate }}</button>`,
      SLOT_ROWS
    ),
    ['1 en e.editNamed e.edit']
  );
  check(
    'a placeholder the name fills from another expression than the words its control shows is read as the same words, a limit: Pay {{name}} now with the payee holds the Pay {{name}} its button shows with another',
    labelHits(
      `<button [attr.aria-label]="'b.payNow' | translate: { name: payee }">{{ 'b.pay' | translate: { name: other } }}</button>`,
      SLOT_ROWS
    ),
    []
  );
  check(
    'every hit names the shown words its name lacks, a placeholder read as the hold reads it, and the category a plural is read in: tc 檢視「x」的交易 lacks 檢視交易, en Edit{{description}} now lacks Edit, and en Remove {{count}} rows lacks Delete in the other form',
    [
      scanLabelInName(VIEW_BUTTON, catalogsOf(VIEW_ROWS)),
      scanLabelInName(
        `<button [attr.aria-label]="'e.editNowNamed' | translate: { description: d }">{{ 'e.editNow' | translate }}</button>`,
        catalogsOf(SLOT_ROWS)
      ),
      scanLabelInName(
        `<button [attr.aria-label]="'p.rowsFrom' | translate: { count: n, name: f }">{{ 'p.delete' | translate }}</button>`,
        catalogsOf({
          'p.rowsFrom': [
            { one: 'Delete {{count}} row from {{name}}', other: 'Remove {{count}} rows from {{name}}' },
            '「{{name}}」から{{count}}行を削除',
            '從「{{name}}」刪除 {{count}} 列',
          ],
          'p.delete': ['Delete', '削除', '刪除'],
        })
      ),
    ].map((hits) => hits.map(({ locale, category, missing }) => ({ locale, category: category ?? null, missing }))),
    [
      [{ locale: 'tc', category: null, missing: ['檢視交易'] }],
      [{ locale: 'en', category: null, missing: ['Edit'] }],
      [{ locale: 'en', category: 'other', missing: ['Delete'] }],
    ]
  );
  check(
    'a hit prints its name beside the words its control shows, the category a plural is read in and the words the name lacks, and asks for its key in that language to hold the words as the rule reads them, the marks at the edges folded',
    labelInNameLines(
      scanLabelInName(
        `<button [attr.aria-label]="'e.find' | translate">{{ 'e.search' | translate }}</button>\n` +
          `<button [attr.aria-label]="'p.rowsFrom' | translate: { count: n, name: f }">{{ 'p.delete' | translate }}</button>`,
        catalogsOf({
          'e.search': ['Search…', '検索…', '搜尋…'],
          'e.find': ['Find a transaction', '取引を検索', '搜尋交易'],
          'p.rowsFrom': [{ one: 'Delete {{count}} row from {{name}}', other: 'Remove {{count}} rows from {{name}}' }],
          'p.delete': ['Delete'],
        })
      ).map((hit) => ({ ...hit, site: `src/app/x.component.html:${hit.line}` }))
    ),
    [
      `  src/app/x.component.html:1  <button> 'e.find' reads "Find a transaction" in en, beside 'e.search' showing "Search…": it lacks "Search"`,
      `    → reword 'e.find' in en.json so that it holds "Search" whole, as words\n`,
      `  src/app/x.component.html:2  <button> 'p.rowsFrom' reads "Remove {{count}} rows from {{name}}" in en (other), beside 'p.delete' showing "Delete": it lacks "Delete"`,
      `    → reword 'p.rowsFrom' in en.json so that it holds "Delete" whole, as words\n`,
    ]
  );
  const FROZEN_FILE = 'src/app/x.component.html';
  const viewRow = { file: FROZEN_FILE, key: 't.viewNamed', count: 1, why: 'a fixture row' };
  /** The eleventh rule across `templates`, `[key, offset]` each holding VIEW_BUTTON, read with VIEW_ROWS and `named` for t.viewNamed's sentences, set against viewRow. */
  const viewVerdict = (templates, named = VIEW_ROWS['t.viewNamed']) => {
    const sources = templates.map(([key, offset]) => ({ key, source: VIEW_BUTTON, offset }));
    const { names, pairs, fresh, drift } = labelInNameAcross(sources, catalogsOf({ ...VIEW_ROWS, 't.viewNamed': named }), [viewRow]);
    return { names, pairs, fresh: fresh.map(({ site, locale }) => `${site} ${locale}`), drift };
  };
  const viewDrift = (sites) => ({ file: FROZEN_FILE, key: viewRow.key, count: viewRow.count, sites });
  check(
    'a frozen name passes wherever an edit moved it, its row counting its hits, one for each language it fails in: tc\'s split View transactions frozen once, and its row drifts when en splits it too, when it holds, or when it moves to another file',
    [
      viewVerdict([[FROZEN_FILE, 0]]),
      viewVerdict([[FROZEN_FILE, 40]]),
      viewVerdict([[FROZEN_FILE, 0]], ['View the list of {{name}}', ...VIEW_ROWS['t.viewNamed'].slice(1)]),
      viewVerdict([[FROZEN_FILE, 0]], [...VIEW_ROWS['t.viewNamed'].slice(0, 2), '檢視交易：「{{name}}」']),
      viewVerdict([['src/app/y.component.html', 0]]),
    ],
    [
      { names: 1, pairs: 1, fresh: [], drift: [] },
      { names: 1, pairs: 1, fresh: [], drift: [] },
      { names: 1, pairs: 1, fresh: [], drift: [viewDrift([`${FROZEN_FILE}:1`, `${FROZEN_FILE}:1`])] },
      { names: 1, pairs: 1, fresh: [], drift: [viewDrift([])] },
      { names: 1, pairs: 1, fresh: ['src/app/y.component.html:1 tc'], drift: [viewDrift([])] },
    ]
  );
  check(
    'every frozen label-in-name row names its file, its name\'s keys, a pointer\'s joined by " + ", a count of hits and why',
    LABEL_IN_NAME_FROZEN.filter(
      (r) =>
        !/^src\/app\/.+\.(html|ts)$/.test(r.file) ||
        !/^[\w-]+(?:\.[\w-]+)*(?: \+ [\w-]+(?:\.[\w-]+)*)*$/.test(r.key ?? '') ||
        !(Number.isInteger(r.count) && r.count > 0) ||
        !r.why
    ),
    []
  );
  check(
    'no file and name\'s key is frozen twice in LABEL_IN_NAME_FROZEN',
    LABEL_IN_NAME_FROZEN.map((r) => `${r.file} ${r.key}`).filter((pair, i, pairs) => pairs.indexOf(pair) !== i),
    []
  );
  /** What each matcher the table's rows end in expects of holdsShownWords. */
  const HOLDS_MATCHERS = new Map([
    ['toBeTrue', true],
    ['toBeFalse', false],
    ['toThrowError', 'throws'],
  ]);
  /**
   * The holdsShownWords rows of a block of axe.spec.ts, each `{ text, args,
   * expected }`: `text` the call as written, up to its `;`, `args` its quoted
   * arguments as the spec means them, each escape read as JSON reads it and a
   * quote's own escape as JavaScript does, and `expected` true, false or
   * 'throws', from the first matcher after them, `.not.` turning true and
   * false over. Each row is read up to the next call, so a row never reads
   * the next one's matcher. A row is `'unread'` where its arguments are not
   * three quoted strings, one holds an escape JSON does not read, or its
   * matcher is none of HOLDS_MATCHERS or a negated toThrowError, so that the
   * parity case names it rather than misread it.
   */
  const readHoldsRows = (block) => {
    const quoted = /^\s*(['"])((?:\\[\s\S]|(?!\1)[^\\\n])*)\1\s*,?/;
    const decode = (raw) => {
      try {
        return JSON.parse(
          `"${raw.replace(/\\([\s\S])|"/g, (whole, escaped) => (escaped === undefined ? '\\"' : escaped === "'" ? "'" : whole))}"`
        );
      } catch {
        return undefined;
      }
    };
    const rows = [];
    for (let at = block.indexOf('holdsShownWords('); at >= 0; ) {
      const next = block.indexOf('holdsShownWords(', at + 1);
      const row = block.slice(at, next < 0 ? block.length : next);
      const text = row.slice(0, row.includes(';') ? row.indexOf(';') + 1 : row.length).replace(/\s+/g, ' ').trim();
      let rest = row.slice('holdsShownWords('.length);
      const args = [];
      while (args.length < 3) {
        const literal = quoted.exec(rest);
        const value = literal ? decode(literal[2]) : undefined;
        if (value === undefined) break;
        args.push(value);
        rest = rest.slice(literal[0].length);
      }
      const matcher = args.length === 3 ? /\.(not\.)?(to\w+)\(/.exec(rest) : null;
      const expects = matcher ? HOLDS_MATCHERS.get(matcher[2]) : undefined;
      const negated = matcher?.[1] !== undefined;
      const expected =
        expects === undefined || (negated && expects === 'throws') ? 'unread' : negated ? !expects : expects;
      rows.push({ text, args, expected });
      at = next;
    }
    return rows;
  };
  check(
    'the reader of axe.spec.ts\'s table reads each string as the spec means it and a negated matcher as its negation, and marks a row it cannot read rather than misread it: a matcher of its own, a template literal, an escape JSON does not read',
    readHoldsRows(
      [
        "expect(holdsShownWords('Retry\\u00a0loading', 'Retry\\tloading', 'en')).toBeTrue();",
        'expect(holdsShownWords("Don\'t \\"stop\\"", \'Don\\\'t "stop"\', \'en\'))',
        "  .withContext('quotes').toBeTrue();",
        "expect(holdsShownWords('Credit card', 'Edit', 'en')).not.toBeTrue();",
        "expect(holdsShownWords('Edit', 'Edit', 'en')).toBe(true);",
        "expect(holdsShownWords('Edit', 'Edit', 'en')).not.toThrowError();",
        'expect(holdsShownWords(`Edit ${card}`, \'Edit\', \'en\')).toBeTrue();',
        "expect(holdsShownWords('Edit\\x20card', 'Edit', 'en')).toBeTrue();",
        "expect(() => holdsShownWords('Receipt', ' ', 'en')).withContext('none').toThrowError(/shows no words/);",
      ].join('\n')
    ).map(({ args, expected }) => [...args, expected]),
    [
      ['Retry\u00a0loading', 'Retry\tloading', 'en', true],
      ['Don\'t "stop"', 'Don\'t "stop"', 'en', true],
      ['Credit card', 'Edit', 'en', false],
      ['Edit', 'Edit', 'en', 'unread'],
      ['Edit', 'Edit', 'en', 'unread'],
      ['unread'],
      ['unread'],
      ['Receipt', ' ', 'en', 'throws'],
    ]
  );
  const holdsTable = (() => {
    const spec = readFileSync(join(SOURCE_DIR, 'core/services/testing/axe.spec.ts'), 'utf8');
    const start = spec.indexOf("it('holds the words a control shows");
    return readHoldsRows(start < 0 ? '' : spec.slice(start, spec.indexOf('\n    it(', start + 1)));
  })();
  check(
    'the port of holdsShownWords answers every row of axe.spec.ts\'s table as the original does in Chrome, and each row is read',
    [
      holdsTable.length >= 13,
      holdsTable.filter(({ expected }) => expected === 'unread').map(({ text }) => text),
      holdsTable
        .filter(({ expected }) => expected !== 'unread')
        .map(({ args: [name, shown, locale], expected }) => {
          let actual;
          try {
            actual = holdsShownWords(name, shown, locale);
          } catch {
            actual = 'throws';
          }
          return { name, shown, locale, expected, actual };
        })
        .filter(({ expected, actual }) => expected !== actual),
    ],
    [true, [], []]
  );
  check(
    'the port of holdsShownWords and standsApart is axe.ts\'s, read from its source with the types taken out, and so are the two character classes they read',
    (() => {
      const axe = readFileSync(join(SOURCE_DIR, 'core/services/testing/axe.ts'), 'utf8');
      const declared = (head) => {
        const at = axe.indexOf(head);
        return at < 0 ? '' : axe.slice(at, axe.indexOf('\n}\n', at) + 2);
      };
      const untyped = (text) =>
        text
          .replace('(name: string, shown: string, locale: SupportedLocale): boolean', '(name, shown, locale)')
          .replace('(edge: string, beside: string | undefined): boolean', '(edge, beside)')
          .replace('(text: string)', '(text)');
      const literal = (name) => new RegExp(`^const ${name} = (/.+/u);$`, 'm').exec(axe)?.[1] ?? '';
      return [
        ['holdsShownWords', untyped(declared('function holdsShownWords(')), holdsShownWords.toString()],
        ['standsApart', untyped(declared('function standsApart(')), standsApart.toString()],
        ['WORD_CHARACTER', literal('WORD_CHARACTER'), String(WORD_CHARACTER)],
        ['UNSPACED_CHARACTER', literal('UNSPACED_CHARACTER'), String(UNSPACED_CHARACTER)],
      ].filter(([, original, port]) => original !== port);
    })(),
    []
  );
  check(
    'the port reads a digit as part of a word and a kana as a script written without spaces: "Page 10" does not hold "1", "APIキー" holds "API"',
    [holdsShownWords('Page 10', '1', 'en'), holdsShownWords('APIキー', 'API', 'ja')],
    [false, true]
  );
  check(
    'the port\'s INTL_LOCALES is translation.service.ts\'s, locale for locale',
    (() => {
      const service = readFileSync(join(SOURCE_DIR, 'core/services/translation.service.ts'), 'utf8');
      const body = /export const INTL_LOCALES\b[^=]*=\s*\{([^}]*)\}/.exec(service)?.[1] ?? '';
      return Array.from(body.matchAll(/['"]?(\w+)['"]?\s*:\s*['"]([^'"]+)['"]/g), ([, locale, tag]) => [locale, tag]).sort();
    })(),
    Object.entries(INTL_LOCALES).sort()
  );
  const POINTER_ROWS = {
    'settings.highContrast': ['High contrast', 'ハイコントラスト', '高對比'],
    'settings.highContrastHint': [
      'Increases the contrast between text and backgrounds throughout the app.',
      'アプリ全体でテキストと背景のコントラストを高めます。',
      '提高整個應用程式中文字與背景的對比度。',
    ],
    'k.keep': ['Keep the original', '元のファイルを残す', '保留原始檔案'],
    'k.keepHint': ['The photo stays on this device.', '写真はこの端末に残ります。', '照片會保留在此裝置上。'],
    'd.delete': ['Delete', '削除', '刪除'],
    'd.deleteHint': ['This cannot be undone.', '元に戻せません。', '此動作無法復原。'],
  };
  /**
   * The accessibility settings' high contrast switch as its template writes
   * it, its `aria-labelledby` pointing at `target`: the switch's opening tag
   * on line 2, the pointer on line 4, the span inside its label on line 7 and
   * the hint beside it on line 9.
   */
  const switchPointingAt = (target) =>
    '<div class="setting-row">\n' +
    '  <mat-slide-toggle\n' +
    '    [checked]="highContrast()"\n' +
    `    aria-labelledby="${target}"\n` +
    '    aria-describedby="high-contrast-hint"\n' +
    '  >\n' +
    `    <span id="high-contrast-label">{{ 'settings.highContrast' | translate }}</span>\n` +
    '  </mat-slide-toggle>\n' +
    `  <p class="setting-hint" id="high-contrast-hint">{{ 'settings.highContrastHint' | translate }}</p>\n` +
    '</div>';
  /** The eleventh rule's reads over `source`, each `{ line, ids }`, `ids` absent where an aria-label names the control. */
  const pointerReads = (source, rows) =>
    readLabelInName(source, catalogsOf(rows)).map(({ line, ids }) => ({ line, ids }));
  check(
    'a switch that shows its words and points aria-labelledby at its hint fails',
    labelHits(switchPointingAt('high-contrast-hint'), POINTER_ROWS),
    [
      '4 en settings.highContrastHint settings.highContrast',
      '4 ja settings.highContrastHint settings.highContrast',
      '4 tc settings.highContrastHint settings.highContrast',
    ]
  );
  check(
    'a checkbox that shows its words and points aria-labelledby at its hint fails',
    labelHits(
      `<mat-checkbox aria-labelledby="keep-hint">{{ 'k.keep' | translate }}</mat-checkbox>\n` +
        `<p id="keep-hint">{{ 'k.keepHint' | translate }}</p>`,
      POINTER_ROWS
    ),
    ['1 en k.keepHint k.keep', '1 ja k.keepHint k.keep', '1 tc k.keepHint k.keep']
  );
  check(
    'a button that shows its words and points aria-labelledby at its hint fails',
    labelHits(
      `<button type="button" aria-labelledby="delete-hint">{{ 'd.delete' | translate }}</button>\n` +
        `<p id="delete-hint">{{ 'd.deleteHint' | translate }}</p>`,
      POINTER_ROWS
    ),
    ['1 en d.deleteHint d.delete', '1 ja d.deleteHint d.delete', '1 tc d.deleteHint d.delete']
  );
  check(
    'a pointer\'s hit names the ids it points at and, in each language, the shown words its name lacks, the whole run where each word is there apart, and a mark at the edges folded',
    [
      scanLabelInName(switchPointingAt('high-contrast-hint'), catalogsOf(POINTER_ROWS)),
      scanLabelInName(
        `<button aria-labelledby="split-label">{{ 'settings.highContrast' | translate }}</button>\n` +
          `<span id="split-label">{{ 'x.split' | translate }}</span>`,
        catalogsOf({ ...POINTER_ROWS, 'x.split': ['Contrast: high', 'ハイコントラスト', '高對比'] })
      ),
      scanLabelInName(
        `<button aria-labelledby="hint">{{ 'x.colon' | translate }}</button>\n` +
          `<p id="hint">{{ 'settings.highContrastHint' | translate }}</p>`,
        catalogsOf({ ...POINTER_ROWS, 'x.colon': ['High contrast:', 'ハイコントラスト：', '高對比：'] })
      ),
    ].map((hits) => hits.map(({ locale, ids, missing }) => ({ locale, ids, missing }))),
    [
      [
        { locale: 'en', ids: ['high-contrast-hint'], missing: ['High'] },
        { locale: 'ja', ids: ['high-contrast-hint'], missing: ['ハイコントラスト'] },
        { locale: 'tc', ids: ['high-contrast-hint'], missing: ['高對比'] },
      ],
      [{ locale: 'en', ids: ['split-label'], missing: ['High contrast'] }],
      [
        { locale: 'en', ids: ['hint'], missing: ['High'] },
        { locale: 'ja', ids: ['hint'], missing: ['ハイコントラスト'] },
        { locale: 'tc', ids: ['hint'], missing: ['高對比'] },
      ],
    ]
  );
  check(
    'the accessibility settings\' switch is read where its aria-labelledby points, a span inside its own label, which holds its words',
    readLabelInName(switchPointingAt('high-contrast-label'), catalogsOf(POINTER_ROWS)).map(
      ({ line, ids, labels, shown, pairs, hits }) => ({ line, ids, labels, shown, pairs, hits })
    ),
    [
      {
        line: 2,
        ids: ['high-contrast-label'],
        labels: ['settings.highContrast'],
        shown: ['settings.highContrast'],
        pairs: 1,
        hits: [],
      },
    ]
  );
  const TOGETHER_ROWS = {
    'b.name': ['Groceries', '食料品', '日用品'],
    'b.alerts': ['alerts', '通知', '提醒'],
    'r.remindDaily': ['Remind me daily', '毎日', '每日'],
    'r.remind': ['Remind me', '毎日', '每日'],
    'r.daily': ['daily', '通知する', '提醒我'],
  };
  check(
    'a pointer at two ids whose words together hold the shown words passes: two keys, one in each, and one sentence across both',
    [
      `<span id="budget-name">{{ 'b.name' | translate }}</span>\n<span id="budget-alerts">{{ 'b.alerts' | translate }}</span>\n` +
        `<mat-checkbox aria-labelledby="budget-name budget-alerts">{{ 'b.name' | translate }} {{ 'b.alerts' | translate }}</mat-checkbox>`,
      `<span id="remind-label">{{ 'r.remind' | translate }}</span>\n<span id="remind-when">{{ 'r.daily' | translate }}</span>\n` +
        `<mat-slide-toggle aria-labelledby="remind-label remind-when">{{ 'r.remindDaily' | translate }}</mat-slide-toggle>`,
    ].map((source) =>
      readLabelInName(source, catalogsOf(TOGETHER_ROWS)).map(({ line, ids, labels, pairs, hits }) => ({
        line,
        ids,
        labels,
        pairs,
        hits,
      }))
    ),
    [
      [{ line: 3, ids: ['budget-name', 'budget-alerts'], labels: ['b.name', 'b.alerts'], pairs: 2, hits: [] }],
      [{ line: 3, ids: ['remind-label', 'remind-when'], labels: ['r.remind', 'r.daily'], pairs: 1, hits: [] }],
    ]
  );
  check(
    'a plural among the keys two ids point at is read by category, and a key that lacks the category is read there as its other: {{count}} row and deleted hold the {{count}} row deleted the checkbox shows in the one form',
    (() => {
      const rows = {
        'q.rows': { one: '{{count}} row', other: '{{count}} rows' },
        'q.when': { other: 'deleted' },
        'q.shown': { one: '{{count}} row deleted', other: '{{count}} rows deleted' },
      };
      return readLabelInName(
        `<span id="n">{{ 'q.rows' | translate: { count: n } }}</span>\n<span id="w">{{ 'q.when' | translate: { count: n } }}</span>\n` +
          `<mat-checkbox aria-labelledby="n w">{{ 'q.shown' | translate: { count: n } }}</mat-checkbox>`,
        catalogsOf(Object.fromEntries(Object.entries(rows).map(([key, value]) => [key, [value, value, value]])))
      ).map(({ line, ids, pairs, hits }) => ({ line, ids, pairs, hits: hits.map(({ locale, reads }) => `${locale} ${reads}`) }));
    })(),
    [{ line: 3, ids: ['n', 'w'], pairs: 1, hits: [] }]
  );
  check(
    'two ids are joined by a space, as a browser joins them, which splits words a language writes without one: ja 毎日 and 通知する do not hold 毎日通知する',
    labelHits(
      `<span id="remind-label">{{ 'r.remind' | translate }}</span>\n<span id="remind-when">{{ 'r.daily' | translate }}</span>\n` +
        `<mat-slide-toggle aria-labelledby="remind-label remind-when">{{ 'r.remindDaily' | translate }}</mat-slide-toggle>`,
      { ...TOGETHER_ROWS, 'r.remindDaily': ['Remind me daily', '毎日通知する', '每日'] }
    ),
    ['3 ja r.remind + r.daily r.remindDaily']
  );
  check(
    'the keys one element an aria-labelledby points at shows are read joined by a space whatever stands between them, a limit: ja 毎日 and 通知する written with nothing between, which render 毎日通知する, fail as they do written apart',
    ['', ' '].map((between) =>
      labelHits(
        `<span id="rl">{{ 'r.remind' | translate }}${between}{{ 'r.daily' | translate }}</span>\n` +
          `<mat-slide-toggle aria-labelledby="rl">{{ 'r.both' | translate }}</mat-slide-toggle>`,
        { ...TOGETHER_ROWS, 'r.both': ['Remind me daily', '毎日通知する', '每日提醒我'] }
      )
    ),
    [
      ['2 ja r.remind + r.daily r.both', '2 tc r.remind + r.daily r.both'],
      ['2 ja r.remind + r.daily r.both', '2 tc r.remind + r.daily r.both'],
    ]
  );
  const WAY_ROWS = {
    'n.daily': ['Daily', '毎日', '每日'],
    'n.weekly': ['Weekly', '毎週', '每週'],
    'n.digest': ['digest', 'ダイジェスト', '摘要'],
    'p.save': ['Save', '保存', '儲存'],
    'p.store': ['Store', '格納', '存放'],
    'p.final': ['final', '確定版', '定稿'],
    'p.draft': ['draft', '下書き', '草稿'],
    'k.hi': ['High', 'ハイ', '高'],
    'k.co': ['contrast', 'コントラスト', '對比'],
    'k.hint': ['Sharper text', 'くっきりした文字', '更清晰的文字'],
  };
  /** The eleventh rule's reads over `source` and WAY_ROWS, each `{ line, labels, pairs, hits }`, a hit `line locale key shown`, sorted. */
  const wayReads = (source) =>
    readLabelInName(source, catalogsOf(WAY_ROWS)).map(({ line, labels, pairs, hits }) => ({
      line,
      labels,
      pairs,
      hits: hits.map((hit) => `${hit.line} ${hit.locale} ${hit.key} ${hit.shown}`).sort(),
    }));
  check(
    'the keys one element an aria-labelledby points at shows are read together, in the order they stand: a span of High and contrast holds the two words its switch shows',
    wayReads(
      `<span id="t">{{ 'k.hi' | translate }} {{ 'k.co' | translate }}</span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'k.hi' | translate }} {{ 'k.co' | translate }}</mat-slide-toggle>`
    ),
    [{ line: 2, labels: ['k.hi', 'k.co'], pairs: 2, hits: [] }]
  );
  check(
    'a key outside an @if and its @else where an aria-labelledby points is read with each in turn: High contrast holds the contrast its switch shows, High and the hint does not',
    wayReads(
      `<span id="t">{{ 'k.hi' | translate }} @if (x()) { {{ 'k.co' | translate }} } @else { {{ 'k.hint' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'k.co' | translate }}</mat-slide-toggle>`
    ),
    [
      {
        line: 2,
        labels: ['k.hi', 'k.co', 'k.hint'],
        pairs: 2,
        hits: ['2 en k.hi + k.hint k.co', '2 ja k.hi + k.hint k.co', '2 tc k.hi + k.hint k.co'],
      },
    ]
  );
  check(
    'a key under an @if with no @else where an aria-labelledby points is read where it renders and where it does not, beside its element\'s other keys or as all one of two ids shows: named Daily alone, the switch lacks the digest it shows',
    [
      `<span id="t">{{ 'n.daily' | translate }} @if (b()) { {{ 'n.digest' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'n.daily' | translate }} {{ 'n.digest' | translate }}</mat-slide-toggle>`,
      `<span id="when">{{ 'n.daily' | translate }}</span>\n<span id="what">@if (b()) { {{ 'n.digest' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="when what">{{ 'n.daily' | translate }} {{ 'n.digest' | translate }}</mat-slide-toggle>`,
    ].map((source) => wayReads(source).flatMap(({ hits }) => hits)),
    [
      ['2 en n.daily n.digest', '2 ja n.daily n.digest', '2 tc n.daily n.digest'],
      ['3 en n.daily n.digest', '3 ja n.daily n.digest', '3 tc n.daily n.digest'],
    ]
  );
  check(
    'an element an aria-labelledby points at that shows no key while its @if fails names nothing there, and the switch is named by its own words: read only while b() holds',
    wayReads(
      `<span id="t">@if (b()) { {{ 'n.digest' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'n.digest' | translate }}</mat-slide-toggle>`
    ),
    [{ line: 2, labels: ['n.digest'], pairs: 1, hits: [] }]
  );
  check(
    'two @if and @else chains where an aria-labelledby points are read in each combination: named Store draft when both fail, the button lacks the Save it shows while d() fails',
    wayReads(
      `<span id="t">@if (c()) { {{ 'p.save' | translate }} } @else { {{ 'p.store' | translate }} } @if (d()) { {{ 'p.final' | translate }} } @else { {{ 'p.draft' | translate }} }</span>\n` +
        `<button type="button" aria-labelledby="t">@if (!d()) { {{ 'p.save' | translate }} }</button>`
    ),
    [
      {
        line: 2,
        labels: ['p.save', 'p.final', 'p.draft', 'p.store'],
        pairs: 2,
        hits: ['2 en p.store + p.draft p.save', '2 ja p.store + p.draft p.save', '2 tc p.store + p.draft p.save'],
      },
    ]
  );
  check(
    'an @if whose condition holds an && and its @else, where an aria-labelledby points, are read in turn: named Save while both hold, the button lacks the Store it shows',
    wayReads(
      `<span id="t">@if (a() && b()) { {{ 'p.save' | translate }} } @else { {{ 'p.store' | translate }} }</span>\n` +
        `<button type="button" aria-labelledby="t">{{ 'p.store' | translate }}</button>`
    ),
    [
      {
        line: 2,
        labels: ['p.save', 'p.store'],
        pairs: 2,
        hits: ['2 en p.save p.store', '2 ja p.save p.store', '2 tc p.save p.store'],
      },
    ]
  );
  check(
    'two @ifs that exclude each other where an aria-labelledby points are never read together: named Weekly in the week, the switch lacks the Daily it shows',
    wayReads(
      `<span id="t">@if (s() === 'day') { {{ 'n.daily' | translate }} } @if (s() === 'week') { {{ 'n.weekly' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'n.daily' | translate }}</mat-slide-toggle>`
    ),
    [
      {
        line: 2,
        labels: ['n.daily', 'n.weekly'],
        pairs: 2,
        hits: ['2 en n.weekly n.daily', '2 ja n.weekly n.daily', '2 tc n.weekly n.daily'],
      },
    ]
  );
  check(
    'two elements an aria-labelledby points at that never render at once are read in turn, each alone: named Sharper text while x() fails, the switch lacks the contrast it shows',
    wayReads(
      `<span id="on">@if (x()) { {{ 'k.co' | translate }} }</span>\n<span id="off">@if (!x()) { {{ 'k.hint' | translate }} }</span>\n` +
        `<mat-slide-toggle aria-labelledby="on off">{{ 'k.co' | translate }}</mat-slide-toggle>`
    ),
    [
      {
        line: 3,
        labels: ['k.co', 'k.hint'],
        pairs: 2,
        hits: ['3 en k.hint k.co', '3 ja k.hint k.co', '3 tc k.hint k.co'],
      },
    ]
  );
  check(
    'a control that projects nothing is not read, its aria-labelledby its whole name: the auto-sync switch, beside a switch that is read',
    pointerReads(
      `<span id="auto-sync-label">{{ 'a.autoSync' | translate }}</span>\n` +
        `<mat-slide-toggle [checked]="autoSync()" aria-labelledby="auto-sync-label" color="primary">\n</mat-slide-toggle>\n` +
        switchPointingAt('high-contrast-label'),
      { ...POINTER_ROWS, 'a.autoSync': ['Auto-sync when online', 'オンライン時に自動同期', '連線時自動同步'] }
    ),
    [{ line: 5, ids: ['high-contrast-label'] }]
  );
  check(
    'an aria-labelledby that is interpolated or bound, or names an id the template does not declare, is not read, beside one that is; the seventh rule fails the undeclared id',
    (() => {
      const source = [
        `<mat-slide-toggle aria-labelledby="hint-{{ id }}">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<p id="hint-{{ id }}">{{ 'settings.highContrastHint' | translate }}</p>`,
        `<mat-slide-toggle [aria-labelledby]="hintId">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<button [attr.aria-labelledby]="'high-contrast-hint'">{{ 'settings.highContrast' | translate }}</button>`,
        `<mat-checkbox aria-labelledby="nowhere-hint">{{ 'settings.highContrast' | translate }}</mat-checkbox>`,
        switchPointingAt('high-contrast-label'),
      ].join('\n');
      return [pointerReads(source, POINTER_ROWS), scanDanglingIds(source).map(({ line, id }) => `${line} ${id}`)];
    })(),
    [[{ line: 7, ids: ['high-contrast-label'] }], ['5 nowhere-hint']]
  );
  check(
    'an aria-labelledby is not read where it names an id two elements declare, an element a literal aria-hidden hides on itself or around it, or one that shows no catalog key, alone or beside one that does, nor beside another spelling of it, nor on a chip, beside a switch that is',
    pointerReads(
      [
        `<p id="twice">{{ 'settings.highContrastHint' | translate }}</p>`,
        `<span id="twice">{{ 'settings.highContrast' | translate }}</span>`,
        `<mat-slide-toggle aria-labelledby="twice">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<p id="hidden-hint" aria-hidden="true">{{ 'settings.highContrastHint' | translate }}</p>`,
        `<mat-slide-toggle aria-labelledby="hidden-hint">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<div aria-hidden="true"><p id="hidden-within">{{ 'settings.highContrastHint' | translate }}</p></div>`,
        `<mat-slide-toggle aria-labelledby="hidden-within">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<p id="words-hint">Increases the contrast</p>`,
        `<p id="key-hint">{{ 'settings.highContrastHint' | translate }}</p>`,
        `<mat-slide-toggle aria-labelledby="words-hint">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<mat-slide-toggle aria-labelledby="words-hint key-hint">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<button type="button" aria-labelledby="key-hint" [attr.aria-labelledby]="hintId">{{ 'settings.highContrast' | translate }}</button>`,
        `<mat-chip-option aria-labelledby="key-hint">{{ 'settings.highContrast' | translate }}</mat-chip-option>`,
        switchPointingAt('high-contrast-label'),
      ].join('\n'),
      POINTER_ROWS
    ),
    [{ line: 15, ids: ['high-contrast-label'] }]
  );
  check(
    'an id an element with no content declares counts, so one an input and a paragraph both declare is not read, and an element inside an ng-template, or the template itself, renders where an outlet stamps it, if anywhere, so an aria-labelledby that points there is not read, beside a switch that is',
    pointerReads(
      [
        `<input id="twice" /><p id="twice">{{ 'settings.highContrastHint' | translate }}</p>`,
        `<mat-slide-toggle aria-labelledby="twice">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<p id="again">{{ 'settings.highContrastHint' | translate }}</p><input id="again">`,
        `<mat-slide-toggle aria-labelledby="again">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<input id="field" />`,
        `<mat-slide-toggle aria-labelledby="field">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<ng-template #tpl><p id="stamped">{{ 'settings.highContrastHint' | translate }}</p></ng-template>`,
        `<mat-slide-toggle aria-labelledby="stamped">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        `<ng-template id="template">{{ 'settings.highContrastHint' | translate }}</ng-template>`,
        `<mat-slide-toggle aria-labelledby="template">{{ 'settings.highContrast' | translate }}</mat-slide-toggle>`,
        switchPointingAt('high-contrast-label'),
      ].join('\n'),
      POINTER_ROWS
    ),
    [{ line: 12, ids: ['high-contrast-label'] }]
  );
  check(
    'an element an aria-labelledby points at holds in the name the words a class hides from sight inside it, as a browser reads them: High with contrast hidden from sight holds the High contrast its switch shows',
    wayReads(
      `<span id="t">{{ 'k.hi' | translate }}<span class="cdk-visually-hidden"> {{ 'k.co' | translate }}</span></span>\n` +
        `<mat-slide-toggle aria-labelledby="t">{{ 'k.hi' | translate }} {{ 'k.co' | translate }}</mat-slide-toggle>`
    ),
    [{ line: 2, labels: ['k.hi', 'k.co'], pairs: 2, hits: [] }]
  );
  check(
    'a single-choice group and a slider\'s thumb are not read where their aria-labelledby points, since neither shows words of its own, beside a switch that is',
    pointerReads(
      [
        `<span id="scale-label">{{ 'f.scale' | translate }}</span>`,
        `<mat-button-toggle-group aria-labelledby="scale-label">`,
        `  <mat-button-toggle value="s">{{ 'f.small' | translate }}</mat-button-toggle>`,
        `</mat-button-toggle-group>`,
        `<mat-radio-group aria-labelledby="scale-label">`,
        `  <mat-radio-button value="s">{{ 'f.small' | translate }}</mat-radio-button>`,
        `</mat-radio-group>`,
        `<div role="radiogroup" aria-labelledby="scale-label">{{ 'f.small' | translate }}</div>`,
        `<mat-slider><input matSliderThumb aria-labelledby="scale-label" /></mat-slider>`,
        switchPointingAt('high-contrast-label'),
      ].join('\n'),
      { ...POINTER_ROWS, 'f.scale': ['Text size', '文字サイズ', '文字大小'], 'f.small': ['Small', '小', '小'] }
    ),
    [{ line: 11, ids: ['high-contrast-label'] }]
  );
  check(
    'a pointer\'s hit that fails in every language asks for its aria-labelledby to point at the words its control shows, and one that fails in fewer asks for that language\'s keys to hold them, joined by a space where it names more than one',
    [
      [switchPointingAt('high-contrast-hint'), POINTER_ROWS],
      [
        `<button aria-labelledby="split-label">{{ 'settings.highContrast' | translate }}</button>\n` +
          `<span id="split-label">{{ 'x.split' | translate }}</span>`,
        { ...POINTER_ROWS, 'x.split': ['Contrast: high', 'ハイコントラスト', '高對比'] },
      ],
      [
        `<span id="remind-label">{{ 'r.remind' | translate }}</span>\n<span id="remind-when">{{ 'r.daily' | translate }}</span>\n` +
          `<mat-slide-toggle aria-labelledby="remind-label remind-when">{{ 'r.remindDaily' | translate }}</mat-slide-toggle>`,
        { ...TOGETHER_ROWS, 'r.remindDaily': ['Remind me daily', '毎日通知する', '每日'] },
      ],
    ].map(([source, rows]) =>
      labelInNameLines(
        scanLabelInName(source, catalogsOf(rows)).map((hit) => ({ ...hit, site: `${FROZEN_FILE}:${hit.line}` })),
        ['en', 'ja', 'tc']
      )
    ),
    [
      [
        `  ${FROZEN_FILE}:4  <mat-slide-toggle> aria-labelledby="high-contrast-hint" reads "${POINTER_ROWS['settings.highContrastHint'][0]}" in en ('settings.highContrastHint'), beside 'settings.highContrast' showing "High contrast": it lacks "High"`,
        `    → point aria-labelledby at the element that shows "High contrast", and a hint at aria-describedby\n`,
        `  ${FROZEN_FILE}:4  <mat-slide-toggle> aria-labelledby="high-contrast-hint" reads "${POINTER_ROWS['settings.highContrastHint'][1]}" in ja ('settings.highContrastHint'), beside 'settings.highContrast' showing "ハイコントラスト": it lacks "ハイコントラスト"`,
        `    → point aria-labelledby at the element that shows "ハイコントラスト", and a hint at aria-describedby\n`,
        `  ${FROZEN_FILE}:4  <mat-slide-toggle> aria-labelledby="high-contrast-hint" reads "${POINTER_ROWS['settings.highContrastHint'][2]}" in tc ('settings.highContrastHint'), beside 'settings.highContrast' showing "高對比": it lacks "高對比"`,
        `    → point aria-labelledby at the element that shows "高對比", and a hint at aria-describedby\n`,
      ],
      [
        `  ${FROZEN_FILE}:1  <button> aria-labelledby="split-label" reads "Contrast: high" in en ('x.split'), beside 'settings.highContrast' showing "High contrast": it lacks "High contrast"`,
        `    → reword 'x.split' in en.json so that it holds "High contrast" whole, as words\n`,
      ],
      [
        `  ${FROZEN_FILE}:3  <mat-slide-toggle> aria-labelledby="remind-label remind-when" reads "毎日 通知する" in ja ('r.remind + r.daily'), beside 'r.remindDaily' showing "毎日通知する": it lacks "毎日通知する"`,
        `    → reword 'r.remind' and 'r.daily' in ja.json so that, joined by a space, they hold "毎日通知する" whole, as words\n`,
      ],
    ]
  );

  /** The twelfth rule's hits over `source`, each `line #ref <tag>:at`, the input's line, its reference, and the element whose click reads it with that element's line. */
  const fileInputHits = (source, offset = 0) =>
    scanFileInputsInsideClick(source).map(({ line, ref, tag, at }) => `${line + offset} #${ref} <${tag}>:${at + offset}`);

  check(
    'a file input inside the element whose click hands it to a method is a hit, the upload area\'s old shape, its tags over several lines, at the input\'s line',
    fileInputHits(
      [
        `<div`,
        `  class="dropzone"`,
        `  [class.dragover]="isDragOver()"`,
        `  (click)="browse(fileInput)"`,
        `  (keydown.enter)="browse(fileInput)"`,
        `>`,
        `  <input`,
        `    #fileInput`,
        `    type="file"`,
        `    [accept]="acceptedTypes"`,
        `    (change)="onFileSelect($event)"`,
        `    hidden`,
        `  />`,
        `  @if (selectedFiles().length === 0) {`,
        `    <button mat-stroked-button class="browse-btn" (click)="fileInput.click()">Browse</button>`,
        `  }`,
        `</div>`,
      ].join('\n')
    ),
    ['7 #fileInput <div>:1']
  );
  check(
    'a file input inside the element whose click clicks it is a hit at any depth, a component\'s tag among the elements, its type read in any case',
    fileInputHits(
      [
        `<div (click)="f.click()"><input type="file" #f hidden /></div>`,
        `<section (click)="g.click()">`,
        `  <div class="zone">`,
        `    <span><input type="file" #g hidden /></span>`,
        `  </div>`,
        `</section>`,
        `<app-upload-area (click)="h.click()"><input type="FILE" #h hidden></app-upload-area>`,
        `<div (click)="t.click()"><input TYPE="file" #t hidden /></div>`,
      ].join('\n')
    ),
    ['1 #f <div>:1', '4 #g <section>:2', '7 #h <app-upload-area>:7', '8 #t <div>:8']
  );
  check(
    'a same-named element closed inside the area before the file input leaves the area open around it, a closing tag closing the innermost open element of its name',
    fileInputHits(
      [
        `<div class="zone" (click)="f.click()">`,
        `  <div class="icon"></div>`,
        `  <input type="file" #f hidden />`,
        `</div>`,
      ].join('\n')
    ),
    ['3 #f <div>:1']
  );
  check(
    'a file input and the area that clicks it are read through the control-flow blocks around them and between them, the Data page\'s area with its input moved inside',
    fileInputHits(
      [
        `@if (!showImportPreview()) {`,
        `  <div class="import-dropzone" (click)="fileInput.click()">`,
        `    @if (isImporting()) {`,
        `      <app-loading-spinner />`,
        `    } @else {`,
        `      <mat-icon>cloud_upload</mat-icon>`,
        `    }`,
        `    <input #fileInput type="file" accept=".csv,.json" hidden />`,
        `  </div>`,
        `}`,
      ].join('\n')
    ),
    ['8 #fileInput <div>:2']
  );
  check(
    'a reference written ref-f and a click written on-click are read as #f and (click) are',
    fileInputHits(
      [
        `<div on-click="f.click()"><input type="file" #f hidden /></div>`,
        `<div (click)="g.click()"><input type="file" ref-g hidden /></div>`,
        `<div on-click="open(h)"><input ref-h type="file" hidden /></div>`,
      ].join('\n')
    ),
    ['1 #f <div>:1', '2 #g <div>:2', '3 #h <div>:3']
  );
  check(
    'a file input inside two elements whose click reads it is a hit for each, outermost first, with the handler that reads it',
    scanFileInputsInsideClick(`<div (click)="f.click()">\n  <label (click)="pick(f); $event.stopPropagation()"><input type="file" #f /></label>\n</div>`),
    [
      { line: 2, ref: 'f', tag: 'div', at: 1, handler: 'f.click()' },
      { line: 2, ref: 'f', tag: 'label', at: 2, handler: 'pick(f); $event.stopPropagation()' },
    ]
  );
  check(
    'a component\'s inline template is read, a hit reported at its line in the file',
    (() => {
      const inline = inlineTemplateOf(
        [
          `import { Component } from '@angular/core';`,
          ``,
          `@Component({`,
          `  selector: 'app-picker',`,
          '  template: `',
          `    <div class="zone" (click)="picker.click()">`,
          `      <input #picker type="file" hidden />`,
          `    </div>`,
          '  `,',
          `})`,
          `export class PickerComponent {}`,
        ].join('\n')
      );
      return inline === null ? null : fileInputHits(inline.source, inline.offset);
    })(),
    ['7 #picker <div>:6']
  );
  check(
    'a file input beside the area whose click clicks it, before it or after it, is no hit: the Data page\'s shape',
    fileInputHits(
      [
        `@if (!showImportPreview()) {`,
        `  <input`,
        `    #fileInput`,
        `    type="file"`,
        `    accept=".csv,.json"`,
        `    (change)="onFileSelected($event)"`,
        `    hidden`,
        `  />`,
        `  <div class="import-dropzone" role="button" tabindex="0" (click)="fileInput.click()" (keydown.enter)="fileInput.click()">`,
        `    <mat-icon>cloud_upload</mat-icon>`,
        `  </div>`,
        `  <div class="zone" (click)="after.click()"></div>`,
        `  <input type="file" #after hidden />`,
        `}`,
      ].join('\n')
    ),
    []
  );
  check(
    'a file input beside the button whose click clicks it, inside an area no click is bound on, is no hit: Browse and Add more beside the upload area\'s input',
    fileInputHits(
      [
        `<div class="dropzone">`,
        `  <input #fileInput type="file" hidden (change)="onFileSelect($event)" />`,
        `  @if (empty()) {`,
        `    <button class="browse-btn" (click)="fileInput.click()">Browse</button>`,
        `  } @else {`,
        `    <button class="add-more-btn" (click)="fileInput.click()">Add more</button>`,
        `  }`,
        `</div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'an element whose click reads another reference than the file input\'s inside it is no hit',
    fileInputHits(`<div (click)="other.click()"><input type="file" #f hidden /></div>\n<input type="file" #other hidden />`),
    []
  );
  check(
    'a reference read only inside a longer name, after a dot or in a string is no hit: fileInputs, picker.fileInput, \'fileInput\' and fileInput2 read no #fileInput',
    fileInputHits(
      `<div (click)="fileInputs.click(); picker.fileInput.click(); log('fileInput'); fileInput2.click()">\n` +
        `  <input type="file" #fileInput hidden />\n</div>`
    ),
    []
  );
  check(
    'an input of another type, or of none, inside the element whose click reads it is no hit, another attribute valued file being no type',
    fileInputHits(
      [
        `<div (click)="f.focus()"><input type="text" #f /></div>`,
        `<div (click)="g.click()"><input #g type="checkbox" /></div>`,
        `<div (click)="h.click()"><input #h /></div>`,
        `<div (click)="k.click()"><input #k name="file" /></div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a file input with no reference, or whose reference names a directive it exports, is no hit',
    fileInputHits(
      [
        `<div (click)="open()"><input type="file" hidden /></div>`,
        `<div (click)="f.reset()"><input type="file" #f="ngModel" ngModel hidden /></div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a commented-out area around a file input, or a commented-out input inside an area, is no hit',
    fileInputHits(
      [
        `<!-- <div (click)="f.click()"> -->`,
        `<input type="file" #f hidden />`,
        `<!-- </div> -->`,
        `<div (click)="g.click()">`,
        `  <!-- <input type="file" #g hidden /> -->`,
        `</div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'an element closed before the file input, a void or self-closing one, or one a closing tag of an element around it closes, holds no file input',
    fileInputHits(
      [
        `<div (click)="f.click()"></div>`,
        `<img (click)="f.click()" src="a.png">`,
        `<span (click)="f.click()" />`,
        `<input type="file" #f hidden />`,
        `<section (click)="g.click()"><p>open</section>`,
        `<input type="file" #g hidden />`,
      ].join('\n')
    ),
    []
  );
  check(
    'a reference read through a method that reaches the input in TypeScript is not read, a limit',
    fileInputHits(`<div class="zone" (click)="openPicker()"><input type="file" #fileInput hidden /></div>`),
    []
  );
  check(
    'a click bound by a host listener or in TypeScript is not read, a limit: the upload area\'s zone answers its host\'s click',
    (() => {
      const inline = inlineTemplateOf(
        [
          `@Component({`,
          `  selector: 'app-file-dropzone',`,
          `  host: { '(click)': 'onZoneClick($event)' },`,
          '  template: `<div class="dropzone"><input #fileInput type="file" hidden (change)="onFileSelect($event)" /></div>`,',
          `})`,
          `export class FileDropzoneComponent {`,
          `  @HostListener('click') pick(): void {`,
          `    this.fileInput().nativeElement.click();`,
          `  }`,
          `}`,
        ].join('\n')
      );
      return inline === null ? null : fileInputHits(inline.source, inline.offset);
    })(),
    []
  );
  check(
    'a label that wraps the file input, or names it by for, around an element whose click reads the reference beside the input is not read, a limit',
    fileInputHits(
      [
        `<label class="zone">`,
        `  <input type="file" #f hidden />`,
        `  <span class="browse" (click)="f.click()">Browse</span>`,
        `</label>`,
        `<label for="pick"><span (click)="g.click()">Browse</span></label>`,
        `<input id="pick" type="file" #g hidden />`,
      ].join('\n')
    ),
    []
  );
  check(
    'a type that is bound or interpolated is not read, a limit',
    fileInputHits(
      [
        `<div (click)="f.click()"><input [type]="'file'" #f hidden /></div>`,
        `<div (click)="g.click()"><input type="{{ kind }}" #g hidden /></div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a reference read through an @let alias in the element whose click clicks the file input is not read, a limit',
    fileInputHits(
      [
        `@let picker = f;`,
        `<div class="zone" (click)="picker.click()">`,
        `  <input type="file" #f hidden />`,
        `</div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a file input that stops its own click inside the element whose click clicks it is still a hit, a limit: its click never reaches that element',
    fileInputHits(`<div class="zone" (click)="f.click()"><input type="file" #f hidden (click)="$event.stopPropagation()" /></div>`),
    ['1 #f <div>:1']
  );
  check(
    'a handler that reads the file input\'s reference and opens nothing, or that guards on $event.target before it clicks the input, is still a hit, a limit: the rule reads the reference, not what the handler does with it',
    fileInputHits(
      [
        `<div class="zone" (click)="f.value = null"><input type="file" #f hidden /></div>`,
        `<div class="zone" #zone (click)="$event.target === zone && g.click()"><input type="file" #g hidden /></div>`,
      ].join('\n')
    ),
    ['1 #f <div>:1', '2 #g <div>:2']
  );
  check(
    'an element HTML closes implicitly stays open until an element around it closes, and a < before a letter in a block\'s parameters reads as a tag that swallows a closing tag, each a hit, a limit',
    fileInputHits(
      [
        `<ul>`,
        `  <li (click)="f.click()">Pick`,
        `  <li><input type="file" #f hidden />`,
        `</ul>`,
        `<section>`,
        `  <p (click)="g.click()">Pick`,
        `  <div><input type="file" #g hidden /></div>`,
        `</section>`,
        `<div (click)="h.click()">@if (a<b) {more}</div>`,
        `<input type="file" #h hidden />`,
      ].join('\n')
    ),
    ['3 #f <li>:2', '7 #g <p>:6', '10 #h <div>:9']
  );
  check(
    'the reader keeps every file input it reads, with the references it declares and the elements around it whose click reads one, for the run\'s count',
    readFileInputs(
      [
        `<input type="file" hidden />`,
        `<div (click)="b.click()"><input type="file" #a #b hidden /></div>`,
        `<input type="text" #c />`,
        `<input type="file" ref-d hidden />`,
      ].join('\n')
    ).map(({ line, refs, inside }) => ({ line, refs, inside: inside.map(({ tag, line: at, ref }) => `${ref} <${tag}>:${at}`) })),
    [
      { line: 1, refs: [], inside: [] },
      { line: 2, refs: ['a', 'b'], inside: ['b <div>:2'] },
      { line: 4, refs: ['d'], inside: [] },
    ]
  );

  /** The thirteenth rule's hits over `source`, each `line <tag> in <control>:at`, the spinner's line and tag, and the innermost control around it with that control's line. */
  const spinnerHits = (source, offset = 0) =>
    scanFocusableSpinners(source).map(({ line, tag, control, at }) => `${line + offset} <${tag}> in <${control}>:${at + offset}`);

  check(
    'a spinner in a button with no tabindex binding is a hit, at the spinner\'s line, its tags over several lines',
    spinnerHits(
      [
        `<button`,
        `  mat-flat-button`,
        `  [disabled]="saving()"`,
        `>`,
        `  <span>`,
        `    <mat-spinner`,
        `      diameter="20"`,
        `      aria-hidden="true"`,
        `    ></mat-spinner>`,
        `  </span>`,
        `</button>`,
      ].join('\n')
    ),
    ['6 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner in a link, and in an element with role="button", with no tabindex binding is a hit',
    spinnerHits(
      [
        `<a routerLink="/data"><mat-spinner diameter="20" /></a>`,
        `<div class="import-dropzone" role="button" tabindex="0"><mat-spinner diameter="20" /></div>`,
        `<div role='button'><p><mat-spinner diameter="20"></mat-spinner></p></div>`,
      ].join('\n')
    ),
    ['1 <mat-spinner> in <a>:1', '2 <mat-spinner> in <div>:2', '3 <mat-spinner> in <div>:3']
  );
  check(
    'a spinner in a button, a link or a role="button" that binds [attr.tabindex]="null" passes',
    spinnerHits(
      [
        `<button><mat-spinner diameter="20" [attr.tabindex]="null" aria-hidden="true"></mat-spinner></button>`,
        `<a href="#"><mat-spinner [attr.tabindex]='null' /></a>`,
        `<div role="button"><mat-progress-spinner [attr.tabindex]="null" /></div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a spinner outside any control is not read: beside a button, after one closed, in a plain element or another role, or in a comment',
    spinnerHits(
      [
        `<div class="edge-row"><mat-spinner diameter="24" aria-hidden="true" /></div>`,
        `<button>Save</button><mat-spinner />`,
        `<div role="status"><button><mat-icon>add</mat-icon></button><mat-spinner></mat-spinner></div>`,
        `<button><!-- <mat-spinner /> --></button>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a button inside an @if block is read, and so is a spinner inside an @if or an @else in the button',
    spinnerHits(
      [
        `@if (open()) {`,
        `  <button [attr.aria-busy]="busy()">`,
        `    @if (busy()) {`,
        `      <mat-spinner diameter="20" aria-hidden="true"></mat-spinner>`,
        `    } @else {`,
        `      <mat-spinner diameter="18" />`,
        `    }`,
        `  </button>`,
        `}`,
      ].join('\n')
    ),
    ['4 <mat-spinner> in <button>:2', '6 <mat-spinner> in <button>:2']
  );
  check(
    'a mat-progress-spinner and a mat-progress-bar are read like a mat-spinner',
    spinnerHits(`<button><mat-progress-spinner mode="indeterminate" /></button>\n<button><mat-progress-bar /></button>`),
    ['1 <mat-progress-spinner> in <button>:1', '2 <mat-progress-bar> in <button>:2']
  );
  check(
    'a mat-progress-bar in a control that binds [attr.tabindex]="null" passes, one outside any control is not read, and a longer tag is not one',
    spinnerHits(
      [
        `<button><mat-progress-bar mode="indeterminate" [attr.tabindex]="null" aria-hidden="true"></mat-progress-bar></button>`,
        `<div class="card"><mat-progress-bar [value]="percent()" /></div>`,
        `<button><mat-progress-bar-legend /></button>`,
      ].join('\n')
    ),
    []
  );
  check(
    'only [attr.tabindex]="null" passes: a literal tabindex, the input [tabindex], another value and the words inside another attribute are hits',
    spinnerHits(
      [
        `<button><mat-spinner tabindex="-1" /></button>`,
        `<button><mat-spinner [tabindex]="null" /></button>`,
        `<button><mat-spinner [attr.tabindex]="-1" /></button>`,
        `<button><mat-spinner title='[attr.tabindex]="null"' /></button>`,
      ].join('\n')
    ),
    [1, 2, 3, 4].map((line) => `${line} <mat-spinner> in <button>:${line}`)
  );
  check(
    'bind-attr.tabindex="null", the binding\'s other spelling, passes; bind-tabindex and another value do not',
    spinnerHits(
      [
        `<button><mat-spinner bind-attr.tabindex="null" /></button>`,
        `<button><mat-spinner bind-tabindex="null" /></button>`,
        `<button><mat-spinner bind-attr.tabindex="-1" /></button>`,
      ].join('\n')
    ),
    ['2 <mat-spinner> in <button>:2', '3 <mat-spinner> in <button>:3']
  );
  check(
    'a spinner inside an @for in a button is a hit',
    spinnerHits(`<button>\n  @for (dot of dots; track dot) {\n    <mat-spinner />\n  }\n</button>`),
    ['3 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner inside an @switch in a button is a hit, in a @case and in the @default',
    spinnerHits(
      `<button>\n  @switch (state()) {\n    @case ('busy') { <mat-spinner /> }\n    @default { <mat-spinner /> }\n  }\n</button>`
    ),
    ['3 <mat-spinner> in <button>:1', '4 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner inside an <ng-container> in a button is a hit',
    spinnerHits(`<button>\n  <ng-container *ngIf="busy()">\n    <mat-spinner />\n  </ng-container>\n</button>`),
    ['3 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner inside an <ng-template> written in a button is a hit',
    spinnerHits(`<button>\n  <ng-template [ngIf]="busy()">\n    <mat-spinner />\n  </ng-template>\n</button>`),
    ['3 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner after a self-closing custom element in a button is a hit, and one after the button is not read',
    spinnerHits(`<button>\n  <app-category-chip size="sm" />\n  <mat-spinner />\n</button>\n<mat-spinner />`),
    ['3 <mat-spinner> in <button>:1']
  );
  check(
    'a spinner in an <ng-template> written outside the button whose outlet stamps it is a hit at its own line, the template before the button or after it',
    [
      spinnerHits(`<ng-template #wait><mat-spinner /></ng-template>\n<button><ng-container [ngTemplateOutlet]="wait" /></button>`),
      spinnerHits(`<button>\n  <span><ng-container [ngTemplateOutlet]="wait" /></span>\n</button>\n<ng-template ref-wait>\n  <mat-spinner />\n</ng-template>`),
      spinnerHits(
        `<ng-template #wait><mat-spinner [attr.tabindex]="null" /></ng-template>\n<button><ng-container [ngTemplateOutlet]="wait" /></button>`
      ),
    ],
    [['1 <mat-spinner> in <button>:2'], ['5 <mat-spinner> in <button>:1'], []]
  );
  check(
    'an outlet names its template in each spelling: bound, bind-, starred with a context or with none, and a ternary that may give it',
    [
      '[ngTemplateOutlet]="wait"',
      'bind-ngTemplateOutlet="wait"',
      '*ngTemplateOutlet="wait"',
      '*ngTemplateOutlet="wait; context: { $implicit: other }"',
      '*ngTemplateOutlet="wait context: ctx"',
      '[ngTemplateOutlet]="busy() ? wait : null"',
    ].map((outlet) => spinnerHits(`<ng-template #wait><mat-spinner /></ng-template>\n<button><ng-container ${outlet} /></button>`)),
    Array(6).fill(['1 <mat-spinner> in <button>:2'])
  );
  check(
    'an outlet stamps only the template it names, and where it stands: another template, a name inside a string or a context, a member of that name, an outlet outside any control or on the control itself',
    [
      `<button><ng-container [ngTemplateOutlet]="other" /></button>`,
      `<button><ng-container [ngTemplateOutlet]="pick('wait')" /></button>`,
      `<button><ng-container *ngTemplateOutlet="other; context: { $implicit: wait }" /></button>`,
      `<button><ng-container [ngTemplateOutlet]="other" [ngTemplateOutletContext]="{ $implicit: wait }" /></button>`,
      `<button><ng-container [ngTemplateOutlet]="row.wait" /></button>`,
      `<ng-container [ngTemplateOutlet]="wait" /><button>Go</button>`,
      `<button [ngTemplateOutlet]="wait">Go</button>`,
    ].map((outlet) => spinnerHits(`<ng-template #wait><mat-spinner /></ng-template>\n${outlet}`)),
    Array(7).fill([])
  );
  check(
    'a template stamped through another is followed to the control, and two that stamp each other end the search',
    [
      spinnerHits(
        `<ng-template #inner><mat-spinner /></ng-template>\n<ng-template #outer><ng-container [ngTemplateOutlet]="inner" /></ng-template>\n<button><ng-container [ngTemplateOutlet]="outer" /></button>`
      ),
      spinnerHits(
        `<ng-template #a><mat-spinner /><ng-container [ngTemplateOutlet]="b" /></ng-template>\n<ng-template #b><ng-container [ngTemplateOutlet]="a" /></ng-template>`
      ),
    ],
    [['1 <mat-spinner> in <button>:3'], []]
  );
  check(
    'a spinner is one hit however many controls stamp its template, and the control written around it inside the template is its own',
    [
      spinnerHits(
        `<ng-template #wait><mat-spinner /></ng-template>\n<button><ng-container [ngTemplateOutlet]="wait" /></button>\n<a><ng-container [ngTemplateOutlet]="wait" /></a>`
      ),
      spinnerHits(
        `<ng-template #wait>\n  <button><mat-spinner /></button>\n</ng-template>\n<div role="button"><ng-container [ngTemplateOutlet]="wait" /></div>`
      ),
    ],
    [['1 <mat-spinner> in <button>:2'], ['2 <mat-spinner> in <button>:2']]
  );
  check(
    'an inline template is read at its lines in the .ts file',
    (() => {
      const inline = inlineTemplateOf(
        ['@Component({', "  selector: 'app-retry',", '  template: `', '    <button><mat-spinner /></button>', '  `,', '})'].join('\n')
      );
      return inline === null ? null : spinnerHits(inline.source, inline.offset);
    })(),
    ['4 <mat-spinner> in <button>:4']
  );
  check(
    'the shared spinner\'s tag in a button is no hit, a limit: its own template holds the binding on the spinner inside it',
    spinnerHits(`<button><app-loading-spinner size="sm" /></button>`),
    []
  );
  check(
    'a role that is bound is not read, a limit',
    spinnerHits(`<div [attr.role]="'button'"><mat-spinner /></div>`),
    []
  );
  check(
    'the reader keeps every spinner that stands in a control, whether it takes focus or not, for the run\'s count',
    readControlSpinners(
      `<mat-spinner />\n<button><mat-spinner [attr.tabindex]="null" /></button>\n<div role="button"><a><mat-spinner /></a></div>`
    ).map(({ line, control, focusable }) => ({ line, control, focusable })),
    [
      { line: 2, control: 'button', focusable: false },
      { line: 3, control: 'a', focusable: true },
    ]
  );

  check(
    'a spinner in a control of another kind is not read, a limit: another control\'s literal role, a button toggle, a chip that acts and a panel header',
    spinnerHits(
      [
        `<div role="menuitem"><mat-spinner /></div>`,
        `<div role="tab"><mat-spinner /></div>`,
        `<span role='link'><mat-spinner /></span>`,
        `<div role="switch"><mat-progress-bar /></div>`,
        `<mat-button-toggle value="a"><mat-spinner /></mat-button-toggle>`,
        `<mat-chip-option><mat-spinner /></mat-chip-option>`,
        `<mat-chip-row><mat-progress-bar /></mat-chip-row>`,
        `<mat-expansion-panel-header><mat-panel-title><mat-spinner /></mat-panel-title></mat-expansion-panel-header>`,
      ].join('\n')
    ),
    []
  );

  /** The fifteenth rule's hits over `source`, each `line in <control>:at`, the shared spinner's line and the innermost control around it with that control's line. */
  const sharedHits = (source, offset = 0) =>
    scanDoubleNamingSpinners(source).map(({ line, control, at }) => `${line + offset} in <${control}>:${at + offset}`);
  const BUSY = `[message]="'x.busy' | translate"`;

  check(
    'a shared spinner in a button with no inControl is a hit, at its line',
    sharedHits(`<button>\n  <app-loading-spinner ${BUSY} />\n</button>`),
    ['2 in <button>:1']
  );
  check(
    'a shared spinner in a button with [inControl]="true" and a message passes, the message bound or literal',
    sharedHits(
      `<button><app-loading-spinner [inControl]="true" ${BUSY} /></button>\n<button><app-loading-spinner message="Busy" [inControl]="true"></app-loading-spinner></button>`
    ),
    []
  );
  check(
    'only [inControl]="true" passes: false, another expression, the literal and the bind- spellings and the words inside another attribute are hits',
    sharedHits(
      [
        `<button><app-loading-spinner [inControl]="false" ${BUSY} /></button>`,
        `<button><app-loading-spinner [inControl]="busy()" ${BUSY} /></button>`,
        `<button><app-loading-spinner inControl="true" ${BUSY} /></button>`,
        `<button><app-loading-spinner inControl ${BUSY} /></button>`,
        `<button><app-loading-spinner bind-inControl="true" ${BUSY} /></button>`,
        `<button><app-loading-spinner title='[inControl]="true"' ${BUSY} /></button>`,
      ].join('\n')
    ),
    [1, 2, 3, 4, 5, 6].map((line) => `${line} in <button>:${line}`)
  );
  check(
    'a shared spinner in a control with [inControl]="true" and no message, or an empty one, is a hit',
    sharedHits(
      [
        `<button><app-loading-spinner [inControl]="true" /></button>`,
        `<button><app-loading-spinner [inControl]="true" message="" /></button>`,
        `<button><app-loading-spinner [inControl]="true" title="message" /></button>`,
      ].join('\n')
    ),
    [1, 2, 3].map((line) => `${line} in <button>:${line}`)
  );
  check(
    'a shared spinner in an element with a literal role="button" is read',
    sharedHits(`<div role="button" tabindex="0">\n  <app-loading-spinner ${BUSY} />\n</div>`),
    ['2 in <div>:1']
  );
  check(
    'a shared spinner in a link is read',
    sharedHits(`<a routerLink="/data"><app-loading-spinner ${BUSY} /></a>`),
    ['1 in <a>:1']
  );
  check(
    'a shared spinner outside any control is not this rule\'s: beside a button, after one closed, in a plain element or another role',
    sharedHits(
      [
        `<div class="scanning-overlay"><app-loading-spinner ${BUSY} /></div>`,
        `<button>Save</button><app-loading-spinner />`,
        `<div role="status"><app-loading-spinner size="sm" /></div>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a shared spinner inside an @if arm in a control is read',
    sharedHits(`<button>\n  @if (busy()) {\n    <app-loading-spinner ${BUSY} />\n  } @else {\n    Go\n  }\n</button>`),
    ['3 in <button>:1']
  );
  check(
    'a shared spinner in a template a control stamps is read as in that control, let through only where every control that stamps it names itself',
    [
      sharedHits(`<ng-template #wait><app-loading-spinner ${BUSY} /></ng-template>\n<button><ng-container [ngTemplateOutlet]="wait" /></button>`),
      sharedHits(
        `<ng-template #wait><app-loading-spinner [inControl]="true" ${BUSY} /></ng-template>\n<button><ng-container [ngTemplateOutlet]="wait" /></button>`
      ),
      sharedHits(
        `<ng-template #wait><app-loading-spinner ${BUSY} /></ng-template>\n<button aria-label="Open"><ng-container [ngTemplateOutlet]="wait" /></button>`
      ),
      sharedHits(
        `<ng-template #wait><app-loading-spinner ${BUSY} /></ng-template>\n<button aria-label="Open"><ng-container [ngTemplateOutlet]="wait" /></button>\n<a><ng-container [ngTemplateOutlet]="wait" /></a>`
      ),
    ],
    [['1 in <button>:2'], [], [], ['1 in <a>:3']]
  );
  check(
    'a commented-out shared spinner in a control is not read',
    sharedHits(`<button>\n  <!-- <app-loading-spinner /> -->\n</button>`),
    []
  );
  check(
    'an inline template\'s shared spinner is reported at its line in the .ts file',
    (() => {
      const inline = inlineTemplateOf(
        ['@Component({', "  selector: 'app-retry',", '  template: `', '    <button><app-loading-spinner /></button>', '  `,', '})'].join('\n')
      );
      return inline === null ? null : sharedHits(inline.source, inline.offset);
    })(),
    ['4 in <button>:4']
  );
  check(
    'the reader keeps every shared spinner that stands in a control, in form or not, for the run\'s count',
    readControlSharedSpinners(
      `<app-loading-spinner />\n<button><app-loading-spinner [inControl]="true" message="Busy" /></button>\n<a><app-loading-spinner /></a>`
    ).map(({ line, control, hidden, named }) => ({ line, control, hidden, named })),
    [
      { line: 2, control: 'button', hidden: true, named: true },
      { line: 3, control: 'a', hidden: false, named: false },
    ]
  );

  check(
    'a bound message that is an empty literal is no message: an empty string in either quote, null and undefined, and a blank literal one',
    sharedHits(
      [
        `<button><app-loading-spinner [inControl]="true" [message]="''" /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]='""' /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]="null" /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]="undefined" /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]=" ( null ) " /></button>`,
        `<button><app-loading-spinner [inControl]="true" message="  " /></button>`,
      ].join('\n')
    ),
    [1, 2, 3, 4, 5, 6].map((line) => `${line} in <button>:${line}`)
  );
  check(
    'a message that only looks empty passes: a quoted word, a literal message that spells null, a name that begins with null',
    sharedHits(
      [
        `<button><app-loading-spinner [inControl]="true" [message]="'null'" /></button>`,
        `<button><app-loading-spinner [inControl]="true" message="null" /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]="nullable()" /></button>`,
        `<button><app-loading-spinner [inControl]="true" [message]="undefinedText" /></button>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a shared spinner in a control of another kind is not this rule\'s, a limit: another control\'s literal role, a button toggle, a chip that acts and a panel header',
    sharedHits(
      [
        `<div role="menuitem"><app-loading-spinner ${BUSY} /></div>`,
        `<div role="tab"><app-loading-spinner ${BUSY} /></div>`,
        `<span role='link'><app-loading-spinner ${BUSY} /></span>`,
        `<div role="switch"><app-loading-spinner ${BUSY} /></div>`,
        `<mat-button-toggle value="a"><app-loading-spinner ${BUSY} /></mat-button-toggle>`,
        `<mat-chip-option><app-loading-spinner ${BUSY} /></mat-chip-option>`,
        `<mat-chip-row><app-loading-spinner ${BUSY} /></mat-chip-row>`,
        `<mat-expansion-panel-header><mat-panel-title><app-loading-spinner ${BUSY} /></mat-panel-title></mat-expansion-panel-header>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a control named by its own aria-label or aria-labelledby takes no name from what it holds, and its shared spinner is let through as it stands',
    sharedHits(
      [
        `<button aria-label="Open receipt"><app-loading-spinner ${BUSY} /></button>`,
        `<button [attr.aria-label]="'x.open' | translate"><app-loading-spinner /></button>`,
        `<a [aria-label]="name()"><app-loading-spinner ${BUSY} /></a>`,
        `<div role="button" aria-labelledby="zone-title"><app-loading-spinner ${BUSY} /></div>`,
        `<div role="button" [attr.aria-labelledby]="titleId"><app-loading-spinner ${BUSY} /></div>`,
        `<a bind-attr.aria-label="name()"><app-loading-spinner ${BUSY} /></a>`,
      ].join('\n')
    ),
    []
  );
  check(
    'a label that may name nothing does not let the spinner through: an empty one, null, a ternary with an empty branch, one on an element further out, one on the spinner, and the words inside another attribute',
    sharedHits(
      [
        `<button aria-label=""><app-loading-spinner ${BUSY} /></button>`,
        `<button [attr.aria-label]="null"><app-loading-spinner ${BUSY} /></button>`,
        `<button [attr.aria-label]="busy() ? null : ('x.open' | translate)"><app-loading-spinner ${BUSY} /></button>`,
        `<div role="button" aria-label="Zone"><button><app-loading-spinner ${BUSY} /></button></div>`,
        `<button><app-loading-spinner aria-label="Busy" ${BUSY} /></button>`,
        `<button title='aria-label="Open"'><app-loading-spinner ${BUSY} /></button>`,
        `<button data-aria-label="Open"><app-loading-spinner ${BUSY} /></button>`,
      ].join('\n')
    ),
    [1, 2, 3, 4, 5, 6, 7].map((line) => `${line} in <button>:${line}`)
  );
  check(
    'the reader keeps a shared spinner in a control named by its label, marked as such, for the run\'s count',
    readControlSharedSpinners(
      `<button aria-label="Open"><app-loading-spinner /></button>\n<a routerLink="/data"><app-loading-spinner [inControl]="true" message="Busy" /></a>`
    ).map(({ line, control, hidden, named, labelled }) => ({ line, control, hidden, named, labelled })),
    [
      { line: 1, control: 'button', hidden: false, named: false, labelled: true },
      { line: 2, control: 'a', hidden: true, named: true, labelled: false },
    ]
  );

  /** The fourteenth rule's hits over `source`, each `line in <control>:at`, the flag's line and the innermost control around it with that control's line. */
  const flagHits = (source, offset = 0) =>
    scanUnopenedFlags(source).map(({ line, control, at }) => `${line + offset} in <${control}>:${at + offset}`);
  const HIDDEN_FLAG = '<mat-icon class="verify-flag" [matTooltip]="tip()" matTooltipPosition="above" aria-hidden="true">error_outline</mat-icon>';

  check(
    'a hidden flag in a button that does not open it is a hit, at the icon\'s line',
    flagHits(`<button\n  type="button"\n  [attr.aria-label]="name()">\n  ${HIDDEN_FLAG}\n</button>`),
    ['4 in <button>:1']
  );
  check(
    'the same button carrying appOpenFlagTooltip is no hit',
    flagHits(`<button\n  type="button"\n  appOpenFlagTooltip\n  [attr.aria-label]="name()">\n  ${HIDDEN_FLAG}\n</button>`),
    []
  );
  check(
    'the attribute on an outer control only, the innermost control bare, is a hit',
    flagHits(`<div role="button" appOpenFlagTooltip>\n  <button>\n    ${HIDDEN_FLAG}\n  </button>\n</div>`),
    ['3 in <button>:2']
  );
  check(
    'the attribute on an element that is no control does not open a flag for the control inside it',
    flagHits(`<div appOpenFlagTooltip>\n  <button>${HIDDEN_FLAG}</button>\n</div>`),
    ['2 in <button>:2']
  );
  check(
    'a flag in a bare mat-button-toggle, the form\'s type segment, is a hit',
    flagHits(`<mat-button-toggle value="expense" [aria-label]="name()">\n  @if (flagged()) {\n    ${HIDDEN_FLAG}\n  }\n</mat-button-toggle>`),
    ['3 in <mat-button-toggle>:1']
  );
  check(
    'a flag in a mat-button-toggle that opens it is no hit',
    flagHits(`<mat-button-toggle value="expense" appOpenFlagTooltip [aria-label]="name()">\n  @if (flagged()) {\n    ${HIDDEN_FLAG}\n  }\n</mat-button-toggle>`),
    []
  );
  check(
    'a flag in an element with a literal control role is a hit, and none once it carries the attribute',
    [
      flagHits(`<span role="switch" tabindex="0">\n  ${HIDDEN_FLAG}\n</span>`),
      flagHits(`<span role="switch" tabindex="0" appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n</span>`),
    ],
    [['2 in <span>:1'], []]
  );
  check(
    'a flag in the @if arm of a control whose @else holds a plain glyph is a hit',
    flagHits(`<button>\n  @if (doubted()) {\n    ${HIDDEN_FLAG}\n  } @else {\n    <mat-icon>calendar_today</mat-icon>\n  }\n</button>`),
    ['3 in <button>:1']
  );
  check(
    'a named tooltip icon, aria-hidden="false", in a control or in none is the fifth rule\'s and no hit here',
    [
      flagHits('<button><mat-icon role="img" [matTooltip]="t()" [attr.aria-label]="t()" aria-hidden="false">a</mat-icon></button>'),
      flagHits('<div><mat-icon role="img" [matTooltip]="t()" [attr.aria-label]="t()" aria-hidden="false" tabindex="0">a</mat-icon></div>'),
    ],
    [[], []]
  );
  check(
    'a hidden icon with no tooltip inside a control is no hit',
    flagHits('<button><mat-icon aria-hidden="true">add</mat-icon></button>'),
    []
  );
  check(
    'matTooltipPosition alone is no tooltip',
    flagHits('<button><mat-icon matTooltipPosition="above" aria-hidden="true">add</mat-icon></button>'),
    []
  );
  check(
    'a bound and a literal matTooltip both count',
    flagHits(
      '<button><mat-icon [matTooltip]="t()" aria-hidden="true">a</mat-icon></button>\n<button><mat-icon matTooltip="Doubted" aria-hidden="true">a</mat-icon></button>'
    ),
    ['1 in <button>:1', '2 in <button>:2']
  );
  check(
    'a commented-out flag is not read',
    flagHits(`<button>\n  <!-- ${HIDDEN_FLAG} -->\n</button>`),
    []
  );
  check(
    'a void and a self-closed element between the control and its flag do not close it, and a flag after the control is not read',
    flagHits(`<button>\n  <img src="a.png" alt="">\n  <app-category-chip size="sm" />\n  ${HIDDEN_FLAG}\n</button>\n${HIDDEN_FLAG}`),
    ['4 in <button>:1']
  );
  check(
    'a void control and a self-closed control hold nothing: a flag written after one is not read as standing in it',
    [
      flagHits(`<mat-form-field>\n  <input matInput>\n  ${HIDDEN_FLAG}\n</mat-form-field>`),
      flagHits(`<div>\n  <mat-datepicker-toggle [for]="picker" />\n  ${HIDDEN_FLAG}\n</div>`),
      flagHits(`<button appOpenFlagTooltip>\n  <input type="hidden">\n  <mat-checkbox />\n  ${HIDDEN_FLAG}\n</button>`),
    ],
    [[], [], []]
  );
  check(
    'a hidden flag inside no control is no hit, a limit',
    flagHits(`<div class="amount-section">\n  ${HIDDEN_FLAG}\n</div>`),
    []
  );
  check(
    'a bound aria-hidden is not read, a limit',
    flagHits('<button><mat-icon [matTooltip]="t()" [attr.aria-hidden]="true">a</mat-icon></button>'),
    []
  );
  check(
    'an attribute whose name only ends in aria-hidden is not the literal one: a data- attribute, and an unbracketed attr. spelling',
    [
      flagHits('<button><mat-icon [matTooltip]="t()" data-aria-hidden="true">a</mat-icon></button>'),
      flagHits('<button><mat-icon [matTooltip]="t()" attr.aria-hidden="true">a</mat-icon></button>'),
    ],
    [[], []]
  );
  check(
    'a literal aria-hidden in single quotes is read as one in double quotes is',
    flagHits("<button>\n  <mat-icon [matTooltip]=\"t()\" aria-hidden='true'>a</mat-icon>\n</button>"),
    ['2 in <button>:1']
  );
  check(
    'a tooltip icon with no aria-hidden of its own, which MatIcon hides itself, is not read, a limit',
    flagHits('<button><mat-icon [matTooltip]="t()">a</mat-icon></button>'),
    []
  );
  check(
    'a flag at any depth inside its control, in an element that is no control, is read',
    flagHits(`<button>\n  <span class="chip-figure">\n    ${HIDDEN_FLAG}\n  </span>\n</button>`),
    ['3 in <button>:1']
  );
  check(
    'only the whole attribute opens a flag: a longer name, and the name inside another attribute\'s value, do not',
    [
      flagHits(`<button appOpenFlagTooltipOff>${HIDDEN_FLAG}</button>`),
      flagHits(`<button class="appOpenFlagTooltip" [class.open]="appOpenFlagTooltip">${HIDDEN_FLAG}</button>`),
    ],
    [['1 in <button>:1'], ['1 in <button>:1']]
  );
  check(
    'an inline template\'s flag is reported at its line in the .ts file',
    (() => {
      const inline = inlineTemplateOf(
        ['@Component({', "  selector: 'app-chip',", '  template: `', `    <button>${HIDDEN_FLAG}</button>`, '  `,', '})'].join('\n')
      );
      return inline === null ? null : flagHits(inline.source, inline.offset);
    })(),
    ['4 in <button>:4']
  );

  /** The hits of the fourteenth rule's second clause over `source`, each `line in <control>:at beside second`, `second` the other tooltip's line. */
  const secondHits = (source) =>
    scanSecondTooltips(source).map(({ line, control, at, second }) => `${line} in <${control}>:${at} beside ${second}`);

  check(
    'one flag to a control that opens it holds no second tooltip',
    secondHits(`<button appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n  <mat-icon aria-hidden="true">add</mat-icon>\n</button>\n<button appOpenFlagTooltip>${HIDDEN_FLAG}</button>`),
    []
  );
  check(
    'two flags in one control are each a hit beside the other, the control opening them or not',
    [
      secondHits(`<button appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n  ${HIDDEN_FLAG}\n</button>`),
      secondHits(`<button>\n  ${HIDDEN_FLAG}\n  ${HIDDEN_FLAG}\n</button>`),
    ],
    [
      ['2 in <button>:1 beside 3', '3 in <button>:1 beside 2'],
      ['2 in <button>:1 beside 3', '3 in <button>:1 beside 2'],
    ]
  );
  check(
    'a flag beside another element\'s tooltip, bound or literal, before it or after it and at any depth, is a hit',
    [
      secondHits(`<button appOpenFlagTooltip>\n  <span><span matTooltip="Full name">A</span></span>\n  ${HIDDEN_FLAG}\n</button>`),
      secondHits(`<mat-button-toggle appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n  <span [matTooltip]="full()">A</span>\n</mat-button-toggle>`),
    ],
    [['3 in <button>:1 beside 2'], ['2 in <mat-button-toggle>:1 beside 3']]
  );
  check(
    'a second tooltip in a control nested in the flag\'s own is a hit, and one in the control around it is none',
    [
      secondHits(`<div role="button" appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n  <button><span matTooltip="Open">o</span></button>\n</div>`),
      secondHits(`<div role="button">\n  <span matTooltip="Open">o</span>\n  <button appOpenFlagTooltip>${HIDDEN_FLAG}</button>\n</div>`),
    ],
    [['2 in <div>:1 beside 3'], []]
  );
  check(
    'two flags in arms that never render at once are one to the control, and two in separate @if blocks are not',
    [
      secondHits(`<button appOpenFlagTooltip>\n  @if (a()) {\n    ${HIDDEN_FLAG}\n  } @else if (b()) {\n    ${HIDDEN_FLAG}\n  }\n</button>`),
      secondHits(`<button appOpenFlagTooltip>\n  @switch (kind()) {\n    @case ('a') {\n      ${HIDDEN_FLAG}\n    }\n    @default {\n      ${HIDDEN_FLAG}\n    }\n  }\n</button>`),
      secondHits(`<button appOpenFlagTooltip>\n  @if (a()) {\n    ${HIDDEN_FLAG}\n  }\n  @if (b()) {\n    ${HIDDEN_FLAG}\n  }\n</button>`),
    ],
    [[], [], ['3 in <button>:1 beside 6', '6 in <button>:1 beside 3']]
  );
  check(
    'two tooltips in a control that holds no hidden flag, a commented-out second one and matTooltipPosition alone are no hit',
    [
      secondHits('<button><span matTooltip="A">a</span><span matTooltip="B">b</span></button>'),
      secondHits(`<button appOpenFlagTooltip>\n  ${HIDDEN_FLAG}\n  <!-- ${HIDDEN_FLAG} -->\n  <span matTooltipPosition="above">a</span>\n</button>`),
    ],
    [[], []]
  );
  check(
    'a second tooltip on the control itself, and one flag in a repeat, are not counted, a limit',
    [
      secondHits(`<button appOpenFlagTooltip matTooltip="Open">${HIDDEN_FLAG}</button>`),
      secondHits(`<button appOpenFlagTooltip>\n  @for (reason of reasons(); track reason) {\n    ${HIDDEN_FLAG}\n  }\n</button>`),
    ],
    [[], []]
  );
  check(
    'the reader keeps every hidden flag that stands in a control, opened or not, for the run\'s count',
    readControlFlags(
      `${HIDDEN_FLAG}\n<button appOpenFlagTooltip>${HIDDEN_FLAG}</button>\n<mat-button-toggle>${HIDDEN_FLAG}</mat-button-toggle>`
    ).map(({ line, control, opened }) => ({ line, control, opened })),
    [
      { line: 2, control: 'button', opened: true },
      { line: 3, control: 'mat-button-toggle', opened: false },
    ]
  );

  /** The sixteenth rule's hits over `source`, each `line <tag> attr`. */
  const linkHits = (source) => scanLinksOffAnchors(source).map(({ line, tag, attr }) => `${line} <${tag}> ${attr}`);

  check(
    'a routerLink on an element that is no <a> and no <button> is a hit in each spelling, at the attribute\'s own line',
    [
      linkHits('<div routerLink="/data">Data</div>'),
      linkHits('<li\n  class="kind"\n  [routerLink]="kind.route"\n>Data</li>'),
      linkHits('<span bind-routerLink="route()">Data</span>'),
      linkHits('<mat-card routerLink="/{{ page }}" role="link" tabindex="0">Data</mat-card>'),
      linkHits('<app-tile routerLink />'),
    ],
    [['1 <div> routerLink'], ['3 <li> [routerLink]'], ['1 <span> bind-routerLink'], ['1 <mat-card> routerLink'], ['1 <app-tile> routerLink']]
  );
  check(
    'a routerLink on an <a> or a <button> is no hit, with Material\'s attribute on it or not',
    linkHits('<a routerLink="/data">Data</a>\n<a mat-button [routerLink]="r">Data</a>\n<button mat-menu-item routerLink="/settings">Settings</button>'),
    []
  );
  check(
    'a routerLink on an <area> or an <svg:a> is no hit, a link each, and on another tag of either kind it is',
    [
      linkHits('<map name="m"><area routerLink="/data" alt="Data" /></map>'),
      linkHits('<svg><svg:a [routerLink]="r"><svg:text>Data</svg:text></svg:a></svg>'),
      linkHits('<svg><svg:g routerLink="/data"></svg:g></svg>\n<map routerLink="/data"></map>'),
    ],
    [[], [], ['1 <svg:g> routerLink', '2 <map> routerLink']]
  );
  check(
    'only the whole attribute is a routerLink: routerLinkActive and its options, a reference to one, a word inside another attribute\'s value and a commented-out tag are no hit',
    linkHits(
      [
        '<li routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" #rla="routerLinkActive"><a routerLink="/a">A</a></li>',
        '<div title="routerLink" [class.on]="routerLink">A</div>',
        '<!-- <div routerLink="/data">Data</div> -->',
      ].join('\n')
    ),
    []
  );
  check(
    'a routerLink inside a block, inside an <ng-template> and in an inline template is read, the last at its line in the .ts file',
    [
      linkHits('@if (open()) {\n  <ng-template #row>\n    <tr routerLink="/a"></tr>\n  </ng-template>\n}'),
      (() => {
        const inline = inlineTemplateOf(['@Component({', '  template: `', '    <p routerLink="/a">A</p>', '  `,', '})'].join('\n'));
        return inline === null ? null : scanLinksOffAnchors(inline.source).map(({ line }) => line + inline.offset);
      })(),
    ],
    [['3 <tr> routerLink'], [3]]
  );

  const failed = cases.filter((c) => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the checker itself is broken.`);
    process.exit(1);
  }
  console.log(`check-icon-labels self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
