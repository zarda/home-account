#!/usr/bin/env node
/**
 * Four rules over Material usage, the second, third and fourth written at the
 * end of this header.
 *
 * Fails when a component's `imports: [...]` names a Material NgModule whose
 * template uses none of that module's selectors.
 *
 * Nothing else in the repo can see this. ESLint's no-unused-vars counts the
 * symbol as used the moment it appears inside `imports: [...]`; the other
 * guards under scripts/ read stylesheets, catalogs and prompt call sites, not
 * component metadata; and Angular's own `unusedStandaloneImports` diagnostic
 * is blind to NgModules by construction — getUnusedSymbols pushes a symbol
 * only when it is a standalone directive, component or pipe, so no NG8113 is
 * ever raised for a `Mat*Module` whatever level the check is set to. Dead
 * entries had lived through every gate before this script existed, and the
 * last of them was invisible to a grep too: `mat-button-toggle` contains
 * the string `mat-button`, so looking for a dead MatButtonModule by hand
 * turns up a live MatButtonToggleModule and stops there.
 *
 * Dead entries are not free: each one puts its module's directives in the
 * component's template scope and its providers in the component's injector,
 * and each one is a claim about the template that the next edit can falsify
 * without anything saying so.
 *
 * The table is the risk, not the parser. A selector the table misspells or
 * omits fails a component that is genuinely using the module — a false
 * failure on live code, which is worse than the dead entry the check was
 * written to catch. So the table carries each module's full exported selector
 * set verbatim from the package, and --self-test asserts every string in it
 * against the selectors the installed @angular/material actually declares: a
 * rename in a Material upgrade breaks the self-test, not the app. The traps
 * the table exists for, all of them live in 22.1.4:
 *   - MatButtonModule's selectors are `mat-button`, `mat-flat-button`,
 *     `mat-stroked-button`, `mat-icon-button`, `mat-raised-button`,
 *     `mat-fab`, `mat-mini-fab` and their camelCase forms — `mat-button`
 *     is one of them. What keeps `mat-button-toggle-group` from counting
 *     as a MatButtonModule use is the `(?![\w-])` boundary in
 *     selectorUsed, not the table's contents; the icon button is
 *     declared in _icon-button-chunk.mjs, not button.mjs.
 *   - MatTooltipModule and MatFormFieldModule declare their selectors in
 *     _tooltip-chunk.mjs / _form-field-chunk.mjs, not in their entry points,
 *     which read as selector-free files.
 *   - Three modules re-export another module's selectors: MatListModule
 *     exports MatDividerModule, MatInputModule exports MatFormFieldModule,
 *     MatSelectModule exports MatOptionModule. A template holding only
 *     `mat-divider`, `mat-form-field` or `mat-option` is using the outer
 *     module, and the edges are asserted in --self-test.
 *
 * Matching is deliberately lenient, because every direction of error but one
 * is recoverable. A selector with an attribute part is matched on the
 * attribute alone and never on the element it is declared against, so a
 * `mat-stroked-button` wrapped onto its own line, well away from its
 * `<button`, still reads as a use; both the bare and the bound spellings
 * count (`matTooltip`, `[matTooltip]="…"`); and markup inside an HTML comment
 * counts as a use. Each of those can only make the check miss a dead entry,
 * never invent one.
 *
 * What it deliberately cannot see:
 *   - A module outside the table. Skipped, counted and named in the output,
 *     so the table's coverage is a fact on screen rather than an assumption.
 *   - Spec files. A test host's imports belong to the spec that declares it,
 *     and its template is usually a stub that proves nothing either way.
 *   - The standalone half of the same defect — a directive, component or pipe
 *     listed in `imports` and unused in the template. That one Angular does
 *     see: it is NG8113, raised as an error by the extendedDiagnostics block
 *     in tsconfig.json.
 *
 * The second rule: a `<mat-select>` that offers a null or undefined option
 * can select it. Material (22.1.4) reads an option whose value is null or
 * undefined as a reset option unless the select sets
 * `canSelectNullableOptions`, so a model holding either shows an empty
 * trigger with its label unfloated, whatever the option is labelled ("Same
 * day as the start date", "Off", "None", "All"). In any `*.html` under
 * src/app, a `<mat-select …>` whose body, up to its own `</mat-select>`
 * (matched exactly, so a `<mat-select-trigger>` ahead of the options does not
 * end it), holds a `<mat-option` bound `[value]="null"` or
 * `[value]="undefined"` must carry `canSelectNullableOptions` on its opening
 * tag. The app-wide `MAT_SELECT_CONFIG` is not the fix: it would change every
 * select in the app, the eager ones included (the transaction form is one,
 * through the static import in core/services/quick-add.service.ts), so the
 * attribute is set on the select that needs it. Only a literal `false` on the
 * attribute fails the check; a bound expression is trusted.
 *
 * What the second rule cannot see:
 *   - An option whose null comes from data. The recurring dialog's reminder
 *     select is `@for (option of reminderOptions)`, and `reminderOptions` in
 *     the .ts begins `{ value: null, … }`; no template says so. That select
 *     carries the attribute, and the dialog's real-template spec
 *     (recurring-form-dialog.component.spec.ts) is what covers it.
 *   - An option bound to an expression that evaluates to undefined without
 *     naming it, such as `[value]="void 0"`. The rule matches the literals
 *     `null` and `undefined` and nothing else; no template spells an empty
 *     option any other way today.
 *   - An inline `template:` in a .ts file. None holds a select today.
 *
 * The third rule: a component whose template declares a `<mat-datepicker>`
 * lists `RelabelOpenCalendarDirective` in its `imports`. Material (22.1.4)
 * copies the calendar's close label once, when the calendar opens, and
 * listens to nothing afterwards, so a calendar open across a change of
 * language keeps the old one; the directive, whose selector is
 * `mat-datepicker`, rewrites it. A standalone directive matches only in a
 * component that imports it, and one that does not fails in silence: the
 * calendar works and only its hidden close button is in the wrong language.
 * Angular's NG8113 sees the opposite mistake, the directive imported by a
 * template with no calendar. A calendar projected into another component's
 * content, such as a `<mat-form-field>`'s, is matched in the template that
 * writes it, by this rule and by the directive alike.
 *
 * A calendar created in code is held to the same rule. In a non-spec .ts
 * file under src/app, comments masked, a `createComponent(` (the
 * ViewContainerRef method or the standalone function) or a
 * `new ComponentPortal(` whose first argument is `MatDatepicker` fails
 * unless the call names `RelabelOpenCalendarDirective`, which all three take
 * in their `directives`: no template selector reaches such a calendar.
 *
 * A range picker fails whatever its component imports: a
 * `<mat-date-range-picker>` in a template, template comments masked, or a
 * `MatDateRangePicker` created in code. Its calendar copies its close label
 * and `MatCalendarBody.comparisonDateAccessibleName` the same way, and the
 * start and end dates' descriptions
 * (`MatDatepickerContent.startDateAccessibleName` / `endDateAccessibleName`),
 * which `MatDateRangePicker` forwards once from its inputs when it opens. The
 * directive, which matches `mat-datepicker` and writes the close label only,
 * relabels none of them; importing it changes nothing, and naming it in a
 * call's `directives` throws, since it injects `MatDatepicker`, which a range
 * picker does not provide. The directive, and this rule, are widened first.
 *
 * What the third rule cannot see: a calendar created in code under another
 * name, through an alias, a variable holding the class or a helper that
 * wraps the call; by a call whose type argument holds a parenthesis, as a
 * function type does; or by a call that follows an unescaped quote outside
 * a real string, a regex literal such as `/'/` say, which the scan reads as
 * opening one and which leaves no call it finds open. There is none today.
 * A call the scan finds and cannot close is reported and fails the run,
 * whatever it creates.
 *
 * The fourth rule: a card part (`mat-card-title`, `mat-card-subtitle`,
 * `mat-card-header` or `mat-card-content`, as an element or by its
 * attribute) whose `class` holds a Tailwind utility that Material's card
 * sheet overrides in the built app. The built app links the global sheet,
 * which holds the utilities, before the sheets components add as they
 * render, so a Material rule as heavy as the utility, or heavier, wins
 * there; Karma links the global sheet last, so on a tie the utility wins in
 * every spec, and a look a spec pins is not the look the app shows. The
 * sign-in title read 22px at weight 400 in the app for that reason while
 * its spec read 24px and 700.
 *
 * Past the four parts' class names, nothing in it is kept by hand. The
 * selectors that make each part and the properties Material sets on each,
 * with each rule's weight, are read from the installed card.mjs: a rule
 * counts for a part when the part's class stands in its last compound,
 * whatever stands before it, so a rule that holds only beside an avatar or
 * inside a header counts everywhere. What a utility sets, and how heavy its
 * selector is, come from the installed tailwindcss run over
 * tailwind.config.js, the generator and theme the build uses. So a variant
 * weighs what Tailwind makes of it: `sm:` and, under this config, `dark:`
 * keep the one class and are read like the bare utility; `hover:` and
 * `first:` add a pseudo-class and lose only to Material's rules of two
 * classes or more; a utility or variant aimed at the children
 * (`space-y-2`, `*:`) sets nothing on the part, and neither does a variant
 * aimed at a pseudo-element (`before:`, `after:`, `first-letter:`,
 * `marker:`, `file:`), whose rules are skipped as Material's own
 * pseudo-element rules are. An arbitrary value or property sets what it
 * names, as the bare utility would. A utility marked
 * `!` is important, wins on purpose and passes. Margin and padding,
 * physical or logical, are compared side by side; every other property
 * Material sets on these parts is a longhand.
 *
 * What the fourth rule cannot see:
 *   - A class bound in code (`[class]`, `[class.x]`, `[ngClass]`, an
 *     interpolation inside `class`). None reaches a card part today.
 *   - A class of the global sheet's own that Tailwind does not generate.
 *   - A utility that loses to the component's own sheet rather than to
 *     Material's; that one loses in both orders, so specs see it too.
 *
 * --self-test holds the evaluators case by case, and then runs the whole
 * check, run(), over a small tree handed in through its reader: one that
 * passes, and one for each list a finding can be filed in, each pinned to that
 * list, its sites, its paragraph and the exit code.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import postcss from 'postcss';

const require = createRequire(import.meta.url);
const SOURCE_DIR = 'src/app';
const MATERIAL_DIR = 'node_modules/@angular/material/fesm2022';

/**
 * Module -> the selectors it exports, transitively, as the installed package
 * spells them. Internal host components (`mat-tooltip-component`,
 * `mat-dialog-container`) are part of the export set and are kept: nobody
 * writes them in a template, so they cost nothing, and dropping entries by
 * judgement is how a table starts drifting from the package.
 */
const MODULE_SELECTORS = {
  MatBadgeModule: ['[matBadge]'],
  MatButtonModule: [
    'button[matButton]', 'a[matButton]', 'button[mat-button]', 'a[mat-button]',
    'button[mat-raised-button]', 'a[mat-raised-button]', 'button[mat-flat-button]',
    'a[mat-flat-button]', 'button[mat-stroked-button]', 'a[mat-stroked-button]',
    'button[mat-fab]', 'a[mat-fab]', 'button[matFab]', 'a[matFab]',
    'button[mat-mini-fab]', 'a[mat-mini-fab]', 'button[matMiniFab]', 'a[matMiniFab]',
    'button[mat-icon-button]', 'a[mat-icon-button]', 'button[matIconButton]', 'a[matIconButton]'
  ],
  MatButtonToggleModule: ['mat-button-toggle', 'mat-button-toggle-group'],
  MatCardModule: [
    'mat-card', 'mat-card-actions', 'mat-card-content', 'mat-card-footer', 'mat-card-header',
    'mat-card-title-group', 'mat-card-subtitle', '[mat-card-subtitle]', '[matCardSubtitle]',
    'mat-card-title', '[mat-card-title]', '[matCardTitle]', '[mat-card-avatar]', '[matCardAvatar]',
    '[mat-card-image]', '[matCardImage]', '[mat-card-sm-image]', '[matCardImageSmall]',
    '[mat-card-md-image]', '[matCardImageMedium]', '[mat-card-lg-image]', '[matCardImageLarge]',
    '[mat-card-xl-image]', '[matCardImageXLarge]'
  ],
  MatCheckboxModule: ['mat-checkbox'],
  MatChipsModule: [
    'mat-chip', '[mat-chip]', 'mat-basic-chip', '[mat-basic-chip]',
    'mat-chip-option', '[mat-chip-option]', 'mat-basic-chip-option', '[mat-basic-chip-option]',
    'mat-chip-row', '[mat-chip-row]', 'mat-basic-chip-row', '[mat-basic-chip-row]',
    'mat-chip-set', 'mat-chip-grid', 'mat-chip-listbox',
    'mat-chip-avatar', '[matChipAvatar]', 'mat-chip-trailing-icon', '[matChipTrailingIcon]',
    '[matChipRemove]', '[matChipEdit]', 'span[matChipEditInput]', 'input[matChipInputFor]'
  ],
  MatDialogModule: [
    'mat-dialog-container', 'mat-dialog-content', '[mat-dialog-content]', '[matDialogContent]',
    'mat-dialog-actions', '[mat-dialog-actions]', '[matDialogActions]',
    '[mat-dialog-title]', '[matDialogTitle]', '[mat-dialog-close]', '[matDialogClose]'
  ],
  MatDividerModule: ['mat-divider'],
  MatExpansionModule: [
    'mat-accordion', 'mat-expansion-panel', 'mat-expansion-panel-header', 'mat-action-row',
    'mat-panel-title', 'mat-panel-description', 'ng-template[matExpansionPanelContent]'
  ],
  MatFormFieldModule: [
    'mat-form-field', 'mat-label', 'mat-hint', 'mat-error', '[matError]',
    '[matPrefix]', '[matIconPrefix]', '[matTextPrefix]',
    '[matSuffix]', '[matIconSuffix]', '[matTextSuffix]'
  ],
  MatIconModule: ['mat-icon'],
  MatInputModule: [
    'input[matInput]', 'textarea[matInput]',
    'input[matNativeControl]', 'textarea[matNativeControl]', 'select[matNativeControl]',
    'mat-form-field', 'mat-label', 'mat-hint', 'mat-error', '[matError]',
    '[matPrefix]', '[matIconPrefix]', '[matTextPrefix]',
    '[matSuffix]', '[matIconSuffix]', '[matTextSuffix]'
  ],
  MatListModule: [
    'mat-list', 'mat-action-list', 'mat-nav-list', 'mat-selection-list', 'mat-list-option',
    'mat-list-item', 'a[mat-list-item]', 'button[mat-list-item]',
    '[mat-subheader]', '[matSubheader]', '[matListItemAvatar]', '[matListItemIcon]',
    '[matListItemLine]', '[matListItemTitle]', '[matListItemMeta]', 'mat-divider'
  ],
  MatMenuModule: [
    'mat-menu', '[mat-menu-item]', '[mat-menu-trigger-for]', '[matMenuTriggerFor]',
    '[matContextMenuTriggerFor]', 'ng-template[matMenuContent]'
  ],
  MatOptionModule: ['mat-option', 'mat-optgroup'],
  MatProgressBarModule: ['mat-progress-bar'],
  MatProgressSpinnerModule: ['mat-progress-spinner', 'mat-spinner'],
  MatRadioModule: ['mat-radio-group', 'mat-radio-button'],
  MatSelectModule: [
    'mat-select', 'mat-select-trigger', 'mat-option', 'mat-optgroup',
    'mat-form-field', 'mat-label', 'mat-hint', 'mat-error', '[matError]',
    '[matPrefix]', '[matIconPrefix]', '[matTextPrefix]',
    '[matSuffix]', '[matIconSuffix]', '[matTextSuffix]'
  ],
  MatSliderModule: [
    'mat-slider', 'input[matSliderThumb]', 'input[matSliderStartThumb]', 'input[matSliderEndThumb]'
  ],
  MatSlideToggleModule: ['mat-slide-toggle'],
  MatSnackBarModule: [
    'mat-snack-bar-container', '[matSnackBarLabel]', '[matSnackBarActions]', '[matSnackBarAction]'
  ],
  MatSortModule: ['[matSort]', '[mat-sort-header]'],
  MatStepperModule: [
    'mat-stepper', 'mat-vertical-stepper', 'mat-horizontal-stepper', '[matStepper]',
    'mat-step', 'mat-step-header', '[matStepLabel]',
    'button[matStepperNext]', 'button[matStepperPrevious]',
    'ng-template[matStepContent]', 'ng-template[matStepperIcon]'
  ],
  MatTableModule: [
    'mat-table', 'table[mat-table]', 'mat-table[recycleRows]', 'table[mat-table][recycleRows]',
    'mat-row', 'tr[mat-row]', 'mat-header-row', 'tr[mat-header-row]',
    'mat-footer-row', 'tr[mat-footer-row]', 'mat-cell', 'td[mat-cell]',
    'mat-header-cell', 'th[mat-header-cell]', 'mat-footer-cell', 'td[mat-footer-cell]',
    'mat-text-column', '[matColumnDef]', '[matCellDef]', '[matHeaderCellDef]',
    '[matFooterCellDef]', '[matRowDef]', '[matHeaderRowDef]', '[matFooterRowDef]',
    'ng-template[matNoDataRow]'
  ],
  MatTabsModule: [
    'mat-tab-group', 'mat-tab', 'mat-tab-nav-panel', '[mat-tab-nav-bar]',
    '[mat-tab-label]', '[matTabLabel]', '[mat-tab-link]', '[matTabLink]', '[matTabContent]'
  ],
  MatToolbarModule: ['mat-toolbar', 'mat-toolbar-row'],
  MatTooltipModule: ['[matTooltip]', 'mat-tooltip-component']
};

/**
 * `text` with every `//` and `/* *\/` comment blanked to spaces, newlines
 * kept, so an offset into the result still lands on the same line of `text`.
 * Quotes are tracked the same way `balanced` and `topLevelKey` track them, so
 * a `//` or `/*` inside a string or template literal — `'<a href="http://x">'`,
 * say — is copied through untouched rather than mistaken for a comment start.
 * Without this pass, an apostrophe inside a `//` comment reads as a quote
 * opener, `balanced` never finds its close, and the component it belongs to
 * silently drops out of the gate with no finding and no count; a module named
 * only inside a comment would likewise be read as a real `imports` entry.
 * With `strings`, the text inside each string or template literal is blanked
 * as well, its quotes and newlines kept, for a scan that reads code alone.
 */
function maskComments(text, { strings = false } = {}) {
  const out = [];
  let quote = null;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === '\\' && i + 1 < text.length) {
        out.push(strings ? ' ' : ch, strings && text[i + 1] !== '\n' ? ' ' : text[i + 1]);
        i += 2;
        continue;
      }
      out.push(strings && ch !== quote && ch !== '\n' ? ' ' : ch);
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out.push(ch);
      i++;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') { out.push(' '); i++; }
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      out.push(' ', ' ');
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out.push(text[i] === '\n' ? '\n' : ' ');
        i++;
      }
      if (i < text.length) { out.push(' ', ' '); i += 2; }
      continue;
    }
    out.push(ch);
    i++;
  }
  return out.join('');
}

/** The balanced `{...}` or `[...]` starting at `open`, quotes respected, or null. */
function balanced(source, open) {
  const OPENERS = '{[(';
  const CLOSERS = '}])';
  if (!OPENERS.includes(source[open])) return null;
  let depth = 0;
  let quote = null;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (quote !== null) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (OPENERS.includes(ch)) depth++;
    else if (CLOSERS.includes(ch)) {
      depth--;
      if (depth === 0) return source.slice(open, i + 1);
    }
  }
  return null;
}

/** Offset of `name:` written at the top level of an object literal, or -1. */
function topLevelKey(object, name) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < object.length; i++) {
    const ch = object[i];
    if (quote !== null) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') { depth++; continue; }
    if (ch === '}' || ch === ']' || ch === ')') { depth--; continue; }
    if (depth === 1 && object.startsWith(`${name}:`, i) && !/[\w$.]/.test(object[i - 1] ?? ' ')) {
      let j = i + name.length + 1;
      while (/\s/.test(object[j])) j++;
      return j;
    }
  }
  return -1;
}

/** The contents of the string literal starting at `at`, or null. */
function stringAt(object, at) {
  const quote = object[at];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;
  for (let i = at + 1; i < object.length; i++) {
    if (object[i] === '\\') { i++; continue; }
    if (object[i] === quote) return object.slice(at + 1, i);
  }
  return null;
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

/**
 * Every `@Component({...})` in a source file, with the Mat*Module entries of
 * its `imports` array (absolute offsets into `source`) and whichever of
 * `templateUrl` / `template` it declares.
 */
function readComponents(source) {
  const masked = maskComments(source);
  const blocks = [];
  const decorator = /@Component\s*\(\s*\{/g;
  let match;
  while ((match = decorator.exec(masked)) !== null) {
    const open = masked.indexOf('{', match.index);
    const object = balanced(masked, open);
    if (object === null) continue;
    decorator.lastIndex = open + 1;

    const modules = [];
    let relabelsCalendar = false;
    const importsAt = topLevelKey(object, 'imports');
    if (importsAt !== -1) {
      const array = balanced(object, importsAt);
      if (array !== null) {
        relabelsCalendar = /\bRelabelOpenCalendarDirective\b/.test(array);
        const name = /\bMat[A-Za-z0-9]*Module\b/g;
        let entry;
        while ((entry = name.exec(array)) !== null) {
          modules.push({ name: entry[0], index: open + importsAt + entry.index });
        }
      }
    }

    const urlAt = topLevelKey(object, 'templateUrl');
    const inlineAt = topLevelKey(object, 'template');
    blocks.push({
      modules,
      relabelsCalendar,
      templateUrl: urlAt === -1 ? null : stringAt(object, urlAt),
      template: inlineAt === -1 ? null : stringAt(object, inlineAt)
    });
  }
  return blocks;
}

/**
 * `@Component(` occurrences in `source`, comments masked out first so a
 * decorator named only inside a comment does not count. `run()` compares
 * this against the blocks `readComponents` actually returns for the same
 * file: a higher count means some component's object literal desynced
 * `balanced`'s or `topLevelKey`'s quote tracker — an unescaped quote outside
 * a real string, a regex literal such as `/'/` being the usual source — and
 * the component dropped out of `readComponents` with nothing said about it.
 */
function componentDecoratorCount(source) {
  return [...maskComments(source).matchAll(/@Component\s*\(/g)].length;
}

/**
 * Whether a template uses a selector. A selector carrying attributes matches
 * on any one of them, ignoring the element part; an element selector matches
 * its opening tag.
 */
function selectorUsed(selector, template) {
  const attributes = [...selector.matchAll(/\[([^\]]+)\]/g)].map(m => m[1]);
  if (attributes.length > 0) {
    return attributes.some(attribute => {
      const name = attribute.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![\\w.$-])\\[?${name}\\]?(?![\\w-])`).test(template);
    });
  }
  const tag = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`<\\s*${tag}(?![\\w-])`).test(template);
}

/**
 * The calendars a component declares that its imports do not relabel, by
 * element: `mat-datepicker` when its template holds a `<mat-datepicker`
 * element (the toggle and the input's attribute are other selectors) and
 * `RelabelOpenCalendarDirective` is not in its `imports`, and
 * `mat-date-range-picker` when it holds a `<mat-date-range-picker` element,
 * which the directive does not relabel whatever the imports say. `run()`
 * names the component under each, so a range picker does not hide the
 * missing import of a calendar beside it.
 */
function unrelabelledCalendars(block, template) {
  const found = [];
  if (selectorUsed('mat-datepicker', maskHtmlComments(template)) && !block.relabelsCalendar) found.push('mat-datepicker');
  if (declaresRangePicker(template)) found.push('mat-date-range-picker');
  return found;
}

/**
 * Whether a template holds a `<mat-date-range-picker` element, template
 * comments masked. The directive's selector is `mat-datepicker`, and it
 * writes the close label only, so a range picker's calendar would keep its
 * close label, `MatCalendarBody.comparisonDateAccessibleName` and the start
 * and end dates' descriptions (`MatDatepickerContent.startDateAccessibleName`
 * / `endDateAccessibleName`, which `MatDateRangePicker` forwards once from its
 * inputs when it opens) in the language it opened in.
 */
function declaresRangePicker(template) {
  return selectorUsed('mat-date-range-picker', maskHtmlComments(template));
}

/**
 * A call that creates a component in code: `createComponent(`, the
 * ViewContainerRef method or the standalone function, or
 * `new ComponentPortal(`, each up to its `(`, with no type argument or one
 * nested to any depth, `<MatDatepicker<DateTime<true>>>` say, that holds no
 * parenthesis.
 */
const CREATED_IN_CODE = /(?<![\w$])(?:createComponent|new\s+ComponentPortal)\s*(?:<[^();]*?>)?\s*\(/g;

/**
 * Every calendar `source` creates in code: a call `CREATED_IN_CODE` matches
 * whose first argument is `MatDatepicker` or `MatDateRangePicker`, with the
 * call's offset, the class, and whether the directive relabels it. A
 * `MatDatepicker` is relabelled when the balanced call names
 * `RelabelOpenCalendarDirective`, which all three calls take in their
 * `directives`; a `MatDateRangePicker` never is, for the reason
 * `declaresRangePicker` gives. Comments and the text inside strings are
 * masked first, so neither a call nor the directive written only in one
 * counts. A call the scan finds and cannot close is returned as `unread`,
 * whatever its first argument: the unescaped quote or bracket that keeps it
 * open, a regex literal such as `/'/` say, hides whether it names the
 * directive, and can hide a calendar created after it in the same file.
 */
function calendarsCreatedInCode(source) {
  if (!source.includes('createComponent') && !source.includes('ComponentPortal')) return [];
  const masked = maskComments(source, { strings: true });
  const found = [];
  CREATED_IN_CODE.lastIndex = 0;
  let match;
  while ((match = CREATED_IN_CODE.exec(masked)) !== null) {
    const call = balanced(masked, match.index + match[0].length - 1);
    if (call === null) {
      found.push({ index: match.index, picker: null, relabelled: false, unread: true });
      continue;
    }
    const first = /^\(\s*(MatDatepicker|MatDateRangePicker)(?![\w$])/.exec(call);
    if (first === null) continue;
    found.push({
      index: match.index,
      picker: first[1],
      relabelled: first[1] === 'MatDatepicker' && /\bRelabelOpenCalendarDirective\b/.test(call),
      unread: false
    });
  }
  return found;
}

function moduleUsed(module, template) {
  return (MODULE_SELECTORS[module] ?? []).some(selector => selectorUsed(selector, template));
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (entry.endsWith('.ts') && !entry.endsWith('.spec.ts')) found.push(path);
  }
  return found;
}

function walkTemplates(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walkTemplates(path, found);
    else if (entry.endsWith('.html')) found.push(path);
  }
  return found;
}

/** An option bound to null or undefined. */
const NULLABLE_VALUE = /\[value\]\s*=\s*(?:"\s*(?:null|undefined)\s*"|'\s*(?:null|undefined)\s*')/;

/** `canSelectNullableOptions`, bare or bound, with its literal value captured when it has one. */
const CAN_SELECT_NULLABLE =
  /(?<![\w.$-])\[?canSelectNullableOptions\]?(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?(?![\w-])/;

/** `template` with every `<!-- -->` comment blanked to spaces, newlines kept. */
function maskHtmlComments(template) {
  return template.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
}

/**
 * The offset just past the `>` that closes the tag opened at `at`, with
 * quoted attribute values respected so a `>` inside one (`[disabled]="a > b"`)
 * does not end the tag early, or -1.
 */
function tagEnd(template, at) {
  let quote = null;
  for (let i = at; i < template.length; i++) {
    const ch = template[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '>') return i + 1;
  }
  return -1;
}

/**
 * Every `<mat-select>` in a template, with whether its body offers a null or
 * undefined option and whether its opening tag carries
 * `canSelectNullableOptions`. A literal `false` on the attribute does not
 * count as carrying it. Comments are masked first, so a commented-out option
 * or attribute is neither a nullable option nor a fix.
 */
function readSelects(template) {
  const masked = maskHtmlComments(template);
  const selects = [];
  const open = /<\s*mat-select(?![\w-])/g;
  let match;
  while ((match = open.exec(masked)) !== null) {
    const openEnd = tagEnd(masked, match.index);
    if (openEnd === -1) continue;
    const openingTag = masked.slice(match.index, openEnd);
    const close = /<\/\s*mat-select\s*>/g;
    close.lastIndex = openEnd;
    const closing = close.exec(masked);
    const closeAt = closing === null ? -1 : closing.index;
    const body = openingTag.endsWith('/>') || closeAt === -1 ? '' : masked.slice(openEnd, closeAt);

    let offersNull = false;
    const option = /<\s*mat-option(?![\w-])/g;
    let each;
    while (!offersNull && (each = option.exec(body)) !== null) {
      const end = tagEnd(body, each.index);
      if (end !== -1 && NULLABLE_VALUE.test(body.slice(each.index, end))) offersNull = true;
    }

    const attribute = CAN_SELECT_NULLABLE.exec(openingTag);
    const literal = attribute === null ? null : (attribute[1] ?? attribute[2] ?? '').trim();
    selects.push({
      index: match.index,
      offersNull,
      carriesAttribute: attribute !== null && literal !== 'false'
    });
  }
  return selects;
}

/** The four card parts the fourth rule reads, by the class Material sets on each one's host. */
const CARD_PART_CLASSES = ['mat-mdc-card-title', 'mat-mdc-card-subtitle', 'mat-mdc-card-header', 'mat-mdc-card-content'];

/** The offset just past the escape that starts at `at`: up to six hex digits and one blank, or one character. */
function escapeEnd(text, at) {
  const hex = /^[0-9a-fA-F]{1,6}\s?/.exec(text.slice(at + 1, at + 8));
  return at + 1 + (hex === null ? 1 : hex[0].length);
}

/** The offset just past the identifier that starts at `at`, escapes included. */
function identEnd(text, at) {
  let i = at;
  while (i < text.length) {
    if (text[i] === '\\') i = escapeEnd(text, i);
    else if (/[\w-]/.test(text[i]) || text.charCodeAt(i) > 127) i++;
    else break;
  }
  return i;
}

/** The offset of the `]` or `)` that closes the bracket or parenthesis opened at `at`, escapes and quotes respected. */
function closingOf(text, at) {
  let depth = 0;
  let quote = null;
  for (let i = at; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') { i = escapeEnd(text, i) - 1; continue; }
    if (quote !== null) { if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

/** A CSS identifier as written, escapes resolved: `hover\:p-4` reads `hover:p-4`. */
function unescapeIdent(ident) {
  return ident.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (_, hex, ch) =>
    hex === undefined ? ch : String.fromCodePoint(parseInt(hex, 16))
  );
}

/**
 * The selectors of a selector list, split at the commas that stand outside
 * brackets, parentheses and escapes.
 */
function selectorList(text) {
  const out = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') { i = escapeEnd(text, i) - 1; continue; }
    if (ch === '(' || ch === '[') { i = closingOf(text, i); continue; }
    if (ch === ',') { out.push(text.slice(start, i).trim()); start = i + 1; }
  }
  out.push(text.slice(start).trim());
  return out.filter(selector => selector !== '');
}

/**
 * The last compound of a selector, the element its declarations land on:
 * `.a > :last-child` lands on a child of `.a`, `.group:hover .b` on `.b`.
 */
function subjectOf(selector) {
  const text = selector.trim();
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') { i = escapeEnd(text, i) - 1; continue; }
    if (ch === '(' || ch === '[') { i = closingOf(text, i); continue; }
    if (/[\s>+~]/.test(ch)) start = i + 1;
  }
  return text.slice(start).trim();
}

/** The classes a compound names on its own element, not inside `:where()`, `:not()` or another argument. */
function classesOf(compound) {
  const found = [];
  for (let i = 0; i < compound.length; i++) {
    const ch = compound[i];
    if (ch === '\\') { i = escapeEnd(compound, i) - 1; continue; }
    if (ch === '(' || ch === '[') { i = closingOf(compound, i); continue; }
    if (ch === '.') {
      const end = identEnd(compound, i + 1);
      found.push(unescapeIdent(compound.slice(i + 1, end)));
      i = end - 1;
    }
  }
  return found;
}

/**
 * A selector's specificity as [ids, classes, types]. `:where()` weighs
 * nothing; `:is()`, `:not()` and `:has()` weigh their heaviest argument; any
 * other pseudo-class weighs a class and a pseudo-element a type.
 */
function specificity(selector) {
  const weight = [0, 0, 0];
  const text = selector.trim();
  for (let i = 0; i < text.length;) {
    const ch = text[i];
    if (ch === '\\') { i = escapeEnd(text, i); continue; }
    if (ch === '#') { weight[0]++; i = identEnd(text, i + 1); continue; }
    if (ch === '.') { weight[1]++; i = identEnd(text, i + 1); continue; }
    if (ch === '[') { weight[1]++; i = closingOf(text, i) + 1; continue; }
    if (ch === ':') {
      const element = text[i + 1] === ':';
      const nameAt = i + (element ? 2 : 1);
      const nameEnd = identEnd(text, nameAt);
      const name = text.slice(nameAt, nameEnd).toLowerCase();
      let next = nameEnd;
      let args = null;
      if (text[nameEnd] === '(') {
        const close = closingOf(text, nameEnd);
        args = text.slice(nameEnd + 1, close);
        next = close + 1;
      }
      if (element || ['before', 'after', 'first-line', 'first-letter'].includes(name)) weight[2]++;
      else if (['is', 'not', 'has'].includes(name) && args !== null) {
        const heaviest = selectorList(args).map(specificity).reduce((a, b) => (compareWeights(a, b) >= 0 ? a : b), [0, 0, 0]);
        heaviest.forEach((n, k) => { weight[k] += n; });
      } else if (name !== 'where') weight[1]++;
      i = next;
      continue;
    }
    if (/[a-zA-Z]/.test(ch) && (i === 0 || /[\s>+~]/.test(text[i - 1]))) {
      weight[2]++;
      i = identEnd(text, i);
      continue;
    }
    i++;
  }
  return weight;
}

/** Above zero when weight `a` outranks `b`, zero on a tie. */
function compareWeights(a, b) {
  for (let k = 0; k < 3; k++) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}

/**
 * The longhands a property sets, for the two shorthands the comparison
 * meets: margin and padding, physical or logical, are read side by side,
 * and an inline side stands for both left and right since the reading
 * direction decides which.
 */
function longhands(property) {
  const box = /^(margin|padding)(?:-(inline|block))?(?:-(?:start|end))?$/.exec(property);
  if (box === null) return [property];
  const [, kind, axis] = box;
  const sides = axis === 'inline' ? ['left', 'right'] : axis === 'block' ? ['top', 'bottom'] : ['top', 'right', 'bottom', 'left'];
  return sides.map(side => `${kind}-${side}`);
}

/** The longhands a rule sets without `!important`, custom properties left out. */
function plainLonghands(rule) {
  const properties = new Set();
  rule.walkDecls(declaration => {
    if (declaration.important || declaration.prop.startsWith('--')) return;
    for (const property of longhands(declaration.prop.toLowerCase())) properties.add(property);
  });
  return properties;
}

/** Whether a rule sits inside `@keyframes`, where its selector is a step, not an element. */
function insideKeyframes(rule) {
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return true;
  }
  return false;
}

let cardPartsRead = null;

/** The stylesheets a compiled module's components declare: each string of each `styles: [...]`, once. */
function cardSheets(source) {
  const sheets = new Set();
  for (const [, body] of source.matchAll(/styles:\s*\[((?:\s*"(?:[^"\\]|\\.)*"\s*,?)+)\s*\]/g)) {
    for (const [literal] of body.matchAll(/"(?:[^"\\]|\\.)*"/g)) sheets.add(JSON.parse(literal));
  }
  return [...sheets];
}

/**
 * Each card part, keyed by its host class, with the selectors that make it
 * and every rule of Material's card sheet whose last compound names that
 * class: the properties it sets and its weight. All of it read from the
 * installed card.mjs, the directives' `selector` and `classAttribute` and
 * the card's `styles`, so an upgrade that moves a property moves the rule.
 */
function cardParts() {
  if (cardPartsRead !== null) return cardPartsRead;
  const source = readFileSync(join(MATERIAL_DIR, 'card.mjs'), 'utf8');
  const parts = new Map();
  for (const [, selectors, classes] of source.matchAll(/selector:\s*"([^"]*)",\s*host:\s*\{\s*classAttribute:\s*"([^"]*)"/g)) {
    const hostClass = classes.split(/\s+/).find(name => CARD_PART_CLASSES.includes(name));
    if (hostClass !== undefined) parts.set(hostClass, { selectors: selectors.split(',').map(s => s.trim()), rules: [] });
  }
  for (const sheet of cardSheets(source)) {
    postcss.parse(sheet).walkRules(rule => {
      if (insideKeyframes(rule)) return;
      for (const selector of selectorList(rule.selector)) {
        const subject = subjectOf(selector);
        if (subject.includes('::')) continue;
        const named = classesOf(subject);
        for (const [hostClass, part] of parts) {
          if (named.includes(hostClass)) {
            part.rules.push({ selector, weight: specificity(selector), properties: plainLonghands(rule) });
          }
        }
      }
    });
  }
  const unread = CARD_PART_CLASSES.filter(name => !parts.has(name) || parts.get(name).rules.length === 0);
  if (unread.length > 0) {
    throw new Error(`card.mjs no longer reads as this script expects: no selector or no rule for ${unread.join(', ')}`);
  }
  cardPartsRead = parts;
  return parts;
}

const tailwindRules = new Map();

/**
 * Each class's Tailwind rules that land on the element wearing it: the
 * properties each sets without `!important` and its selector's weight. The
 * installed tailwindcss generates them over tailwind.config.js, the build's
 * own generator and theme, with only these classes as its content; a class
 * Tailwind does not know gets no rule.
 */
async function utilityRules(classes) {
  const missing = classes.filter(name => !tailwindRules.has(name));
  if (missing.length > 0) {
    for (const name of missing) tailwindRules.set(name, []);
    const config = require('../tailwind.config.js');
    const raw = `<div class="${missing.join(' ')}"></div>`;
    const result = await postcss([
      require('tailwindcss')({ ...config, content: [{ raw, extension: 'html' }], safelist: [] })
    ]).process('@tailwind utilities;', { from: undefined });
    result.root.walkRules(rule => {
      if (insideKeyframes(rule)) return;
      for (const selector of selectorList(rule.selector)) {
        const subject = subjectOf(selector);
        if (subject.includes('::')) continue;
        for (const name of classesOf(subject)) {
          if (missing.includes(name)) {
            tailwindRules.get(name).push({ weight: specificity(selector), properties: plainLonghands(rule) });
          }
        }
      }
    });
  }
  return new Map(classes.map(name => [name, tailwindRules.get(name)]));
}

/**
 * Every card part a template opens, as an element or an attribute, with
 * the classes of its static `class` attribute, interpolations left out.
 */
function readCardParts(template) {
  const masked = maskHtmlComments(template);
  const parts = [...cardParts()].map(([hostClass, { selectors }]) => ({
    hostClass,
    label: selectors[0],
    tags: selectors.filter(s => !s.startsWith('[')),
    attributes: selectors.filter(s => s.startsWith('[')).map(s => s.slice(1, -1))
  }));
  const found = [];
  const open = /<\s*([a-zA-Z][\w-]*)/g;
  let match;
  while ((match = open.exec(masked)) !== null) {
    const end = tagEnd(masked, match.index);
    if (end === -1) continue;
    const tag = masked.slice(match.index, end);
    const names = tag.replace(/"[^"]*"|'[^']*'/g, '""');
    const part = parts.find(p =>
      p.tags.includes(match[1]) ||
      p.attributes.some(name => new RegExp(`\\s${name}(?=[\\s=/>])`).test(names))
    );
    if (part === undefined) continue;
    const attribute = /\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(tag);
    const value = attribute === null ? '' : (attribute[1] ?? attribute[2]);
    const classes = value.replace(/\{\{[\s\S]*?\}\}/g, ' ').split(/\s+/).filter(name => name !== '');
    found.push({ index: match.index, hostClass: part.hostClass, part: part.label, classes });
  }
  return found;
}

/**
 * The card parts in a template whose classes hold a utility Material's card
 * sheet overrides in the built app: one that sets, without `!important`, a
 * property a Material rule on that part sets at the same weight or more.
 * Each with the properties it loses.
 */
async function cardUtilityHits(template) {
  const parts = readCardParts(template).filter(part => part.classes.length > 0);
  if (parts.length === 0) return [];
  const rules = await utilityRules([...new Set(parts.flatMap(part => part.classes))]);
  const hits = [];
  for (const part of parts) {
    const material = cardParts().get(part.hostClass).rules;
    const utilities = [];
    for (const name of part.classes) {
      const lost = new Set();
      for (const utility of rules.get(name)) {
        for (const rule of material) {
          if (compareWeights(rule.weight, utility.weight) < 0) continue;
          for (const property of utility.properties) if (rule.properties.has(property)) lost.add(property);
        }
      }
      if (lost.size > 0) utilities.push({ name, properties: [...lost] });
    }
    if (utilities.length > 0) hits.push({ index: part.index, part: part.part, utilities });
  }
  return hits;
}

/** The repository as run() reads it from the working directory. */
const DISK = {
  read: path => readFileSync(path, 'utf8'),
  sources: dir => walk(dir),
  templates: dir => walkTemplates(dir)
};

/**
 * The whole check, over `io`: `read(path)` a file's text, `sources(dir)` and
 * `templates(dir)` the paths of the `.ts` and the `.html` files under a
 * directory. Hands back the exit code, the lines for standard output (`out`)
 * and standard error (`err`), and `lists`, each finding under the name of the
 * rule it breaks, and prints nothing itself. A finding in any list is a
 * failure, so a list added to `lists` cannot be left out of the exit code.
 */
async function run(io = DISK) {
  const out = [];
  const err = [];
  const findings = [];
  const untabled = new Map();
  const unparsed = [];
  const nullSelects = [];
  const unrelabelled = [];
  const rangePickers = [];
  const createdBare = [];
  const unreadCalls = [];
  const overridden = [];
  let cardPartCount = 0;
  let classedParts = 0;
  let calendarHosts = 0;
  let createdCalendars = 0;
  let components = 0;
  let entries = 0;
  let templateless = 0;
  let templates = 0;
  let selects = 0;
  let nullOffering = 0;

  for (const file of io.sources(SOURCE_DIR)) {
    const source = io.read(file);
    for (const created of calendarsCreatedInCode(source)) {
      const site = `${relative('.', file)}:${lineOf(source, created.index)}`;
      if (created.unread) {
        unreadCalls.push(site);
        continue;
      }
      createdCalendars++;
      if (created.relabelled) continue;
      (created.picker === 'MatDateRangePicker' ? rangePickers : createdBare).push(site);
    }
    if (!source.includes('@Component')) continue;
    const blocks = readComponents(source);
    if (componentDecoratorCount(source) > blocks.length) unparsed.push(relative('.', file));
    for (const block of blocks) {
      components++;
      let template = block.template;
      if (template === null && block.templateUrl !== null) {
        const path = resolve(dirname(file), block.templateUrl);
        template = io.read(path);
      }
      if (template === null) {
        templateless++;
        continue;
      }
      if (selectorUsed('mat-datepicker', maskHtmlComments(template)) || declaresRangePicker(template)) calendarHosts++;
      const calendars = unrelabelledCalendars(block, template);
      if (calendars.includes('mat-datepicker')) unrelabelled.push(relative('.', file));
      if (calendars.includes('mat-date-range-picker')) rangePickers.push(relative('.', file));
      const parts = readCardParts(template);
      cardPartCount += parts.length;
      classedParts += parts.filter(part => part.classes.length > 0).length;
      const templateSite = block.template === null
        ? relative('.', resolve(dirname(file), block.templateUrl))
        : `${relative('.', file)} (inline template)`;
      for (const hit of await cardUtilityHits(template)) {
        overridden.push({ site: `${templateSite}:${lineOf(template, hit.index)}`, part: hit.part, utilities: hit.utilities });
      }
      for (const { name, index } of block.modules) {
        entries++;
        if (!(name in MODULE_SELECTORS)) {
          untabled.set(name, (untabled.get(name) ?? 0) + 1);
          continue;
        }
        if (!moduleUsed(name, template)) {
          findings.push({
            site: `${relative('.', file)}:${lineOf(source, index)}`,
            module: name,
            selectors: MODULE_SELECTORS[name]
          });
        }
      }
    }
  }

  for (const file of io.templates(SOURCE_DIR)) {
    templates++;
    const template = io.read(file);
    for (const select of readSelects(template)) {
      selects++;
      if (!select.offersNull) continue;
      nullOffering++;
      if (!select.carriesAttribute) {
        nullSelects.push(`${relative('.', file)}:${lineOf(template, select.index)}`);
      }
    }
  }

  const named = counts =>
    [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => `${name} (${n})`).join(', ');
  const total = counts => [...counts.values()].reduce((sum, n) => sum + n, 0);

  out.push(
    `Checked ${entries} Mat*Module entries across ${components} components ` +
      `(${templateless} with no template).`
  );
  out.push(
    untabled.size === 0
      ? 'Skipped 0 entries outside the table.'
      : `Skipped ${total(untabled)} entries outside the table: ${named(untabled)}`
  );
  out.push(
    unparsed.length === 0
      ? 'No unparsed files.'
      : `${unparsed.length} file(s) unparsed: ${unparsed.join(', ')}`
  );

  out.push(
    `Checked ${selects} mat-select elements across ${templates} templates ` +
      `(${nullOffering} offer a null or undefined option).`
  );

  if (unparsed.length > 0) {
    err.push(`\n${unparsed.length} file(s) have more @Component( decorators than readComponents resolved into blocks:\n`);
    for (const file of unparsed) err.push(`  ${file}`);
    err.push(
      '\nA component silently dropped out of every count above. The usual cause is an unescaped\n' +
        "quote outside a real string (a regex literal such as /'/) desyncing maskComments' or\n" +
        "balanced's quote tracker so the decorator's object never resolves. Fix the file so it\n" +
        'round-trips; a gate that skips a component without saying so is worse than no gate.\n'
    );
  }

  if (findings.length > 0) {
    err.push(`\n${findings.length} module(s) imported by a component whose template does not use them:\n`);
    for (const { site, module, selectors } of findings.sort((a, b) => a.site.localeCompare(b.site))) {
      const shown = selectors.slice(0, 8).join(', ');
      const rest = selectors.length > 8 ? `, +${selectors.length - 8} more` : '';
      err.push(`  ${site}  ${module}`);
      err.push(`      no ${shown}${rest}`);
    }
    err.push(
      '\nDelete the entry and its ES import. A module is declared because the template uses\n' +
        'one of its selectors; a service it also ships (MatDialog, MatSnackBar) is providedIn\n' +
        "'root' and needs no declaration.\n"
    );
  }

  if (nullSelects.length > 0) {
    err.push(`\n${nullSelects.length} mat-select(s) offer a null or undefined option but cannot select it:\n`);
    for (const site of nullSelects.sort()) err.push(`  ${site}`);
    err.push(
      '\nMaterial reads an option whose value is null or undefined as a reset option, so a model\n' +
        'holding either shows an empty trigger with its label unfloated, whatever the option says.\n' +
        'Add `canSelectNullableOptions` to the <mat-select>. Set it on the element, not through\n' +
        'MAT_SELECT_CONFIG: the config would change every select in the app.\n'
    );
  }

  out.push(`Checked ${calendarHosts} components that declare a calendar.`);

  if (unrelabelled.length > 0) {
    err.push(`\n${unrelabelled.length} component(s) declare a <mat-datepicker> without relabelling it:\n`);
    for (const site of unrelabelled.sort()) err.push(`  ${site}`);
    err.push(
      '\nAdd RelabelOpenCalendarDirective (shared/directives/relabel-open-calendar.directive.ts) to the\n' +
        "component's imports. Without it a calendar left open across a change of language keeps its\n" +
        'close button in the old one, and nothing else says so.\n'
    );
  }

  out.push(`Checked ${createdCalendars} calendars created in code.`);

  if (unreadCalls.length > 0) {
    err.push(`\n${unreadCalls.length} call(s) creating a component in code that the scan cannot close:\n`);
    for (const site of unreadCalls.sort()) err.push(`  ${site}`);
    err.push(
      "\nAn unescaped quote or bracket outside a real string (a regex literal such as /'/) keeps the call\n" +
        'open to the scan, so it cannot tell whether the call names RelabelOpenCalendarDirective, and a\n' +
        'calendar created after it in the same file can be hidden as well. Fix the file so the call\n' +
        'closes (a quote in a regex literal spelled \\x27, say); a gate that skips a call without saying\n' +
        'so is worse than no gate.\n'
    );
  }

  if (createdBare.length > 0) {
    err.push(`\n${createdBare.length} calendar(s) created in code without RelabelOpenCalendarDirective:\n`);
    for (const site of createdBare.sort()) err.push(`  ${site}`);
    err.push(
      '\nName the directive in the call: createComponent(MatDatepicker, { directives:\n' +
        "[RelabelOpenCalendarDirective] }), or new ComponentPortal's sixth argument. A calendar created in\n" +
        'code matches no template selector, so only the call can give it the directive, and without it the\n' +
        'calendar keeps its close button in the language it opened in.\n'
    );
  }

  if (rangePickers.length > 0) {
    err.push(`\n${rangePickers.length} range picker(s) the relabelling does not reach:\n`);
    for (const site of rangePickers.sort()) err.push(`  ${site}`);
    err.push(
      "\nRelabelOpenCalendarDirective matches <mat-datepicker> only and writes the close label only. A range\n" +
        "picker's calendar copies its close label, and MatCalendarBody.comparisonDateAccessibleName, when\n" +
        "it is built, and MatDateRangePicker forwards the start and end dates' descriptions\n" +
        '(MatDatepickerContent.startDateAccessibleName / endDateAccessibleName) once from its inputs when\n' +
        'it opens. None listens afterwards, so one open across a change of language keeps all three in the\n' +
        "old one. First widen the directive to the range picker's close label, to\n" +
        "MatCalendarBody.comparisonDateAccessibleName and to the start and end dates' descriptions, and this\n" +
        'rule of scripts/check-material-imports.mjs with it. Importing the directive as it stands changes\n' +
        "nothing, and naming it in a call's directives throws: its inject(MatDatepicker, { self: true })\n" +
        'finds no MatDatepicker on a range picker.\n'
    );
  }

  out.push(`Checked ${cardPartCount} card parts (${classedParts} with a class) against Material's card sheet.`);

  if (overridden.length > 0) {
    err.push(`\n${overridden.length} card part(s) carry a utility Material's card sheet overrides in the built app:\n`);
    for (const { site, part, utilities } of overridden.sort((a, b) => a.site.localeCompare(b.site, 'en', { numeric: true }))) {
      const lost = utilities.map(({ name, properties }) => `${name} (${properties.join(', ')})`).join(', ');
      err.push(`  ${site}  ${part}  ${lost}`);
    }
    err.push(
      '\nThe built app links the global sheet before the sheets components add, so a utility no heavier\n' +
        "than Material's rule for the same property loses there and wins only under Karma, which links\n" +
        "the global sheet last. Set the look in the component's own sheet, where the component's\n" +
        "attribute adds weight to the selector, or mark the utility ! if it has to win; one that only\n" +
        "repeats Material's value goes.\n"
    );
  }

  const lists = { findings, unparsed, nullSelects, unrelabelled, unreadCalls, createdBare, rangePickers, overridden };
  if (Object.values(lists).some(list => list.length > 0)) return { code: 1, out, err, lists };

  out.push('Every Material module a component declares is used by its template.');
  out.push('Every mat-select that offers a null or undefined option can select it.');
  out.push('Every component that declares a calendar relabels it.');
  out.push('Every calendar created in code is given the directive, and no range picker is declared.');
  out.push("No card part carries a utility Material's card sheet overrides.");
  return { code: 0, out, err, lists };
}

/** Every selector string the installed package declares, commas split out. */
function packageSelectors() {
  const found = new Set();
  const literal = /selector:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)/g;
  for (const entry of readdirSync(MATERIAL_DIR)) {
    if (!entry.endsWith('.mjs')) continue;
    const source = readFileSync(join(MATERIAL_DIR, entry), 'utf8');
    let match;
    while ((match = literal.exec(source)) !== null) {
      for (const part of match[1].slice(1, -1).replace(/\\n/g, '\n').split(',')) {
        const selector = part.trim();
        if (selector !== '') found.add(selector);
      }
    }
  }
  return found;
}

/** Whether `entry.mjs` names `module` inside an `exports: [...]` of its own. */
function reExports(entry, module) {
  const source = readFileSync(join(MATERIAL_DIR, entry), 'utf8');
  return [...source.matchAll(/exports:\s*\[([^\]]*)\]/g)].some(match =>
    match[1].split(',').map(name => name.trim()).includes(module)
  );
}

async function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }

  const declared = packageSelectors();
  const unknown = [];
  for (const [module, selectors] of Object.entries(MODULE_SELECTORS)) {
    for (const selector of selectors) {
      if (!declared.has(selector)) unknown.push(`${module}: ${selector}`);
    }
  }
  check('every table selector is declared by the installed @angular/material', unknown, []);
  check('the package was read at all', declared.size > 100, true);

  check('MatListModule exports MatDividerModule', reExports('list.mjs', 'MatDividerModule'), true);
  check('MatInputModule exports MatFormFieldModule', reExports('input.mjs', 'MatFormFieldModule'), true);
  check('MatSelectModule exports MatOptionModule', reExports('select.mjs', 'MatOptionModule'), true);
  check('mat-divider counts for MatListModule', moduleUsed('MatListModule', '<mat-divider></mat-divider>'), true);
  check('mat-form-field counts for MatInputModule', moduleUsed('MatInputModule', '<mat-form-field><mat-label>x</mat-label></mat-form-field>'), true);
  check('mat-option counts for MatSelectModule', moduleUsed('MatSelectModule', '<mat-option [value]="x">y</mat-option>'), true);

  check('mat-stroked-button counts for MatButtonModule', moduleUsed('MatButtonModule', '<button mat-stroked-button>Go</button>'), true);
  check('mat-icon-button counts for MatButtonModule', moduleUsed('MatButtonModule', '<button mat-icon-button><mat-icon>x</mat-icon></button>'), true);
  check('matIconButton counts for MatButtonModule', moduleUsed('MatButtonModule', '<a matIconButton href="#">x</a>'), true);
  check('mat-fab counts for MatButtonModule', moduleUsed('MatButtonModule', '<button mat-fab>+</button>'), true);
  check('a template with no button does not count for MatButtonModule', moduleUsed('MatButtonModule', '<div class="mat-buttonish"></div>'), false);
  check('mat-icon-button does not count for MatIconModule', moduleUsed('MatIconModule', '<button mat-icon-button></button>'), false);

  check('a bare matTooltip counts', moduleUsed('MatTooltipModule', '<span matTooltip="hi">x</span>'), true);
  check('a bound [matTooltip] counts', moduleUsed('MatTooltipModule', '<span [matTooltip]="label()">x</span>'), true);
  check('matTooltipPosition alone does not count', moduleUsed('MatTooltipModule', '<span [matTooltipPosition]="p">x</span>'), false);
  check('matMenuTriggerFor counts for MatMenuModule', moduleUsed('MatMenuModule', '<button [matMenuTriggerFor]="menu"></button>'), true);
  check('mat-menu-item counts for MatMenuModule', moduleUsed('MatMenuModule', '<button mat-menu-item>x</button>'), true);
  check('matBadge counts for MatBadgeModule', moduleUsed('MatBadgeModule', '<span [matBadge]="n()">x</span>'), true);

  check('mat-card-content counts for MatCardModule', moduleUsed('MatCardModule', '<mat-card-content>x</mat-card-content>'), true);
  check('app-category-chip does not count for MatChipsModule', moduleUsed('MatChipsModule', '<app-category-chip [category]="c" />'), false);
  check('mat-chip-set counts for MatChipsModule', moduleUsed('MatChipsModule', '<mat-chip-set><mat-chip>x</mat-chip></mat-chip-set>'), true);
  check('a class name that starts with a selector does not count', moduleUsed('MatProgressBarModule', '<div class="mat-progress-barish"></div>'), false);
  check('mat-progress-bar counts for MatProgressBarModule', moduleUsed('MatProgressBarModule', '<mat-progress-bar mode="determinate" />'), true);
  check('a whitespace-separated tag counts', moduleUsed('MatIconModule', '< mat-icon>x</mat-icon>'), true);

  const multiline = `@Component({
  selector: 'app-x',
  imports: [
    CommonModule,
    MatChipsModule,
    MatIconModule
  ],
  templateUrl: './x.component.html'
})`;
  check('reads a multi-line imports array', readComponents(multiline)[0].modules.map(m => m.name), ['MatChipsModule', 'MatIconModule']);
  check('reads templateUrl', readComponents(multiline)[0].templateUrl, './x.component.html');
  check(
    'reads a single-line imports array and an inline template',
    (() => {
      const [block] = readComponents("@Component({ imports: [MatIconModule, MatChipsModule], template: `<mat-icon>x</mat-icon>` })");
      return { modules: block.modules.map(m => m.name), templateUrl: block.templateUrl, template: block.template };
    })(),
    { modules: ['MatIconModule', 'MatChipsModule'], templateUrl: null, template: '<mat-icon>x</mat-icon>' }
  );
  check(
    'takes the line of the array entry, not the ES import',
    (() => {
      const source = `import { MatChipsModule } from '@angular/material/chips';\n\n@Component({\n  imports: [MatChipsModule],\n  template: ''\n})`;
      return lineOf(source, readComponents(source)[0].modules[0].index);
    })(),
    4
  );
  check('does not mistake templateUrl for template', readComponents("@Component({ templateUrl: './a.html' })")[0].template, null);
  check('ignores a Mat*Module named outside the imports array', readComponents("@Component({ providers: [MatDialogModule], imports: [MatIconModule], template: '' })")[0].modules.map(m => m.name), ['MatIconModule']);
  check('finds both components in one file', readComponents("@Component({ imports: [MatIconModule], template: '' })\nclass A {}\n@Component({ imports: [MatCardModule], template: '' })").length, 2);

  const parseOne = source => {
    const blocks = readComponents(source);
    return blocks.length === 1
      ? { modules: blocks[0].modules.map(m => m.name), template: blocks[0].template }
      : { blockCount: blocks.length };
  };
  check(
    "an apostrophe inside a // comment does not swallow the component",
    parseOne("@Component({\n  // it's fine to keep this\n  imports: [MatIconModule],\n  template: '<mat-icon>x</mat-icon>'\n})"),
    { modules: ['MatIconModule'], template: '<mat-icon>x</mat-icon>' }
  );
  check(
    "MatIconModule still reads as used once the // comment no longer swallows the component",
    moduleUsed('MatIconModule', parseOne("@Component({\n  // it's fine to keep this\n  imports: [MatIconModule],\n  template: '<mat-icon>x</mat-icon>'\n})").template ?? ''),
    true
  );
  check(
    "an apostrophe inside a /* */ comment does not swallow the component",
    parseOne('@Component({\n  /* it\'s fine to keep this */\n  imports: [MatIconModule],\n  template: \'<mat-icon>x</mat-icon>\'\n})'),
    { modules: ['MatIconModule'], template: '<mat-icon>x</mat-icon>' }
  );
  check(
    'a // inside a string literal in the decorator is not treated as a comment',
    parseOne('@Component({ imports: [MatIconModule], template: \'<a href="http://x"><mat-icon>x</mat-icon></a>\' })'),
    { modules: ['MatIconModule'], template: '<a href="http://x"><mat-icon>x</mat-icon></a>' }
  );
  check(
    'a /* */-commented-out entry in imports is not counted',
    readComponents('@Component({ imports: [MatIconModule, /* MatCardModule, */ MatChipsModule], template: \'\' })')[0].modules.map(m => m.name),
    ['MatIconModule', 'MatChipsModule']
  );
  check(
    'a //-commented-out entry in imports is not counted',
    readComponents('@Component({\n  imports: [\n    MatIconModule,\n    // MatCardModule,\n    MatChipsModule\n  ],\n  template: \'\'\n})')[0].modules.map(m => m.name),
    ['MatIconModule', 'MatChipsModule']
  );
  check(
    'a new URL(`…${x()}`) stays code',
    (() => {
      const source =
        '@Component({ providers: [{ provide: PROBE, useFactory: () => ' +
        'new URL(`favicon.ico?_probe=${Date.now()}`, document.baseURI) }], ' +
        "imports: [MatIconModule], template: '' }) // @Component({ imports: [MatCardModule] })\n" +
        "@Component({ imports: [MatChipsModule], template: '' })";
      return {
        modules: readComponents(source).flatMap(block => block.modules.map(m => `${lineOf(source, m.index)} ${m.name}`)),
        decorators: componentDecoratorCount(source),
      };
    })(),
    { modules: ['1 MatIconModule', '2 MatChipsModule'], decorators: 2 }
  );

  const quoteBearingRegexFixture = `@Component({
  selector: 'app-x',
  providers: [{ provide: TOKEN, useFactory: () => { const re = /'/; return re.test('x'); } }],
  imports: [MatIconModule],
  template: '<mat-icon>x</mat-icon>'
})
class A {}
`;
  check(
    'a quote-bearing regex literal that desyncs the parser is reported as unparsed, not dropped',
    componentDecoratorCount(quoteBearingRegexFixture) > readComponents(quoteBearingRegexFixture).length,
    true
  );
  check(
    'a normal file reports no unparsed decorators',
    componentDecoratorCount(multiline) > readComponents(multiline).length,
    false
  );

  check('a module outside the table has no selectors to match', moduleUsed('MatSidenavModule', '<mat-sidenav></mat-sidenav>'), false);

  const unselectable = template =>
    readSelects(template)
      .filter(select => select.offersNull && !select.carriesAttribute)
      .map(select => lineOf(template, select.index));
  const noneOption = '<mat-option [value]="null">None</mat-option>';
  const dayOption = '<mat-option [value]="1">One</mat-option>';

  check(
    'a select with a null option and no attribute is reported',
    unselectable(`<mat-select formControlName="x">${noneOption}${dayOption}</mat-select>`),
    [1]
  );
  check(
    'a select with a null option and the attribute passes',
    unselectable(`<mat-select formControlName="x" canSelectNullableOptions>${noneOption}${dayOption}</mat-select>`),
    []
  );
  check(
    'a select with no null option passes',
    unselectable(`<mat-select formControlName="x">${dayOption}</mat-select>`),
    []
  );
  check(
    'a bound canSelectNullableOptions counts',
    unselectable(`<mat-select [canSelectNullableOptions]="true">${noneOption}</mat-select>`),
    []
  );
  check(
    'a literal false on the attribute does not count',
    unselectable(`<mat-select [canSelectNullableOptions]="false">${noneOption}</mat-select>\n<mat-select canSelectNullableOptions="false">${noneOption}</mat-select>`),
    [1, 2]
  );
  check(
    'a > inside an attribute value does not end the opening tag early',
    unselectable(`<mat-select [disabled]="a > b" canSelectNullableOptions>${noneOption}</mat-select>`),
    []
  );
  check(
    'a null option outside any select is not reported',
    unselectable(`<mat-option [value]="null">None</mat-option>`),
    []
  );
  check(
    'a null option binds to its own select, not the next one',
    unselectable(`<mat-select canSelectNullableOptions>${noneOption}</mat-select>\n<mat-select>${dayOption}</mat-select>`),
    []
  );
  check(
    'the select that lacks the attribute is the one reported by line',
    unselectable(`<mat-select canSelectNullableOptions>${noneOption}</mat-select>\n<mat-select>\n${noneOption}\n</mat-select>`),
    [2]
  );
  check(
    'the null option spelled across lines still counts',
    unselectable(`<mat-select>\n<mat-option\n  [value]="null"\n>None</mat-option>\n</mat-select>`),
    [1]
  );
  check(
    'a string "null" and an option named for null are not a null option',
    unselectable(`<mat-select><mat-option [value]="'null'">x</mat-option><mat-option value="null">y</mat-option><mat-option [value]="nullable">z</mat-option></mat-select>`),
    []
  );
  check(
    'a commented-out null option does not count',
    unselectable(`<mat-select><!-- ${noneOption} -->${dayOption}</mat-select>`),
    []
  );
  check(
    'a commented-out select does not lend its attribute to the next one',
    unselectable(`<!-- <mat-select canSelectNullableOptions> -->\n<mat-select>${noneOption}</mat-select>`),
    [2]
  );
  check(
    'mat-select-trigger opening tag is not a select',
    readSelects('<mat-select-trigger>x</mat-select-trigger>').length,
    0
  );
  check(
    'a trigger ahead of the options does not cut the select body short',
    unselectable(`<mat-select><mat-select-trigger>x</mat-select-trigger>${noneOption}</mat-select>`),
    [1]
  );
  check(
    'a trigger ahead of the options does not over-flag a select that carries the attribute',
    unselectable(`<mat-select canSelectNullableOptions><mat-select-trigger>x</mat-select-trigger>${noneOption}</mat-select>`),
    []
  );
  check(
    'a self-closed select has no options to offer',
    readSelects('<mat-select />').map(select => select.offersNull),
    [false]
  );

  const allOption = '<mat-option [value]="undefined">All</mat-option>';

  check(
    'a select with an undefined option and no attribute is reported',
    unselectable(`<mat-select [(ngModel)]="x">${allOption}${dayOption}</mat-select>`),
    [1]
  );
  check(
    'a select with an undefined option and the attribute passes',
    unselectable(`<mat-select [(ngModel)]="x" canSelectNullableOptions>${allOption}${dayOption}</mat-select>`),
    []
  );
  check(
    'the undefined option in single quotes, spaced, across lines still counts',
    unselectable(`<mat-select>\n<mat-option\n  [value] = ' undefined '\n>All</mat-option>\n</mat-select>`),
    [1]
  );
  check(
    'a string "undefined" and an option named for undefined are not an undefined option',
    unselectable(`<mat-select><mat-option [value]="'undefined'">x</mat-option><mat-option value="undefined">y</mat-option><mat-option [value]="undefinedish">z</mat-option></mat-select>`),
    []
  );
  check(
    'an undefined option ahead of an optgroup binds to its own select',
    unselectable(`<mat-select canSelectNullableOptions>${dayOption}</mat-select>\n<mat-select>${allOption}\n<mat-optgroup label="Expense">${dayOption}</mat-optgroup>\n</mat-select>`),
    [2]
  );

  const host = (imports, template) =>
    readComponents(`@Component({ selector: 'x', imports: [${imports}], template: \`${template}\` }) class X {}`)
      .map(block => unrelabelledCalendars(block, block.template).length > 0);
  const picker = '<input [matDatepicker]="p"><mat-datepicker-toggle [for]="p"></mat-datepicker-toggle><mat-datepicker #p></mat-datepicker>';
  check(
    'a host that declares a calendar and imports the directive passes',
    host('MatDatepicker, MatDatepickerInput, MatDatepickerToggle, RelabelOpenCalendarDirective', picker),
    [false]
  );
  check(
    'a host that declares a calendar without the directive fails',
    host('MatDatepicker, MatDatepickerInput, MatDatepickerToggle', picker),
    [true]
  );
  check(
    'a toggle or an input alone is no calendar',
    host('MatDatepickerToggle', '<mat-datepicker-toggle [for]="p"></mat-datepicker-toggle><input [matDatepicker]="p">'),
    [false]
  );
  check(
    'a calendar on its own line, with attributes, still counts',
    host('MatDatepicker', '<mat-datepicker\n  #p\n  touchUi></mat-datepicker>'),
    [true]
  );
  check(
    'the directive named only in a comment beside the imports does not count',
    host('MatDatepicker /* RelabelOpenCalendarDirective */', '<mat-datepicker #p></mat-datepicker>'),
    [true]
  );
  check(
    'a component with no calendar needs no directive',
    host('MatButtonModule', '<button mat-button>Go</button>'),
    [false]
  );
  check(
    "a calendar projected into another component's content still counts",
    host(
      'MatFormFieldModule, MatInputModule, MatDatepicker, MatDatepickerInput',
      '<mat-form-field><input matInput [matDatepicker]="p"><mat-datepicker #p></mat-datepicker></mat-form-field>'
    ),
    [true]
  );
  const rangePicker =
    '<mat-date-range-input [rangePicker]="r"><input matStartDate><input matEndDate></mat-date-range-input>' +
    '<mat-datepicker-toggle [for]="r"></mat-datepicker-toggle><mat-date-range-picker #r></mat-date-range-picker>';
  check(
    'a range picker fails even with the directive imported',
    host('MatDateRangePicker, MatDateRangeInput, MatStartDate, MatEndDate, MatDatepickerToggle, RelabelOpenCalendarDirective', rangePicker),
    [true]
  );
  check(
    'a range picker only inside a template comment is none',
    host('MatButtonModule', '<!-- <mat-date-range-picker #r></mat-date-range-picker> --><button mat-button>Go</button>'),
    [false]
  );
  const unrelabelledIn = (imports, template) =>
    readComponents(`@Component({ selector: 'x', imports: [${imports}], template: \`${template}\` }) class X {}`)
      .map(block => unrelabelledCalendars(block, block.template));
  check(
    'a range picker beside a calendar without the directive is named under each',
    [
      unrelabelledIn('MatDatepicker, MatDateRangePicker', `${picker}${rangePicker}`),
      unrelabelledIn('MatDatepicker, MatDateRangePicker, RelabelOpenCalendarDirective', `${picker}${rangePicker}`)
    ],
    [[['mat-datepicker', 'mat-date-range-picker']], [['mat-date-range-picker']]]
  );

  const createdInCode = source =>
    calendarsCreatedInCode(source).map(created =>
      created.unread
        ? `${lineOf(source, created.index)} unread`
        : `${lineOf(source, created.index)} ${created.picker} ${created.relabelled ? 'passes' : 'fails'}`
    );
  check(
    'a calendar created in code without the directive fails',
    createdInCode(
      'const opened = this.container.createComponent(MatDatepicker, { injector: this.injector });\n' +
        'const made = createComponent<MatDatepicker<Date>>(MatDatepicker, { environmentInjector: this.environment });\n' +
        'const portal = new ComponentPortal(MatDatepicker, null, this.injector);\n' +
        'const named = createComponent(MatDatepicker, { environmentInjector: this.environment /* directives: [RelabelOpenCalendarDirective] */ });\n' +
        '// this.container.createComponent(MatDatepicker);\n' +
        'const dialog = this.container.createComponent(ConfirmDialogComponent, { directives: [] });\n' +
        'const deep = createComponent<MatDatepicker<Wrap<Date>>>(MatDatepicker, {});\n' +
        'const deeper = new ComponentPortal<MatDatepicker<Wrap<Date>>>(MatDatepicker);'
    ),
    [
      '1 MatDatepicker fails', '2 MatDatepicker fails', '3 MatDatepicker fails', '4 MatDatepicker fails',
      '7 MatDatepicker fails', '8 MatDatepicker fails'
    ]
  );
  check(
    'a calendar created only through a portal fails',
    createdInCode('const portal = new ComponentPortal(MatDatepicker, null, this.injector);'),
    ['1 MatDatepicker fails']
  );
  check(
    'a calendar class named after the first argument is no calendar created',
    createdInCode('this.container.createComponent(CalendarHost, { providers: [MatDatepicker] });'),
    []
  );
  check(
    'a calendar created in code with the directive passes',
    createdInCode(
      'const opened = this.container.createComponent(MatDatepicker, { directives: [RelabelOpenCalendarDirective] });\n' +
        'const made = createComponent(\n' +
        '  MatDatepicker,\n' +
        '  { environmentInjector: this.environment, directives: [RelabelOpenCalendarDirective] }\n' +
        ');\n' +
        'const portal = new ComponentPortal(MatDatepicker, null, this.injector, null, [], [RelabelOpenCalendarDirective]);'
    ),
    ['1 MatDatepicker passes', '2 MatDatepicker passes', '6 MatDatepicker passes']
  );
  check(
    'a call written inside a string or a template literal is none',
    createdInCode(
      "const quoted = 'it\\'s createComponent(MatDatepicker)';\n" +
        'const doubled = "new ComponentPortal(MatDatepicker)";\n' +
        'const shown = `\n  this.container.createComponent(MatDatepicker)\n`;\n' +
        'this.container.createComponent(MatDatepicker);'
    ),
    ['6 MatDatepicker fails']
  );
  check(
    'the directive named only in a string inside the call does not count',
    createdInCode("createComponent(MatDatepicker, { injector: get('RelabelOpenCalendarDirective') });"),
    ['1 MatDatepicker fails']
  );
  check(
    'a call the scan cannot close is reported, not skipped',
    [
      createdInCode('this.vc.createComponent(MatDatepicker, { injector, id: s.replace(/\'/g, "") });'),
      createdInCode(
        "this.vc.createComponent(ConfirmDialogComponent, { id: s.replace(/'/g, '') });\n" +
          'this.vc.createComponent(MatDatepicker);'
      )
    ],
    [['1 unread'], ['1 unread']]
  );
  check(
    'a range picker created in code fails even with the directive',
    createdInCode('this.container.createComponent(MatDateRangePicker, { directives: [RelabelOpenCalendarDirective] });'),
    ['1 MatDateRangePicker fails']
  );

  const overridden = async template =>
    (await cardUtilityHits(template)).map(hit => ({
      line: lineOf(template, hit.index),
      part: hit.part,
      utilities: hit.utilities.map(utility => utility.name)
    }));
  check(
    'fails a type utility on a mat-card-title',
    await overridden('<h1 mat-card-title class="text-2xl font-bold">x</h1>\n<mat-card-title class="leading-6 tracking-wide">y</mat-card-title>'),
    [
      { line: 1, part: 'mat-card-title', utilities: ['text-2xl', 'font-bold'] },
      { line: 2, part: 'mat-card-title', utilities: ['leading-6', 'tracking-wide'] }
    ]
  );
  check(
    'fails a padding utility on mat-card-content',
    await overridden('<mat-card-content class="py-6 sm:p-[3px] hover:px-4">x</mat-card-content>'),
    [{ line: 1, part: 'mat-card-content', utilities: ['py-6', 'sm:p-[3px]'] }]
  );
  check(
    'fails a colour utility on a mat-card-subtitle, not on a mat-card-title',
    await overridden('<mat-card-subtitle class="text-fg-secondary">x</mat-card-subtitle>\n<mat-card-title class="text-fg-secondary">y</mat-card-title>'),
    [{ line: 1, part: 'mat-card-subtitle', utilities: ['text-fg-secondary'] }]
  );
  check(
    'passes a !-marked utility',
    await overridden('<mat-card-header class="!px-4 !pt-3 flex">x</mat-card-header>'),
    [{ line: 1, part: 'mat-card-header', utilities: ['flex'] }]
  );
  check(
    'passes text-center',
    await overridden('<mat-card-subtitle class="text-center opacity-80 dark:mt-2">x</mat-card-subtitle>'),
    [{ line: 1, part: 'mat-card-subtitle', utilities: ['dark:mt-2'] }]
  );
  check(
    'passes a utility aimed at a pseudo-element',
    await overridden(
      '<mat-card-content class="before:pt-2 after:block file:p-2">x</mat-card-content>\n'
      + '<mat-card-title class="first-letter:text-2xl marker:text-lg">y</mat-card-title>'
    ),
    []
  );
  check(
    'reads every string of every styles array',
    cardSheets('styles: [".a { color: red; }"] }, styles: [".b { margin: 0; }", ".c { padding: 0; }", ".a { color: red; }"]'),
    ['.a { color: red; }', '.b { margin: 0; }', '.c { padding: 0; }']
  );
  check(
    "reads each part's properties from card.mjs",
    Object.fromEntries(CARD_PART_CLASSES.map(hostClass => {
      const part = cardParts().get(hostClass);
      return [hostClass, {
        selectors: part.selectors,
        properties: [...new Set(part.rules.flatMap(rule => [...rule.properties]))].sort()
      }];
    })),
    {
      'mat-mdc-card-title': {
        selectors: ['mat-card-title', '[mat-card-title]', '[matCardTitle]'],
        properties: [
          'display', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'line-height',
          'margin-bottom', 'margin-left', 'margin-right', 'margin-top',
          'padding-bottom', 'padding-left', 'padding-right', 'padding-top'
        ]
      },
      'mat-mdc-card-subtitle': {
        selectors: ['mat-card-subtitle', '[mat-card-subtitle]', '[matCardSubtitle]'],
        properties: [
          'color', 'display', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'line-height',
          'margin-bottom', 'margin-left', 'margin-right', 'margin-top',
          'padding-bottom', 'padding-left', 'padding-right', 'padding-top'
        ]
      },
      'mat-mdc-card-header': {
        selectors: ['mat-card-header'],
        properties: ['display', 'padding-bottom', 'padding-left', 'padding-right', 'padding-top']
      },
      'mat-mdc-card-content': {
        selectors: ['mat-card-content'],
        properties: ['display', 'padding-bottom', 'padding-left', 'padding-right', 'padding-top']
      }
    }
  );

  /** A component's source in the synthetic tree: its `imports`, its template and the code after the class. */
  const component = (imports, template, after = '') =>
    `@Component({ selector: 'app-x', imports: [${imports}], template: \`${template}\` })\nexport class X {}\n${after}`;

  /** A tree run() finds nothing wrong with, holding one of each thing it counts. */
  const CLEAN = {
    'src/app/icon.component.ts': component('MatIconModule', '<mat-icon>add</mat-icon>'),
    'src/app/date.component.ts': component(
      'MatDatepickerModule, RelabelOpenCalendarDirective',
      '<mat-datepicker #p />',
      'createComponent(MatDatepicker, { directives: [RelabelOpenCalendarDirective] });\n'
    ),
    'src/app/pick.component.ts':
      "@Component({ selector: 'app-pick', imports: [MatSelectModule], templateUrl: './pick.component.html' })\nexport class Pick {}\n",
    'src/app/pick.component.html':
      '<mat-select canSelectNullableOptions><mat-option [value]="null">None</mat-option></mat-select>\n',
    'src/app/plain.ts': 'export const ONE = 1;\n'
  };

  /** What run() returns over CLEAN with `files` laid over it. */
  const over = files => {
    const tree = { ...CLEAN, ...files };
    const under = (dir, extension) => Object.keys(tree).filter(path => path.startsWith(`${dir}/`) && path.endsWith(extension));
    return run({
      read: path => tree[relative('.', path)],
      sources: dir => under(dir, '.ts'),
      templates: dir => under(dir, '.html')
    });
  };

  /** The lists run() filled, each with its sites. */
  const filled = ({ lists }) =>
    Object.fromEntries(
      Object.entries(lists)
        .filter(([, entries]) => entries.length > 0)
        .map(([name, entries]) => [name, entries.map(entry => entry.site ?? entry)])
    );

  const clean = await over({});
  check('run(): a tree with nothing wrong exits 0, fills no list and says nothing on standard error', [clean.code, filled(clean), clean.err], [0, {}, []]);
  check('run(): counts what it read in that tree', clean.out.filter(line => line.startsWith('Checked') || line.startsWith('Skipped')), [
    'Checked 3 Mat*Module entries across 3 components (0 with no template).',
    'Skipped 1 entries outside the table: MatDatepickerModule (1)',
    'Checked 1 mat-select elements across 1 templates (1 offer a null or undefined option).',
    'Checked 1 components that declare a calendar.',
    'Checked 1 calendars created in code.',
    "Checked 0 card parts (0 with a class) against Material's card sheet."
  ]);
  check('run(): one closing line for each rule when all pass', clean.out.slice(-5).map(line => line.split(' ').slice(0, 3).join(' ')), [
    'Every Material module', 'Every mat-select that', 'Every component that', 'Every calendar created', 'No card part'
  ]);

  const FILED = [
    ['findings', 'imported by a component whose template does not use them',
      { 'src/app/a.component.ts': component('MatIconModule', '<p>none</p>') }, ['src/app/a.component.ts:1']],
    ['unparsed', 'more @Component( decorators than readComponents resolved',
      { 'src/app/a.component.ts': "@Component({ template: '<p></p>', q: /'/ })\nexport class X {}\n" }, ['src/app/a.component.ts']],
    ['nullSelects', 'offer a null or undefined option but cannot select it',
      { 'src/app/a.html': '\n<mat-select><mat-option [value]="null">None</mat-option></mat-select>' }, ['src/app/a.html:2']],
    ['unrelabelled', 'declare a <mat-datepicker> without relabelling it',
      { 'src/app/a.component.ts': component('MatDatepickerModule', '<mat-datepicker #p />') }, ['src/app/a.component.ts']],
    ['unreadCalls', 'that the scan cannot close',
      { 'src/app/a.ts': "createComponent(MatDatepicker, { pattern: /'/ });\n" }, ['src/app/a.ts:1']],
    ['createdBare', 'created in code without RelabelOpenCalendarDirective',
      { 'src/app/a.ts': '\ncreateComponent(MatDatepicker);\n' }, ['src/app/a.ts:2']],
    ['rangePickers', 'the relabelling does not reach',
      { 'src/app/a.ts': 'createComponent(MatDateRangePicker);\n' }, ['src/app/a.ts:1']],
    ['rangePickers', 'the relabelling does not reach',
      { 'src/app/a.component.ts': component('MatDatepickerModule', '<mat-date-range-picker #p />') }, ['src/app/a.component.ts']],
    ['overridden', "a utility Material's card sheet overrides",
      { 'src/app/a.component.ts': component('MatCardModule', '<mat-card>\n<mat-card-content class="p-0">x</mat-card-content></mat-card>') },
      ['src/app/a.component.ts (inline template):2']]
  ];
  for (const [list, words, files, sites] of FILED) {
    const result = await over(files);
    check(
      `run(): ${Object.keys(files)[0]} holding what ${list} is for is filed there and nowhere else, exits 1 and prints that list's paragraph alone: ${words}`,
      [filled(result), result.code, result.err.length > 0 && result.err[0].includes(words), result.err.filter(line => /^\n\d+ /.test(line)).length,
        result.out.some(line => line.startsWith('Every '))],
      [{ [list]: sites }, 1, true, 1, false]
    );
  }
  check(
    'run(): every list it returns has a case above, so a list added with none fails here',
    Object.keys(clean.lists).filter(name => !FILED.some(([list]) => list === name)),
    []
  );

  const failed = cases.filter(c => !c.ok);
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
  console.log(`check-material-imports self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  const { code, out, err } = await run();
  for (const line of out) console.log(line);
  for (const line of err) console.error(line);
  process.exitCode = code;
}
