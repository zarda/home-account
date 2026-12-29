#!/usr/bin/env node
/**
 * The import bans in eslint.config.js actually apply to the files they were
 * written for.
 *
 * Flat config resolves each rule key to the last matching config object's
 * options, wholesale — so two blocks that overlap on `files` and both set
 * @typescript-eslint/no-restricted-imports disable each other silently. The
 * analytics ban sat dead exactly that way: the config still read as
 * enforced, lint stayed green, and a direct logEvent() in a component would
 * have shipped (#262). The config now states, per file population, the full
 * ban set that applies; this check resolves the real config for
 * representative files of every population and fails when what resolves
 * stops matching what is stated — in both directions, so a ban present
 * where it must not be fails as loudly as a ban that is missing.
 *
 * A third ban, on the Material date modules, is a different shape: it has no
 * owner, so it is restated in all three blocks and every population carries it.
 * It names exports, not whole modules — MatDatepickerModule from
 * @angular/material/datepicker; MatNativeDateModule and NativeDateModule from
 * @angular/material/core — so a path is keyed with its importNames
 * (`name#A,B`, sorted) and a name dropped from the list is a missing entry
 * rather than a ban that quietly got narrower. A bare path keeps its bare name.
 * The ordinary population includes two specs, because a spec is where the
 * modules used to come back in (#500).
 *
 * Why resolved outcomes rather than overlap detection: the fixed structure
 * is itself three overlapping blocks setting the same key on purpose — the
 * narrow owner blocks override the union block. An overlap detector would
 * flag the cure; asserting the outcome catches every mechanism that kills a
 * ban, including ones not invented yet.
 *
 * Eleven further rules ride the same mechanism through no-restricted-syntax.
 * The first seven share one list precisely because a second block setting the
 * same key would replace it, and the three blocks that exempt some files from
 * one of them (the analytics transport, FitTextDirective, the testing helpers)
 * each restate the list less what they exempt; the four template rules (the
 * pipe ban, the sort-header rule, the track-by-name ban and the Enter-keydown
 * hand-off) govern templates and share the template block's array, and the
 * last governs specs, which the app block ignores, so each has a block of its
 * own:
 *
 *   - firstValueFrom over a TransactionService or FirestoreService listener
 *     (docs/one-shot-reads.md, #427) — a warm cache's first emission is a
 *     plausible-looking subset, not the collection. What that ban can lose
 *     silently is a listener the alternation forgets, which is why this check
 *     also re-derives the census straight from both services and asserts
 *     every name it finds is named in the selector.
 *   - A dynamic import of an analytics SDK. no-restricted-imports reads
 *     static import DECLARATIONS only, so `await import('firebase/analytics')`
 *     walks past every ban above it; this one is an ImportExpression selector
 *     sitting in the same array as the pair above. analytics-transport.ts is
 *     exempt — its constructor default is exactly that import, kept out of
 *     the initial bundle — and that exemption block is where the pair above
 *     is most likely to be dropped by accident, so its resolved selector list
 *     is asserted here in both directions.
 *   - A transaction type read with a default, `x.type || 'expense'`, plain or
 *     behind a cast (ADR 0162). `||` keeps any truthy answer, so a model's
 *     "Income", "refund" or "credit" went on as the row's type; the type reader
 *     in receipt-extraction.utils files exactly "income" as income and anything
 *     else as an expense. The selector sits in the app block's array beside the
 *     three above and is restated in the analytics transport's exemption block,
 *     the one later block that replaces that array under src/app, so both rows
 *     below list it. It is matched on the member name `type`: an optional
 *     chain (the transaction form's `transaction?.type || 'expense'` seed) and
 *     `??` (test data's default) are not reading an answer off a model or a
 *     file, and the self-test proves both stay legal.
 *   - A focus moved inside a render hook anywhere but in focusWhenRendered
 *     (shared/utils/focus-when-rendered.ts). Chrome and WebKit press a focused
 *     button on every repeat of a held Enter, and on the keyup that ends a
 *     held Space, so a hook that focuses a control hands the rest of the hold
 *     to it; the helper cancels those repeats until the key is let go
 *     (dropHeldRepeats). A render hook is `afterNextRender`,
 *     `afterEveryRender` or `afterRenderEffect`, the three this Angular
 *     exports, called by its bare name or off a namespace. The selector reads
 *     anywhere in the hook's arguments, a phase object such as
 *     `{ earlyRead: … }` included, and spares the one function declared with
 *     the helper's name, so the helper's own `target.focus()` needs no
 *     exemption block. What it refuses there is a member named `focus` or
 *     `focusVia`, plain or computed (`el['focus']`), used as a function:
 *     called, an optional call included; with `.call`, `.apply` or `.bind`
 *     taken off it; or handed on as an argument (`afterNextRender(el.focus)`).
 *     A signal or method named focus that a hook calls is refused too. A
 *     member only read through passes, because components hold their focus
 *     context in a field named `focus` and a hook reads `this.focus.injector`
 *     off it; so does that context handed to focusWhenRendered. It sits in
 *     the app's list and in every block that restates it, so all four rows
 *     below list it; a spec, which writes such a hook to run ahead of a
 *     landing, resolves none of it. Each passing fixture in the self-test
 *     holds a raw call beside the shape it spares, so its pass is the rule in
 *     force sparing that shape and not a rule that never ran.
 *   - A `width`, `maxWidth` or `minWidth` in the object a `.open(...)` call is
 *     given (#567). Every dialog takes its width from a named size, `...dialogSize(name)`
 *     (core/config/dialog.config.ts), whose variables hold the phone's full width, so a
 *     literal at a call site brings back a dialog that is edge to edge on a phone beside
 *     one with a gutter. Only a property written in the literal passed to the call is
 *     read: a config held in a constant or spread in is not, which is why no constant
 *     holds one. It sits in the app's list and in every block that restates it, so all
 *     four rows below list it.
 *   - A font size written from TypeScript (#671): an assignment to a member
 *     named `fontSize`, plain or computed, a `setProperty('font-size', …)`,
 *     and a `setStyle(el, 'font-size', …)` or `setStyle(el, 'fontSize', …)`.
 *     font-size:check holds every size in a stylesheet and a template to rem
 *     and em and reads no TypeScript, so a size set from code is one it never
 *     sees. FitTextDirective is the one writer in the app's own code (ADR
 *     0241) and has a block that restates the list without the three; the
 *     helpers under core/services/testing, which only specs run and one of
 *     which sizes a probe to read a token, have another. Both exemptions are
 *     rows below, asserted in both directions, and the self-test proves each
 *     exempt file is still under the rest of the list.
 *   - A call of `swallowed` that does not say why (#621). The helper
 *     (core/utils/swallowed.utils.ts) is what a `catch` that drops a failure
 *     calls, and the selector refuses the call unless it has two arguments and
 *     the second is a string literal of at least three words. It sits in the
 *     app's list, in every block that restates it, and in the spec block, so
 *     every row of .ts files below lists it.
 *   - The built-in `date`, `number` and `currency` pipes in a template (ADR
 *     0058). All three are at zero sites, so nothing in the app would notice
 *     the ban dying — which is the exact condition under which the analytics
 *     ban died.
 *   - A sortable column header with no bound description (#500). Material's
 *     sort header describes its action to a screen reader as the English
 *     word "Sort" unless the template binds `sortActionDescription`, so a
 *     `mat-sort-header` without the binding speaks English to a reader of any
 *     language. The selector sits in the template block's array beside the
 *     pipe bans, matches the header element whether the attribute is plain or
 *     bound, and is satisfied only by a binding: a static English
 *     `sortActionDescription="…"` still fails. Every header binds it today, so
 *     nothing in the app would notice the rule dying; the self-test's
 *     fixtures prove it fires.
 *   - A `@for` that tracks its items by name (ADR 0186): a track expression
 *     ending in `.name`, trailing whitespace allowed, since the template
 *     parser keeps it in the source. Two files can share a name (two iOS
 *     captures are both image.jpg), and a list keyed by it hands one row, and
 *     its preview, to the other. A track expression ending in `.preview`
 *     fails too (ADR 0187): the transaction form read each queued photo's
 *     preview from its bytes, so two picks of one picture shared one. The
 *     selector sits in the template block's array beside the two above; it
 *     fires on the name or the preview read off the item, and leaves the item
 *     itself, an id, `$index`, a member of a preview (`preview.url`) and a
 *     longer member that merely starts with `name` or `preview` alone, which
 *     the self-test's fixtures prove.
 *   - A focus moved in a template's Enter `keydown` binding with the Enter
 *     left as it was (ADR 0201): `(keydown.enter)="next.focus()"`. A button
 *     presses itself on the keypress that follows Enter's keydown to whatever
 *     holds focus by then, so the landing is pressed by the press that moved
 *     focus to it. A binding that also calls `preventDefault()` passes. No
 *     template writes the shape today, so the self-test's fixtures are what
 *     prove it fires.
 *   - A spec listening for a rejection nobody caught on window (#500,
 *     docs/testing.md): the `unhandledrejection` and `rejectionhandled` event
 *     names as any string literal, and the `onunhandledrejection` /
 *     `onrejectionhandled` handler properties. Angular-compiled code runs on
 *     ZoneAwarePromise, which reports through the zone and never as a DOM
 *     event, so such a spec asserts nothing. The spec block replaced a
 *     per-file exemption that only said specs resolve to no syntax rule at
 *     all; the population row below now says exactly which two selectors a
 *     spec resolves to, and the same row's unexpected direction keeps the
 *     exemption's old job — the app's firstValueFrom and dynamic-analytics
 *     selectors never reach a spec.
 *
 * `no-empty` is pinned by its option (#621). The first block sets it for every
 * .ts file with `allowEmptyCatch` off, which is what makes an empty `catch`
 * fail; a later block that set the key again with the option on would bring
 * the thirty-four silent catches back without a line of lint output. The run
 * resolves the rule for app code, a spec and a testing helper
 * (NO_EMPTY_FILES) and fails unless it is at error and the option is not on,
 * and the self-test proves an empty `catch` fails in each and one that calls
 * the helper passes.
 *
 * One more rule is pinned by its severity alone: the template block's
 * `@angular-eslint/template/prefer-control-flow`, which templateRecommended
 * sets to error and which fails a `*ngIf`, a `*ngFor` and an
 * `[ngSwitch]`. check-icon-labels.mjs reads an element under a `*ngIf` as
 * rendering always, so a control whose only words sat under one would pass
 * it named in a state where it renders none; it stays sound because lint
 * keeps every `*ngIf` out. The run resolves the rule for representative
 * templates (CONTROL_FLOW_FILES) and fails unless it is at error, and the
 * self-test's fixtures prove it fires on a template and on an inline one,
 * which the processor lints as a template of the same block.
 *
 * `--self-test` exercises the extraction and diff helpers against known
 * shapes and exits non-zero if the checker itself is broken; npm's
 * lint-guards:check chains it first, as i18n:check and prompts:check do.
 *
 * What it deliberately cannot see:
 *   - A population nobody listed. It probes representative files; a future
 *     exemption block for a fourth SDK family needs a row in POPULATIONS.
 *   - An analytics SDK reached some other way than a specifier: a
 *     `require()`, a bare `import(variable)` whose value is computed, or a
 *     global the SDK attaches to `window`. The ImportExpression selector
 *     reads the literal specifier, so only a literal is covered.
 *   - Whether the rule would actually fire on a banned import in the app.
 *     This proves the ban is in force for the file; --self-test proves the
 *     rules fire, against fixtures: a static import of each banned module in
 *     a feature file, a spec, app.config.ts and each owner's own files.
 *   - A path restricted some other way than by importNames. The key reads
 *     importNames only, so an allowImportNames or allowTypeImports entry would
 *     key as the bare path.
 *   - A date module loaded by `import()`. no-restricted-imports reads static
 *     declarations, so `(await import('@angular/material/core')).NativeDateModule`
 *     walks past the date-module ban exactly as it does past the analytics one;
 *     no component has a reason to write it.
 *   - A listener held in a variable and passed as an identifier — `const rows$ =
 *     this.transactionService.getTransactions(); await firstValueFrom(rows$)`
 *     — the argument is an Identifier, not a CallExpression, so neither selector
 *     matches.
 *   - A double-chained pipe — `x.getTransactions(...).pipe(a).pipe(b)` — the
 *     outer `.pipe`'s object is the inner `.pipe` call, whose property name is
 *     `pipe`, so selector 2 does not match.
 *   - Another service's listeners. The census walks TransactionService and
 *     FirestoreService only; a warm-cache read through a different service's
 *     own Observable method is outside it.
 *   - An event name built at run time (`'unhandled' + 'rejection'`), written
 *     as a template literal (a TemplateLiteral is not a Literal), or reached
 *     as a computed handler (`window['onunhandledrejection']`): the selectors
 *     read a literal name and a plain property name only.
 *   - A type default written some other way than a `||` on a member named
 *     `type`: a destructured `type || 'expense'`, a ternary, or a member called
 *     something else. The selector reads the one shape the five sites it
 *     replaced all had.
 *   - A focus a render hook reaches indirectly: through a method (Upcoming
 *     Bills' `afterNextRender(() => this.focusRule(id))`, which focuses a
 *     `tabindex="-1"` row a held key cannot press, kept outside the helper by
 *     decision, and the self-test proves it passes), through a function held
 *     in a variable and passed by its name (`const land = () => el.focus();
 *     afterNextRender(land)`, which the self-test proves passes too), through
 *     a member taken off first (`const { focus } = el`), or by a method of
 *     another name (the CDK's `setActiveItem`, `focusInitialElement`). Nor a
 *     hook imported under another name. Any function declaration named
 *     focusWhenRendered is spared, whatever file it stands in, and a focus
 *     context handed to a function other than the helper inside a hook is
 *     refused though it moves nothing.
 *   - A font size set from TypeScript some other way: the `font` shorthand
 *     (`style.font`, and a canvas context's `font`), `cssText`,
 *     `setAttribute('style', …)`, `Object.assign(el.style, { fontSize })`, a
 *     `setStyle` whose property name is not a string literal, a
 *     custom property a stylesheet then reads as a size, and a Chart.js option
 *     object (`font: { size: 12 }`), which is no style and sizes canvas text in
 *     px all the same.
 *   - What a swallowed failure's reason says. Three words pass; whether they
 *     are true of the site is a reviewer's question. Nor a `catch` that drops
 *     a failure without being empty: one holding only a `return`, or a
 *     statement with no effect.
 *   - A promise's failure dropped by a callback: `.catch(() => {})` and
 *     `.catch(() => undefined)` are arrow functions, not `catch` blocks, and
 *     `no-empty` does not read a function's body.
 *   - Code outside `ng lint`'s patterns. The lane lints `src/**`; functions/
 *     and scripts/ are separate programs it does not read, and the population
 *     rows prove nothing about them.
 *   - A hand-off inside an Enter `keydown` anywhere but in the binding's own
 *     expression: a handler method that moves focus without cancelling the
 *     Enter (`(keydown.enter)="commit($event)"`), a `host` listener, a
 *     `@HostListener`, an `addEventListener('keydown', …)` that tests the key.
 *     Whether a handler cancels the Enter is a fact about its body and the
 *     methods it calls, in another file from the binding.
 *   - What a bound sort-header description says. The selector asks for a
 *     binding, not for the catalog key: `[sortActionDescription]="'Sort'"` is a
 *     binding and passes.
 *   - A list keyed by name or by content some other way than a member read
 *     ending in `.name` or `.preview`: `track f['name']` (a keyed read), a
 *     track function (`track byName(f)`), a name under another member
 *     (`track f.fileName`), or a data URL held under another name
 *     (`track f.dataUrl`). The selector reads the track expression's source
 *     text, and only its ending.
 *   - App code listening for a rejection. The ban resolves for specs; the
 *     population row proves nothing about src/app outside *.spec.ts.
 *   - A detector that is merely too weak: a spec that never listens, but reads
 *     a caught rejection nowhere, passes this rule and still asserts nothing.
 *     The rule bans the listener, not the vacuous spec.
 *   - Native promises from source evaluated at run time. share-target-sw.spec.ts
 *     evaluates the service worker natively, where window DOES hear a
 *     rejection, so it is the one place the event is real; the ban does not
 *     flag it today only because that spec names no such event, and a spec of
 *     that shape would need a scoped exemption here, not a loosened selector.
 */

import { existsSync, readFileSync } from 'node:fs';
import { ESLint } from 'eslint';

const RULE_KEY = '@typescript-eslint/no-restricted-imports';
const SYNTAX_RULE_KEY = 'no-restricted-syntax';

const ANALYTICS_PATHS = ['@angular/fire/analytics', '@capacitor-firebase/analytics'];
const ANALYTICS_PATTERNS = ['firebase/analytics', 'firebase/analytics/*', '@firebase/analytics'];
const MODEL_PATHS = ['@google/generative-ai', 'openai', '@anthropic-ai/sdk'];
/**
 * The Material date modules, keyed the way extractRestrictions keys a path that
 * bans only some of a module's exports: `name#A,B`, names sorted. Plain strings
 * here, not imported, so a name dropped from the config's list is a missing
 * entry below rather than a shared constant shrinking on both sides.
 */
const DATE_MODULE_PATHS = [
  '@angular/material/datepicker#MatDatepickerModule',
  '@angular/material/core#MatNativeDateModule,NativeDateModule',
];

/**
 * One row per population eslint.config.js distinguishes; the files are
 * representative, not exhaustive. A rename fails loudly below rather than
 * silently narrowing coverage.
 */
const POPULATIONS = [
  {
    label: 'ordinary app code and specs — every ban',
    files: [
      'src/app/core/services/pwa.service.ts',
      'src/app/features/dashboard/dashboard.component.ts',
      'src/app/features/dashboard/dashboard.component.spec.ts',
      'src/app/features/transactions/transaction-form/transaction-form.component.spec.ts',
    ],
    expected: {
      paths: [...ANALYTICS_PATHS, ...MODEL_PATHS, ...DATE_MODULE_PATHS],
      patterns: ANALYTICS_PATTERNS,
    },
  },
  {
    label: 'analytics owners — model and date-module bans',
    files: [
      'src/app/core/services/analytics.service.ts',
      'src/app/core/services/analytics-transport.ts',
      'src/app/core/config/analytics.config.ts',
      'src/app/app.config.ts',
      'src/app/app.config.spec.ts',
    ],
    expected: { paths: [...MODEL_PATHS, ...DATE_MODULE_PATHS], patterns: [] },
  },
  {
    label: 'model providers — analytics and date-module bans',
    files: [
      'src/app/core/services/gemini.service.ts',
      'src/app/core/services/openai.service.ts',
      'src/app/core/services/claude.service.ts',
      'src/app/core/services/openrouter.service.ts',
      'src/app/core/services/openai.service.spec.ts',
      'src/app/core/services/openrouter.service.spec.ts',
    ],
    expected: { paths: [...ANALYTICS_PATHS, ...DATE_MODULE_PATHS], patterns: ANALYTICS_PATTERNS },
  },
];

/**
 * The alternation of listener methods the syntax ban names — kept here as a
 * plain string, not imported, so a drift between this file and
 * eslint.config.js shows up as a resolved-selector mismatch below rather than
 * disappearing behind a shared constant.
 */
const LISTENER_METHOD_ALTERNATION =
  'getTransactions|getTransactionById|getTransactionsInRange|getTransactionsWithReceipts|' +
  'getRecentTransactions|getExpensesInRange|getPeriodTotals|getPeriodCategoryTotals|' +
  'getTransactionDatesForMonth|getByDateRange|' +
  'subscribeToCollection|subscribeToCollectionAnswers|subscribeToCollectionWithMetadata|subscribeToDocument|subscribeToDocumentWithMetadata|listener|watch';

/** The services whose Observable methods are listeners the ban must name. */
const LISTENER_SOURCES = [
  'src/app/core/services/transaction.service.ts',
  'src/app/core/services/firestore.service.ts',
];

const DIRECT_LISTENER_SELECTOR =
  `CallExpression[callee.name='firstValueFrom'] > CallExpression.arguments:first-child` +
  `[callee.property.name=/^(${LISTENER_METHOD_ALTERNATION})$/]`;

const PIPED_LISTENER_SELECTOR =
  `CallExpression[callee.name='firstValueFrom'] > CallExpression.arguments:first-child` +
  `[callee.property.name='pipe'][callee.object.callee.property.name=/^(${LISTENER_METHOD_ALTERNATION})$/]`;

/**
 * The built-in formatting pipes ADR 0058 swept out of every template. All
 * three are at zero sites, so nothing would notice this ban dying — which is
 * exactly the condition the analytics ban died under. Kept as plain strings
 * here, not imported, so a drift from eslint.config.js shows up below.
 */
const TEMPLATE_DATE_SELECTOR = 'BindingPipe[name="date"]';
const TEMPLATE_NUMBER_SELECTOR = 'BindingPipe[name="number"]';
const TEMPLATE_CURRENCY_SELECTOR = 'BindingPipe[name="currency"]';

/**
 * A sortable column header that binds no description for its action. Material
 * describes the sort button to a screen reader as the English word "Sort"
 * unless the template binds `sortActionDescription`, so a header without the
 * binding speaks English to every reader. Only a BINDING passes: a static
 * `sortActionDescription="…"` is written in one language for all of them.
 * `*matHeaderCellDef` hoists a header's inputs onto the Template node that
 * wraps its Element, and that node is not matched, so a header fails once.
 */
const TEMPLATE_SORT_HEADER_SELECTOR =
  'Element:has(> TextAttribute[name="mat-sort-header"], > BoundAttribute[name="mat-sort-header"])' +
  ':not(:has(> BoundAttribute[name="sortActionDescription"]))';

/**
 * A `@for` that tracks its items by name (ADR 0186) or by preview (ADR 0187).
 * Two files can share a name, and two picks of one picture a preview read from
 * its bytes, so a list keyed by either hands one row and its preview to the
 * other.
 * The template parser keeps trailing whitespace in the track source, so the
 * pattern allows it. A plain string, not imported, so a drift from
 * eslint.config.js shows up as a resolved-selector mismatch below.
 */
const TEMPLATE_TRACK_BY_NAME_SELECTOR = 'ForLoopBlock[trackBy.source=/\\.(name|preview)\\s*$/]';

/**
 * The dynamic half of the analytics ban. no-restricted-imports reads static
 * declarations only, so import('@capacitor-firebase/analytics') passes it —
 * which is why this one is a syntax selector and why it lives in the same
 * array as the firstValueFrom pair rather than in a block of its own.
 */
const DYNAMIC_ANALYTICS_IMPORT_SELECTOR =
  'ImportExpression[source.value=/^(@angular\\/fire\\/analytics|' +
  '@capacitor-firebase\\/analytics|@?firebase\\/analytics)/]';

/**
 * A transaction type read with a default: `x.type || 'expense'`, plain or behind
 * a cast. A plain string, not imported, so a drift from eslint.config.js shows
 * up as a resolved-selector mismatch below rather than disappearing behind a
 * shared constant. It rides the app block's array with the three above and is
 * restated in the analytics transport's exemption block.
 */
const LOOSE_TYPE_DEFAULT_SELECTOR =
  "LogicalExpression[operator='||'][right.value=/^(expense|income)$/]" +
  ":matches([left.type='MemberExpression'][left.property.name='type'], " +
  "[left.type='MemberExpression'][left.property.value='type'], " +
  "[left.type='TSAsExpression'][left.expression.property.name='type'], " +
  "[left.type='TSAsExpression'][left.expression.property.value='type'])";

/**
 * A focus moved inside a render hook outside focusWhenRendered. A plain
 * string, not imported, so a drift from eslint.config.js shows up as a
 * resolved-selector mismatch below. It rides the app's list and every block
 * that restates it.
 */
const RENDER_HOOK_FOCUS_SELECTOR =
  "CallExpression:matches([callee.name=/^(afterNextRender|afterEveryRender|afterRenderEffect)$/], " +
  "[callee.property.name=/^(afterNextRender|afterEveryRender|afterRenderEffect)$/])" +
  ":not(FunctionDeclaration[id.name='focusWhenRendered'] *) " +
  "MemberExpression:matches([property.name=/^(focus|focusVia)$/], [property.value=/^(focus|focusVia)$/])" +
  ":matches(CallExpression > .callee, MemberExpression[property.name=/^(call|apply|bind)$/] > .object, " +
  "CallExpression:not([callee.name='focusWhenRendered']) > .arguments)";

/**
 * A width, max width or min width in the object a `.open(...)` call is given.
 * A plain string, not imported, so a drift from eslint.config.js shows up as a
 * resolved-selector mismatch below. It rides the app's list and every block
 * that restates it.
 */
const DIALOG_OPEN_SIZE_SELECTOR =
  "CallExpression[callee.property.name='open'] > ObjectExpression.arguments > " +
  "Property:matches([key.name=/^(width|maxWidth|minWidth)$/], [key.value=/^(width|maxWidth|minWidth)$/])";

/**
 * A font size written from TypeScript: an assignment to a member named
 * `fontSize`, a `setProperty('font-size', …)`, and a `setStyle` of either
 * spelling. Plain strings, not imported,
 * so a drift from eslint.config.js shows up as a resolved-selector mismatch
 * below. The three ride the app's list and the analytics transport's block,
 * and are left out of FitTextDirective's and the testing helpers'.
 */
const FONT_SIZE_ASSIGNMENT_SELECTOR =
  'AssignmentExpression > MemberExpression.left' +
  ":matches([property.name='fontSize'], [property.value=/^(fontSize|font-size)$/])";
const FONT_SIZE_SET_PROPERTY_SELECTOR =
  "CallExpression[callee.property.name='setProperty'][arguments.0.value='font-size']";
const FONT_SIZE_SET_STYLE_SELECTOR =
  "CallExpression:matches([callee.property.name='setStyle'], [callee.name='setStyle'])" +
  "[arguments.1.value=/^(fontSize|font-size)$/]";

/**
 * A call of `swallowed` without a reason of at least three words as a string
 * literal. A plain string, not imported. It rides the app's list, every block
 * that restates it, and the spec block.
 */
const SWALLOWED_REASON_SELECTOR =
  "CallExpression[callee.name='swallowed']" +
  ":not([arguments.length=2][arguments.1.type='Literal'][arguments.1.value=/\\S\\s+\\S+\\s+\\S/])";

/**
 * A focus moved in a template's Enter `keydown` binding that does not cancel
 * the Enter. A plain string, not imported. It rides the template block's
 * array.
 */
const ENTER_KEYDOWN_FOCUS_SELECTOR =
  'BoundEvent[name="keydown.enter"]:has(:matches(Call, SafeCall)[receiver.name="focus"])' +
  ':not(:has(:matches(Call, SafeCall)[receiver.name="preventDefault"]))';

/** The rule that refuses an empty block, an empty `catch` among them. */
const NO_EMPTY_RULE_KEY = 'no-empty';

/**
 * Files `no-empty` must resolve for at error with `allowEmptyCatch` off: app
 * code, a spec and a testing helper, one from each block that could set the
 * key again.
 */
const NO_EMPTY_FILES = [
  'src/app/core/services/reminder.service.ts',
  'src/app/core/services/reminder.service.spec.ts',
  'src/app/core/services/testing/icon-box.ts',
  'src/app/shared/directives/fit-text.directive.ts',
];

/**
 * The spec-only half: listening for a rejection nobody caught on window. Kept
 * as plain strings, not imported, so a drift from eslint.config.js shows up
 * as a resolved-selector mismatch below.
 */
const REJECTION_EVENT_LITERAL_SELECTOR =
  'Literal[value=/^(unhandledrejection|rejectionhandled)$/]';
const REJECTION_EVENT_HANDLER_SELECTOR =
  'MemberExpression[property.name=/^on(unhandledrejection|rejectionhandled)$/]';

/**
 * The template rule that refuses a structural directive where Angular's
 * control flow does the job, `*ngIf` among them.
 */
const CONTROL_FLOW_RULE_KEY = '@angular-eslint/template/prefer-control-flow';

/**
 * Templates the control-flow ban must resolve for at error: two `.html` files
 * under the template block, the same two the syntax bans probe.
 */
const CONTROL_FLOW_FILES = [
  'src/app/features/reports/monthly-comparison/monthly-comparison.component.html',
  'src/app/shared/components/transaction-row/transaction-row.component.html',
];

const SYNTAX_POPULATIONS = [
  {
    label: 'app code under every selector of the app\'s list',
    files: [
      'src/app/core/services/insight-snapshot.service.ts',
      'src/app/features/transactions/transactions.component.ts',
      'src/app/shared/directives/fit-text.registry.ts',
    ],
    expectedSelectors: [
      DIRECT_LISTENER_SELECTOR,
      PIPED_LISTENER_SELECTOR,
      DYNAMIC_ANALYTICS_IMPORT_SELECTOR,
      LOOSE_TYPE_DEFAULT_SELECTOR,
      RENDER_HOOK_FOCUS_SELECTOR,
      DIALOG_OPEN_SIZE_SELECTOR,
      FONT_SIZE_ASSIGNMENT_SELECTOR,
      FONT_SIZE_SET_PROPERTY_SELECTOR,
      FONT_SIZE_SET_STYLE_SELECTOR,
      SWALLOWED_REASON_SELECTOR,
    ],
  },
  {
    label: 'the analytics transport — the app\'s list less the dynamic analytics import',
    files: ['src/app/core/services/analytics-transport.ts'],
    expectedSelectors: [
      DIRECT_LISTENER_SELECTOR,
      PIPED_LISTENER_SELECTOR,
      LOOSE_TYPE_DEFAULT_SELECTOR,
      RENDER_HOOK_FOCUS_SELECTOR,
      DIALOG_OPEN_SIZE_SELECTOR,
      FONT_SIZE_ASSIGNMENT_SELECTOR,
      FONT_SIZE_SET_PROPERTY_SELECTOR,
      FONT_SIZE_SET_STYLE_SELECTOR,
      SWALLOWED_REASON_SELECTOR,
    ],
  },
  {
    label: 'FitTextDirective — the app\'s list less the font-size three',
    files: ['src/app/shared/directives/fit-text.directive.ts'],
    expectedSelectors: [
      DIRECT_LISTENER_SELECTOR,
      PIPED_LISTENER_SELECTOR,
      DYNAMIC_ANALYTICS_IMPORT_SELECTOR,
      LOOSE_TYPE_DEFAULT_SELECTOR,
      RENDER_HOOK_FOCUS_SELECTOR,
      DIALOG_OPEN_SIZE_SELECTOR,
      SWALLOWED_REASON_SELECTOR,
    ],
  },
  {
    label: 'the testing helpers — the app\'s list less the font-size three',
    files: [
      'src/app/core/services/testing/icon-box.ts',
      'src/app/core/services/testing/key-press.ts',
    ],
    expectedSelectors: [
      DIRECT_LISTENER_SELECTOR,
      PIPED_LISTENER_SELECTOR,
      DYNAMIC_ANALYTICS_IMPORT_SELECTOR,
      LOOSE_TYPE_DEFAULT_SELECTOR,
      RENDER_HOOK_FOCUS_SELECTOR,
      DIALOG_OPEN_SIZE_SELECTOR,
      SWALLOWED_REASON_SELECTOR,
    ],
  },
  {
    label: 'templates under the built-in date/number/currency pipe, the sort-header description, the track-by-name and the Enter-keydown hand-off bans',
    files: [
      'src/app/features/reports/monthly-comparison/monthly-comparison.component.html',
      'src/app/shared/components/transaction-row/transaction-row.component.html',
    ],
    expectedSelectors: [
      TEMPLATE_DATE_SELECTOR,
      TEMPLATE_NUMBER_SELECTOR,
      TEMPLATE_CURRENCY_SELECTOR,
      TEMPLATE_SORT_HEADER_SELECTOR,
      TEMPLATE_TRACK_BY_NAME_SELECTOR,
      ENTER_KEYDOWN_FOCUS_SELECTOR,
    ],
  },
  {
    label: 'specs under the uncaught-rejection-listener and swallowed-reason bans only',
    files: [
      'src/app/core/services/insight-snapshot.service.spec.ts',
      'src/app/core/services/widget-snapshot.service.spec.ts',
      'src/app/app.smoke.spec.ts',
      'src/app/shared/directives/fit-text.directive.spec.ts',
    ],
    expectedSelectors: [
      REJECTION_EVENT_LITERAL_SELECTOR,
      REJECTION_EVENT_HANDLER_SELECTOR,
      SWALLOWED_REASON_SELECTOR,
    ],
  },
];

/**
 * Normalize a resolved rule entry to bare specifier lists. Accepts every
 * shape the rule schema allows — paths as {name, message} objects or bare
 * strings, patterns as {group: [...]} objects or bare strings, severity as
 * a number or its string alias — so a hand-edited config cannot confuse the
 * comparison. Returns null when the rule is absent.
 *
 * A path that bans only some of a module's exports is keyed with them,
 * `name#A,B` (sorted, so the order they were written in is no diff): the ban
 * on MatDatepickerModule must not read as a ban on the whole of
 * @angular/material/datepicker, and a name dropped from the list must show as
 * a missing entry rather than leave the key it had. A bare path keeps its bare
 * name; an empty list is `name#`, which is not the bare ban (it restricts no
 * named import), so it cannot stand in for one.
 */
export function extractRestrictions(entry) {
  if (!entry) return null;
  const [rawSeverity, options = {}] = Array.isArray(entry) ? entry : [entry];
  const severityMap = { off: 0, warn: 1, error: 2 };
  const severity =
    typeof rawSeverity === 'number' ? rawSeverity : (severityMap[rawSeverity] ?? 0);

  const paths = (options.paths ?? []).map(p => {
    if (typeof p === 'string') return p;
    if (!Array.isArray(p.importNames)) return p.name;
    return `${p.name}#${[...p.importNames].sort().join(',')}`;
  });
  const patterns = (options.patterns ?? []).flatMap(p =>
    typeof p === 'string' ? [p] : (p.group ?? [])
  );

  return { severity, paths, patterns };
}

/** Order-insensitive set comparison, naming what is missing and what is extra. */
export function diffSets(actual, expected) {
  const have = new Set(actual);
  const want = new Set(expected);
  return {
    missing: [...want].filter(entry => !have.has(entry)),
    unexpected: [...have].filter(entry => !want.has(entry)),
  };
}

/**
 * Normalize a resolved no-restricted-syntax entry to its selector strings.
 * Same defensiveness as extractRestrictions: severity as a number or its
 * string alias, and any number of {selector, message} option objects.
 * Returns null when the rule is absent — the shape a file under no syntax
 * ban at all would resolve to.
 */
export function extractSyntaxSelectors(entry) {
  if (!entry) return null;
  const [rawSeverity, ...options] = Array.isArray(entry) ? entry : [entry];
  const severityMap = { off: 0, warn: 1, error: 2 };
  const severity =
    typeof rawSeverity === 'number' ? rawSeverity : (severityMap[rawSeverity] ?? 0);
  const selectors = options.map(option =>
    typeof option === 'string' ? option : option.selector
  );
  return { severity, selectors };
}

/**
 * The names of every method in a service source whose declaration ends in
 * `): Observable<` — the census the firstValueFrom selector must cover.
 * A signature can wrap across lines (params one per line), so this tracks
 * paren depth from each method-start line rather than matching a single
 * line; it stops accumulating the moment the parameter list's parens
 * rebalance to zero, which is exactly where `): Observable<` would sit. A
 * type parameter list between the name and its parens (FirestoreService's
 * `subscribeToDocument<T>(`) is allowed for, as long as it holds no parens.
 */
export function observableMethods(source) {
  const startPattern =
    /^\s{2}(?:public\s+|private\s+|protected\s+|static\s+|async\s+)*([a-zA-Z_$][\w$]*)\s*(?:<[^()]*>)?\s*\(/;
  const names = [];

  let pendingName = null;
  let buffer = '';
  let depth = 0;

  for (const line of source.split('\n')) {
    if (pendingName === null) {
      const match = line.match(startPattern);
      if (!match) continue;
      pendingName = match[1];
      buffer = '';
      depth = 0;
    }

    for (const ch of line) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
    }
    buffer += `${line}\n`;

    if (depth <= 0) {
      if (/\)\s*:\s*Observable</.test(buffer)) {
        names.push(pendingName);
      }
      pendingName = null;
    }
  }

  return names;
}

/**
 * A resolved rule entry's severity as a number, with the same defensiveness
 * as extractRestrictions: an array or a bare severity, a number or its string
 * alias. Returns null when the rule is absent.
 */
export function ruleSeverity(entry) {
  if (!entry) return null;
  const [rawSeverity] = Array.isArray(entry) ? entry : [entry];
  const severityMap = { off: 0, warn: 1, error: 2 };
  return typeof rawSeverity === 'number' ? rawSeverity : (severityMap[rawSeverity] ?? 0);
}

/**
 * Whether a resolved `no-empty` entry lets an empty `catch` through: true only
 * when its options turn `allowEmptyCatch` on. An entry with no options, the
 * rule's default, does not. Returns null when the rule is absent.
 */
export function allowsEmptyCatch(entry) {
  if (!entry) return null;
  const [, options] = Array.isArray(entry) ? entry : [entry];
  return options?.allowEmptyCatch === true;
}

/** The alternation names out of a selector built like DIRECT_LISTENER_SELECTOR. */
export function selectorNames(selector) {
  const match = selector.match(/\/\^\(([^)]+)\)\$\//);
  return match ? match[1].split('|') : [];
}

async function run() {
  const failures = [];
  const fail = message => failures.push(message);

  const eslint = new ESLint();
  let fileCount = 0;

  for (const population of POPULATIONS) {
    for (const file of population.files) {
      fileCount += 1;

      if (!existsSync(file)) {
        fail(`${file} (${population.label}) — representative file is gone; update POPULATIONS in this script`);
        continue;
      }

      const config = await eslint.calculateConfigForFile(file);
      const resolved = extractRestrictions(config.rules?.[RULE_KEY]);

      if (resolved === null) {
        fail(`${file} (${population.label}) — ${RULE_KEY} does not resolve at all`);
        continue;
      }
      if (resolved.severity !== 2) {
        fail(`${file} (${population.label}) — ${RULE_KEY} resolves at severity ${resolved.severity}, not error`);
      }

      for (const [kind, actual, expected] of [
        ['paths', resolved.paths, population.expected.paths],
        ['patterns', resolved.patterns, population.expected.patterns],
      ]) {
        const diff = diffSets(actual, expected);
        for (const entry of diff.missing) {
          fail(`${file} (${population.label}) — ${kind} entry ${entry} is missing from the resolved config`);
        }
        for (const entry of diff.unexpected) {
          fail(`${file} (${population.label}) — ${kind} entry ${entry} resolves here but this population should not carry it`);
        }
      }
    }
  }

  for (const population of SYNTAX_POPULATIONS) {
    for (const file of population.files) {
      fileCount += 1;

      if (!existsSync(file)) {
        fail(`${file} (${population.label}) — representative file is gone; update SYNTAX_POPULATIONS in this script`);
        continue;
      }

      const config = await eslint.calculateConfigForFile(file);
      const resolved = extractSyntaxSelectors(config.rules?.[SYNTAX_RULE_KEY]);

      if (resolved === null) {
        fail(`${file} (${population.label}) — ${SYNTAX_RULE_KEY} does not resolve at all`);
        continue;
      }
      if (resolved.severity !== 2) {
        fail(`${file} (${population.label}) — ${SYNTAX_RULE_KEY} resolves at severity ${resolved.severity}, not error`);
      }

      const diff = diffSets(resolved.selectors, population.expectedSelectors);
      for (const entry of diff.missing) {
        fail(`${file} (${population.label}) — expected selector is missing from the resolved config: ${entry}`);
      }
      for (const entry of diff.unexpected) {
        fail(`${file} (${population.label}) — unexpected selector resolves here: ${entry}`);
      }
    }
  }

  for (const file of CONTROL_FLOW_FILES) {
    fileCount += 1;

    if (!existsSync(file)) {
      fail(`${file} (the control-flow ban) — representative file is gone; update CONTROL_FLOW_FILES in this script`);
      continue;
    }

    const config = await eslint.calculateConfigForFile(file);
    const severity = ruleSeverity(config.rules?.[CONTROL_FLOW_RULE_KEY]);
    if (severity !== 2) {
      fail(
        `${file} (the control-flow ban) — ${CONTROL_FLOW_RULE_KEY} resolves at ` +
          `${severity === null ? 'nothing' : `severity ${severity}`}, not error: a *ngIf could land, ` +
          'and check-icon-labels.mjs reads one as rendering always'
      );
    }
  }

  for (const file of NO_EMPTY_FILES) {
    fileCount += 1;

    if (!existsSync(file)) {
      fail(`${file} (the empty-catch ban) — representative file is gone; update NO_EMPTY_FILES in this script`);
      continue;
    }

    const config = await eslint.calculateConfigForFile(file);
    const entry = config.rules?.[NO_EMPTY_RULE_KEY];
    const severity = ruleSeverity(entry);
    if (severity !== 2) {
      fail(
        `${file} (the empty-catch ban) — ${NO_EMPTY_RULE_KEY} resolves at ` +
          `${severity === null ? 'nothing' : `severity ${severity}`}, not error`
      );
    }
    if (allowsEmptyCatch(entry)) {
      fail(
        `${file} (the empty-catch ban) — ${NO_EMPTY_RULE_KEY} resolves with allowEmptyCatch on: ` +
          'a catch that drops a failure could be written empty again, with no reason given'
      );
    }
  }

  const named = new Set(selectorNames(DIRECT_LISTENER_SELECTOR));
  const census = [];
  for (const source of LISTENER_SOURCES) {
    const methods = observableMethods(readFileSync(source, 'utf8'));
    if (methods.length === 0) {
      fail(`${source} — no Observable method found; the census no longer reads this file's signatures`);
    }
    for (const method of methods) {
      census.push(method);
      if (!named.has(method)) {
        fail(
          `${source.split('/').pop()}'s ${method}(...) returns an Observable but is not named in the firstValueFrom selector's alternation`
        );
      }
    }
  }

  console.log(
    `Resolved ${RULE_KEY} for ${fileCount} files across ${POPULATIONS.length} populations, ` +
      `plus ${SYNTAX_RULE_KEY} against a ${census.length}-method listener census.`
  );

  if (failures.length > 0) {
    console.error(`\n${failures.length} problem(s):\n`);
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    console.error(
      '\nA later flat-config block with the same rule key replaces the earlier' +
        '\noptions wholesale. Restate the full ban set for the population it' +
        '\ngoverns — see the consts at the top of eslint.config.js.'
    );
    process.exit(1);
  }

  console.log(
    'Every import ban resolves for exactly the files it governs, the control-flow ban at error for templates, ' +
      'and the empty-catch ban with its option off.'
  );
}

async function selfTest() {
  const results = [];
  const check = (name, actual, expected) => {
    results.push({
      name,
      ok: JSON.stringify(actual) === JSON.stringify(expected),
      actual,
      expected,
    });
  };

  check(
    'reads paths written as objects',
    extractRestrictions([2, { paths: [{ name: 'openai', message: 'm' }] }]).paths,
    ['openai']
  );
  check(
    'reads paths written as bare strings',
    extractRestrictions([2, { paths: ['openai'] }]).paths,
    ['openai']
  );
  check(
    'reads a pattern group',
    extractRestrictions([2, { patterns: [{ group: ['firebase/analytics', 'firebase/analytics/*'] }] }])
      .patterns,
    ['firebase/analytics', 'firebase/analytics/*']
  );
  check(
    'reads patterns written as bare strings',
    extractRestrictions([2, { patterns: ['firebase/*'] }]).patterns,
    ['firebase/*']
  );
  check(
    'normalizes the severity string',
    extractRestrictions(['error', {}]).severity,
    2
  );
  check('a missing rule resolves to null', extractRestrictions(undefined), null);
  check(
    'reads a path’s importNames into its key',
    extractRestrictions([
      2,
      {
        paths: [
          {
            name: '@angular/material/core',
            importNames: ['MatNativeDateModule', 'NativeDateModule'],
            message: 'm',
          },
        ],
      },
    ]).paths,
    ['@angular/material/core#MatNativeDateModule,NativeDateModule']
  );
  check(
    'the importNames in a key do not depend on the order they were written in',
    extractRestrictions([
      2,
      {
        paths: [
          { name: '@angular/material/core', importNames: ['NativeDateModule', 'MatNativeDateModule'] },
        ],
      },
    ]).paths,
    ['@angular/material/core#MatNativeDateModule,NativeDateModule']
  );
  check(
    'a bare path keeps its bare name',
    extractRestrictions([2, { paths: [{ name: 'openai', message: 'm' }] }]).paths,
    ['openai']
  );
  check(
    'a dropped importName is a missing entry',
    diffSets(
      extractRestrictions([
        2,
        { paths: [{ name: '@angular/material/core', importNames: ['MatNativeDateModule'] }] },
      ]).paths,
      ['@angular/material/core#MatNativeDateModule,NativeDateModule']
    ),
    {
      missing: ['@angular/material/core#MatNativeDateModule,NativeDateModule'],
      unexpected: ['@angular/material/core#MatNativeDateModule'],
    }
  );
  check(
    'an empty importNames is not the bare ban',
    extractRestrictions([
      2,
      { paths: [{ name: '@angular/material/core', importNames: [] }] },
    ]).paths,
    ['@angular/material/core#']
  );
  check(
    'order does not matter to the set diff',
    diffSets(['a', 'b'], ['b', 'a']),
    { missing: [], unexpected: [] }
  );
  check(
    'names the missing and the unexpected entry',
    diffSets(['a', 'x'], ['a', 'b']),
    { missing: ['b'], unexpected: ['x'] }
  );

  check(
    'a bare-string selector reads back',
    extractSyntaxSelectors([2, 'A', 'B']).selectors,
    ['A', 'B']
  );
  check(
    'an {selector, message} option reads back',
    extractSyntaxSelectors(['error', { selector: 'A', message: 'm' }]).selectors,
    ['A']
  );
  check('a missing syntax rule resolves to null', extractSyntaxSelectors(undefined), null);

  const observableMethodsFixture = [
    '  getTransactions(filters?: TransactionFilters): Observable<Transaction[]> {',
    '    return x;',
    '  }',
    '',
    '  getMonthlyTotals(',
    '    year: number,',
    '    month: number',
    '  ): Observable<MonthlyTotal> {',
    '    return y;',
    '  }',
    '',
    '  helperNotObservable(x: number): number {',
    '    return x;',
    '  }',
  ].join('\n');
  check(
    'observableMethods finds a single-line and a wrapped signature, skips a non-Observable method',
    observableMethods(observableMethodsFixture),
    ['getTransactions', 'getMonthlyTotals']
  );

  const genericMethodsFixture = [
    '  subscribeToDocument<T>(path: string): Observable<T | null> {',
    '    return x;',
    '  }',
    '',
    '  subscribeToCollection<T extends Record<string, unknown>>(',
    '    path: string',
    '  ): Observable<T[]> {',
    '    return y;',
    '  }',
    '',
    '  async getDocument<T>(path: string): Promise<T | null> {',
    '    return z;',
    '  }',
  ].join('\n');
  check(
    'observableMethods reads past a type parameter list, single-line and wrapped',
    observableMethods(genericMethodsFixture),
    ['subscribeToDocument', 'subscribeToCollection']
  );

  check(
    'selectorNames recovers every name in the alternation',
    selectorNames(DIRECT_LISTENER_SELECTOR),
    LISTENER_METHOD_ALTERNATION.split('|')
  );

  const fixtureEslint = new ESLint();
  const fixturePath = 'src/app/core/services/one-shot-fixture.ts';
  const countSyntaxMessages = lintResults =>
    lintResults.flatMap(result => result.messages).filter(m => m.ruleId === SYNTAX_RULE_KEY)
      .length;
  const countImportMessages = lintResults =>
    lintResults.flatMap(result => result.messages).filter(m => m.ruleId === RULE_KEY).length;

  const directBad = await fixtureEslint.lintText(
    'declare const firstValueFrom: any;\n' +
      'class X {\n' +
      '  transactionService: any;\n' +
      '  async f() {\n' +
      '    return firstValueFrom(this.transactionService.getTransactionsInRange(1, 2));\n' +
      '  }\n' +
      '}\n',
    { filePath: fixturePath }
  );
  check('a direct firstValueFrom over a listener fails the rule once', countSyntaxMessages(directBad), 1);

  const pipedBad = await fixtureEslint.lintText(
    'declare const firstValueFrom: any;\n' +
      'declare const map: any;\n' +
      'class X {\n' +
      '  transactionService: any;\n' +
      '  async f() {\n' +
      '    return firstValueFrom(this.transactionService.getTransactionsInRange(1, 2).pipe(map(x => x)));\n' +
      '  }\n' +
      '}\n',
    { filePath: fixturePath }
  );
  check('a piped firstValueFrom over a listener fails the rule once', countSyntaxMessages(pipedBad), 1);

  const metadataBad = await fixtureEslint.lintText(
    'declare const firstValueFrom: any;\n' +
      'class X {\n' +
      '  firestore: any;\n' +
      '  async f() {\n' +
      "    return firstValueFrom(this.firestore.subscribeToDocumentWithMetadata('x'));\n" +
      '  }\n' +
      '}\n',
    { filePath: fixturePath }
  );
  check(
    'a firstValueFrom over the metadata listener fails the rule once',
    countSyntaxMessages(metadataBad),
    1
  );

  const good = await fixtureEslint.lintText(
    'declare const firstValueFrom: any;\n' +
      'class X {\n' +
      '  transactionService: any;\n' +
      '  async f() {\n' +
      '    return firstValueFrom(this.transactionService.getTransactionsInRangeOnce(1, 2));\n' +
      '  }\n' +
      '}\n',
    { filePath: fixturePath }
  );
  check('firstValueFrom over a …Once method passes the rule', countSyntaxMessages(good), 0);

  for (const specifier of [
    '@capacitor-firebase/analytics',
    '@angular/fire/analytics',
    'firebase/analytics',
    'firebase/analytics/lite',
    '@firebase/analytics',
  ]) {
    const dynamicBad = await fixtureEslint.lintText(
      `export async function f() { return import('${specifier}'); }\n`,
      { filePath: 'src/app/core/services/analytics-fixture.service.ts' }
    );
    check(`a dynamic import of ${specifier} fails the rule once`, countSyntaxMessages(dynamicBad), 1);
  }

  const modelSdkDynamic = await fixtureEslint.lintText(
    "export async function f() { return import('@anthropic-ai/sdk'); }\n",
    { filePath: 'src/app/core/services/analytics-fixture.service.ts' }
  );
  check(
    'a dynamic import of a model SDK is no-restricted-imports’ business, not this rule’s',
    countSyntaxMessages(modelSdkDynamic),
    0
  );

  const transportDynamic = await fixtureEslint.lintText(
    "export async function f() { return import('@capacitor-firebase/analytics'); }\n",
    { filePath: 'src/app/core/services/analytics-transport.ts' }
  );
  check('the analytics transport may still load its SDK', countSyntaxMessages(transportDynamic), 0);

  const transportListener = await fixtureEslint.lintText(
    'declare const firstValueFrom: any;\n' +
      'class X {\n' +
      '  transactionService: any;\n' +
      '  async f() {\n' +
      '    return firstValueFrom(this.transactionService.getTransactions());\n' +
      '  }\n' +
      '}\n',
    { filePath: 'src/app/core/services/analytics-transport.ts' }
  );
  check(
    'the analytics transport is still under the listener ban its exemption restates',
    countSyntaxMessages(transportListener),
    1
  );

  const templatePath = 'src/app/features/about/pipe-fixture.component.html';
  const dateInTemplate = await fixtureEslint.lintText('<p>{{ at | date }}</p>\n', {
    filePath: templatePath,
  });
  check('a built-in date pipe in a template fails the rule once', countSyntaxMessages(dateInTemplate), 1);

  const numberInTemplate = await fixtureEslint.lintText('<p [title]="n | number">x</p>\n', {
    filePath: templatePath,
  });
  check('a built-in number pipe in a bound attribute fails the rule once', countSyntaxMessages(numberInTemplate), 1);

  const chainedInTemplate = await fixtureEslint.lintText('<p>{{ k | translate | date }}</p>\n', {
    filePath: templatePath,
  });
  check('a chained built-in pipe still fails the rule once', countSyntaxMessages(chainedInTemplate), 1);

  const currencyInTemplate = await fixtureEslint.lintText('<p>{{ amount | currency }}</p>\n', {
    filePath: templatePath,
  });
  check('a currency pipe fails the rule once', countSyntaxMessages(currencyInTemplate), 1);

  const localeInTemplate = await fixtureEslint.lintText(
    "<p>{{ at | localeDate }} {{ n | localeNumber }} {{ a | localeCurrency:'USD' }}</p>\n",
    { filePath: templatePath }
  );
  check('the replacement pipes pass the rule', countSyntaxMessages(localeInTemplate), 0);

  const sortHeader = attributes =>
    '<table mat-table matSort><ng-container matColumnDef="d">' +
    `<th mat-header-cell *matHeaderCellDef ${attributes}>x</th>` +
    '</ng-container></table>\n';
  const sortHeaderCases = [
    ['a sortable header with no description', 'mat-sort-header', 1],
    ['a sortable header with a bound description', `mat-sort-header [sortActionDescription]="'k' | translate"`, 0],
    ['a bound sort header with no description', `[mat-sort-header]="'id'"`, 1],
    ['a bound sort header with a bound description', `[mat-sort-header]="'id'" [sortActionDescription]="'k' | translate"`, 0],
    ['a sortable header with a static description', 'mat-sort-header sortActionDescription="Sort"', 1],
    ['a header that is not sortable', '', 0],
  ];
  for (const [shape, attributes, expected] of sortHeaderCases) {
    const linted = await fixtureEslint.lintText(sortHeader(attributes), { filePath: templatePath });
    check(`${shape} ${expected === 0 ? 'passes' : 'fails'} the rule${expected === 0 ? '' : ' once'}`, countSyntaxMessages(linted), expected);
  }

  const twoSortHeaders = await fixtureEslint.lintText(
    '<table mat-table matSort>' +
      '<ng-container matColumnDef="a"><th mat-header-cell *matHeaderCellDef mat-sort-header [sortActionDescription]="\'k\' | translate">a</th></ng-container>' +
      '<ng-container matColumnDef="b"><th mat-header-cell *matHeaderCellDef mat-sort-header>b</th></ng-container>' +
      '</table>\n',
    { filePath: templatePath }
  );
  check('only the sort header that lacks a description fails the rule', countSyntaxMessages(twoSortHeaders), 1);

  const trackCases = [
    ['a list tracked by name', '@for (f of files; track f.name) {<p>{{ f.name }}</p>}', 1],
    ['a list tracked by name before a trailing space', '@for (f of files; track f.name ) {<p>{{ f.name }}</p>}', 1],
    ['a list tracked by a name on its own line', '@for (\n  f of files;\n  track f.name\n) {\n  <p>{{ f.name }}</p>\n}', 1],
    ['a list tracked by name beside its index', '@for (f of files; track f.name; let i = $index) {<p>{{ i }}</p>}', 1],
    ['a list tracked by the item itself', '@for (f of files; track f) {<p>{{ f.name }}</p>}', 0],
    ['a list tracked by id', '@for (f of files; track f.id) {<p>{{ f.name }}</p>}', 0],
    ['a list tracked by a member that starts with name', '@for (f of files; track f.nameKey) {<p>{{ f.name }}</p>}', 0],
    ['a list tracked by index', '@for (f of files; track $index) {<p>{{ f.name }}</p>}', 0],
    ['a list tracked by preview beside its index', '@for (p of pending; track p.preview; let i = $index) {<img [src]="p.preview" />}', 1],
    ['a list tracked by preview before a trailing space', '@for (p of pending; track p.preview ) {<img [src]="p.preview" />}', 1],
    ['a list tracked by a member of a preview', '@for (preview of previews; track preview.url) {<img [src]="preview.url" />}', 0],
    ['a list tracked by a member that starts with preview', '@for (p of pending; track p.previewId) {<img [src]="p.preview" />}', 0],
    ['a list of previews tracked by the item itself', '@for (preview of previews; track preview) {<img [src]="preview.url" />}', 0],
  ];
  for (const [shape, source, expected] of trackCases) {
    const linted = await fixtureEslint.lintText(source + '\n', { filePath: templatePath });
    check(`${shape} ${expected === 0 ? 'passes' : 'fails'} the rule${expected === 0 ? '' : ' once'}`, countSyntaxMessages(linted), expected);
  }

  const rejectionSpecPath = 'src/app/core/services/rejection-fixture.service.spec.ts';
  const listenerShapes = [
    ["window.addEventListener('unhandledrejection', () => {});", 'window.addEventListener'],
    ["globalThis.addEventListener('unhandledrejection', () => {});", 'globalThis.addEventListener'],
    ["addEventListener('unhandledrejection', () => {});", 'a bare addEventListener'],
    ["window.removeEventListener('unhandledrejection', () => {});", 'removeEventListener'],
    ["declare const fromEvent: any;\nfromEvent(window, 'unhandledrejection');", 'fromEvent(window, …)'],
    ["const name = 'unhandledrejection';", 'the event name held in a constant'],
    ["window.addEventListener('rejectionhandled', () => {});", 'rejectionhandled'],
    ['window.onunhandledrejection = () => {};', 'the onunhandledrejection property'],
    ['window.onrejectionhandled = () => {};', 'the onrejectionhandled property'],
  ];
  for (const [source, shape] of listenerShapes) {
    const rejectionBad = await fixtureEslint.lintText(`${source}\n`, { filePath: rejectionSpecPath });
    check(`a spec listening for a rejection via ${shape} fails the rule once`, countSyntaxMessages(rejectionBad), 1);
  }

  const rejectionGood = [
    ["window.addEventListener('error', () => {});", "a window 'error' listener"],
    ["declare const spyOn: any;\nspyOn(console, 'error');", "a spy on console 'error'"],
    ['declare const zone: any;\nzone.onError.subscribe(() => {});', 'a NgZone.onError subscription'],
    ["declare const it: any;\nit('leaves no unhandledrejection behind', () => {});", 'a title that merely names the event'],
  ];
  for (const [source, shape] of rejectionGood) {
    const rejectionOk = await fixtureEslint.lintText(`${source}\n`, { filePath: rejectionSpecPath });
    check(`${shape} passes the rule`, countSyntaxMessages(rejectionOk), 0);
  }

  const rejectionInApp = await fixtureEslint.lintText(
    "window.addEventListener('unhandledrejection', () => {});\n",
    { filePath: 'src/app/core/services/rejection-fixture.service.ts' }
  );
  check('the same listener in app code is not this rule’s business', countSyntaxMessages(rejectionInApp), 0);

  const typeDefaultAppPath = 'src/app/core/services/type-fixture.service.ts';
  const typeDefaultCases = [
    ['a member type read with an expense default in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t.type || 'expense';", 1],
    ['an income default on a member type read in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t.type || 'income';", 1],
    ['a computed type read with a default in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t['type'] || 'expense';", 1],
    ['a cast type read with a default in app code (the backup door’s shape)', typeDefaultAppPath,
      "declare const t: any;\nexport const type = (t['type'] as 'income' | 'expense') || 'expense';", 1],
    ['a member type read with a default in the analytics transport', 'src/app/core/services/analytics-transport.ts',
      "declare const t: any;\nexport const type = t.type || 'expense';", 1],
    ['an optional-chain type read with a default in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t?.type || 'expense';", 0],
    ['a nullish type default in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t.type ?? 'expense';", 0],
    ['a default on a member that is not a type in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const kind = t.kind || 'expense';", 0],
    ['a type default that is not a transaction side in app code', typeDefaultAppPath,
      "declare const t: any;\nexport const type = t.type || 'unknown';", 0],
    ['the hitting form in a spec', 'src/app/core/services/type-fixture.service.spec.ts',
      "declare const t: any;\nexport const type = t.type || 'expense';", 0],
  ];
  for (const [shape, filePath, source, expected] of typeDefaultCases) {
    const linted = await fixtureEslint.lintText(`${source}\n`, { filePath });
    check(
      `${shape} ${expected === 0 ? 'passes' : 'fails'} the rule${expected === 0 ? '' : ' once'}`,
      countSyntaxMessages(linted),
      expected
    );
  }

  const syntaxLines = lintResults =>
    lintResults.flatMap(result => result.messages).filter(m => m.ruleId === SYNTAX_RULE_KEY).map(m => m.line);
  const focusAppPath = 'src/app/features/about/focus-fixture.component.ts';
  const focusImport = "import { Injector, afterNextRender } from '@angular/core';";
  const rawLanding = [
    'export function landRaw(el: HTMLElement, injector: Injector): void {',
    '  afterNextRender(() => el.focus(), { injector });',
    '}',
  ];
  const focusCases = [
    ['a .focus() inside afterNextRender in app code is refused once', focusAppPath,
      [focusImport, ...rawLanding], [3]],
    ['a .focus() through an optional chain in a block-bodied afterNextRender is refused once', focusAppPath,
      [
        focusImport,
        'export function landChained(host: HTMLElement, injector: Injector): void {',
        '  afterNextRender(() => {',
        "    host.querySelector<HTMLElement>('.select-toggle')?.focus();",
        '  }, { injector });',
        '}',
      ], [4]],
    ['a .focus() in a phase of afterNextRender is refused once', focusAppPath,
      [
        focusImport,
        'export function landEarly(el: HTMLElement, injector: Injector): void {',
        '  afterNextRender({ earlyRead: () => el.focus() }, { injector });',
        '}',
      ], [3]],
    ['a .focus() inside afterNextRender in the analytics transport is refused once',
      'src/app/core/services/analytics-transport.ts', [focusImport, ...rawLanding], [3]],
    ['focusWhenRendered’s own .focus() passes, and a raw one beside it is refused once', focusAppPath,
      [
        focusImport,
        'export function focusWhenRendered(host: HTMLElement, injector: Injector): void {',
        '  afterNextRender(() => {',
        "    const target = host.querySelector<HTMLElement>('button');",
        '    if (target) target.focus();',
        '  }, { injector });',
        '}',
        ...rawLanding,
      ], [9]],
    ['an indirect focus through a method, as Upcoming Bills makes, passes, and a raw one beside it is refused once',
      focusAppPath,
      [
        focusImport,
        'export class BillsFixture {',
        '  constructor(private readonly injector: Injector) {}',
        '  focusLater(row: HTMLElement): void {',
        '    afterNextRender(() => this.focusRule(row), { injector: this.injector });',
        '  }',
        '  private focusRule(row: HTMLElement): void {',
        '    row.focus({ preventScroll: true });',
        '  }',
        '}',
        ...rawLanding,
      ], [12]],
  ];
  const hookImport =
    "import { Injector, afterEveryRender, afterNextRender, afterRenderEffect } from '@angular/core';";
  const inHook = (...body) => [
    hookImport,
    'export function land(el: HTMLElement, injector: Injector): void {',
    ...body.map(line => `  ${line}`),
    '}',
  ];
  focusCases.push(
    ['a computed el[\'focus\']() inside afterNextRender is refused once', focusAppPath,
      inHook("afterNextRender(() => el['focus'](), { injector });"), [3]],
    ['a .focus.call(el) inside afterNextRender is refused once', focusAppPath,
      inHook('afterNextRender(() => el.focus.call(el), { injector });'), [3]],
    ['a .focus.apply(el) inside afterNextRender is refused once', focusAppPath,
      inHook('afterNextRender(() => el.focus.apply(el), { injector });'), [3]],
    ['a .focus.bind(el) handed to a promise inside afterNextRender is refused once', focusAppPath,
      inHook('afterNextRender(() => void Promise.resolve().then(el.focus.bind(el)), { injector });'), [3]],
    ['a .focus handed to afterNextRender as a reference is refused once', focusAppPath,
      inHook('afterNextRender(el.focus, { injector });'), [3]],
    ['a .focus handed on as a reference inside afterNextRender is refused once', focusAppPath,
      inHook('afterNextRender(() => void Promise.resolve().then(el.focus), { injector });'), [3]],
    ['a focusVia inside afterNextRender is refused once', focusAppPath,
      [
        hookImport,
        'declare const monitor: { focusVia(el: HTMLElement, origin: string): void };',
        'export function land(el: HTMLElement, injector: Injector): void {',
        "  afterNextRender(() => monitor.focusVia(el, 'program'), { injector });",
        '}',
      ], [4]],
    ['a .focus() inside afterEveryRender is refused once', focusAppPath,
      inHook('afterEveryRender(() => el.focus(), { injector });'), [3]],
    ['a .focus() inside afterRenderEffect is refused once', focusAppPath,
      inHook('afterRenderEffect(() => el.focus(), { injector });'), [3]],
    ['a .focus() in a phase of afterRenderEffect is refused once', focusAppPath,
      inHook('afterRenderEffect({ write: () => el.focus() }, { injector });'), [3]],
    ['a .focus() inside a render hook called off a namespace is refused once', focusAppPath,
      [
        "import * as core from '@angular/core';",
        'export function land(el: HTMLElement, injector: core.Injector): void {',
        '  core.afterNextRender(() => el.focus(), { injector });',
        '}',
      ], [3]],
    ['a focus context read through and handed to focusWhenRendered inside a hook passes, and a raw focus beside it is refused once',
      focusAppPath,
      [
        hookImport,
        'declare function focusWhenRendered(context: object, target: string): void;',
        'export class ContextFixture {',
        '  private readonly focus = { injector: null as unknown as Injector, host: document.body };',
        '  arm(): void {',
        '    afterNextRender(',
        '      () => {',
        "        this.focus.host.querySelector<HTMLInputElement>('input')?.select();",
        "        focusWhenRendered(this.focus, 'input');",
        '      },',
        '      { injector: this.focus.injector }',
        '    );',
        '    afterNextRender(() => this.focus.host.focus(), { injector: this.focus.injector });',
        '  }',
        '}',
      ], [13]],
    ['a focus context handed to another function inside a hook is refused once', focusAppPath,
      [
        hookImport,
        'declare function other(context: object): void;',
        'export class HandedFixture {',
        '  private readonly focus = { injector: null as unknown as Injector };',
        '  arm(): void {',
        '    afterNextRender(() => other(this.focus), { injector: this.focus.injector });',
        '  }',
        '}',
      ], [6]],
    ['a focus through a function held in a variable passes, and a raw one beside it is refused once', focusAppPath,
      inHook(
        'const landLater = (): void => el.focus();',
        'afterNextRender(landLater, { injector });',
        'afterNextRender(() => el.focus(), { injector });'
      ), [5]],
    ['a .focus() outside any render hook passes, and a raw one in a hook beside it is refused once', focusAppPath,
      inHook('el.focus();', 'afterNextRender(() => el.focus(), { injector });'), [4]]
  );
  for (const [shape, filePath, lines, expected] of focusCases) {
    const linted = await fixtureEslint.lintText(`${lines.join('\n')}\n`, { filePath });
    check(shape, syntaxLines(linted), expected);
  }

  const dialogSizeAppPath = 'src/app/features/about/dialog-size-fixture.component.ts';
  const dialogOpen = (...body) => [
    "import { MatDialog } from '@angular/material/dialog';",
    'export function openIt(dialog: MatDialog, component: never): void {',
    ...body.map(line => `  ${line}`),
    '}',
  ];
  const dialogSizeCases = [
    ['a width in the options of a dialog open is refused once', dialogSizeAppPath,
      dialogOpen("dialog.open(component, { width: '400px' });"), [3]],
    ['a maxWidth in the options of a dialog open is refused once', dialogSizeAppPath,
      dialogOpen("dialog.open(component, { maxWidth: '95vw', data: 1 });"), [3]],
    ['a minWidth in the options of a dialog open is refused once', dialogSizeAppPath,
      dialogOpen("dialog.open(component, { minWidth: 200 });"), [3]],
    ['a quoted width key is refused once', dialogSizeAppPath,
      dialogOpen("dialog.open(component, { 'width': '400px' });"), [3]],
    ['a width in a dialog open in the analytics transport is refused once',
      'src/app/core/services/analytics-transport.ts',
      dialogOpen("dialog.open(component, { width: '400px' });"), [3]],
    ['a named size spread into a dialog open passes', dialogSizeAppPath,
      dialogOpen("dialog.open(component, { ...dialogSize('form'), data: 1 });"), []],
    ['a width in a spec passes', 'src/app/features/about/dialog-size-fixture.component.spec.ts',
      dialogOpen("dialog.open(component, { width: '400px' });"), []],
    ['window.open with a features string passes', dialogSizeAppPath,
      ["export const w = (): unknown => window.open('/x', '_blank', 'width=400');"], []],
    ['a snack bar open with no width passes', dialogSizeAppPath,
      ["declare const bar: { open(m: string, a: string, o: object): void };",
        "export const s = (): void => bar.open('m', 'a', { duration: 3000 });"], []],
    ['a width in an object that is not an open call argument passes', dialogSizeAppPath,
      ["export const size = { width: '400px' };"], []],
  ];
  for (const [shape, filePath, lines, expected] of dialogSizeCases) {
    const linted = await fixtureEslint.lintText(`${lines.join('\n')}\n`, { filePath });
    check(shape, syntaxLines(linted), expected);
  }

  const fontSizeAppPath = 'src/app/features/about/font-size-fixture.component.ts';
  const fitTextPath = 'src/app/shared/directives/fit-text.directive.ts';
  const testingHelperPath = 'src/app/core/services/testing/font-size-fixture.ts';
  const looseTypeLine = "export const type = (t: { type: string }): string => t.type || 'expense';";
  const fontSizeCases = [
    ['a style.fontSize assignment in app code is refused once', fontSizeAppPath,
      ["export const f = (el: HTMLElement): void => { el.style.fontSize = '12px'; };"], [1]],
    ['a computed style[\'fontSize\'] assignment in app code is refused once', fontSizeAppPath,
      ["export const f = (el: HTMLElement): void => { el.style['fontSize'] = '12px'; };"], [1]],
    ['a computed style[\'font-size\'] assignment in app code is refused once', fontSizeAppPath,
      ["export const f = (style: Record<string, string>): void => { style['font-size'] = '12px'; };"], [1]],
    ['a fontSize assignment on a style held in a variable is refused once', fontSizeAppPath,
      ['export const f = (el: HTMLElement): void => {', '  const style = el.style;', "  style.fontSize = '0.75rem';", '};'], [3]],
    ['a setProperty of font-size in app code is refused once', fontSizeAppPath,
      ["export const f = (el: HTMLElement): void => el.style.setProperty('font-size', '12px');"], [1]],
    ['a style.fontSize assignment in the analytics transport is refused once',
      'src/app/core/services/analytics-transport.ts',
      ["export const f = (el: HTMLElement): void => { el.style.fontSize = '12px'; };"], [1]],
    ['a removeProperty of font-size passes', fontSizeAppPath,
      ["export const f = (el: HTMLElement): void => { el.style.removeProperty('font-size'); };"], []],
    ['a read of a computed fontSize passes', fontSizeAppPath,
      ['export const f = (el: HTMLElement): number => parseFloat(getComputedStyle(el).fontSize);'], []],
    ['a Chart.js font option and a fontSize key in an object pass', fontSizeAppPath,
      ['export const options = { plugins: { legend: { labels: { font: { size: 12 } } } }, fontSize: 12 };'], []],
    ['a renderer\'s setStyle of font-size in app code is refused once', fontSizeAppPath,
      ["export const f = (r: { setStyle(el: unknown, name: string, value: string): void }, el: HTMLElement): void => r.setStyle(el, 'font-size', '12px');"], [1]],
    ['a setStyle of fontSize, called bare, is refused once', fontSizeAppPath,
      ['declare function setStyle(el: unknown, name: string, value: string): void;', "export const f = (el: HTMLElement): void => setStyle(el, 'fontSize', '12px');"], [2]],
    ['a setStyle of another property passes', fontSizeAppPath,
      ["export const f = (r: { setStyle(el: unknown, name: string, value: string): void }, el: HTMLElement): void => r.setStyle(el, 'line-height', '1.2');"], []],
    ['a removeStyle of font-size passes', fontSizeAppPath,
      ["export const f = (r: { removeStyle(el: unknown, name: string): void }, el: HTMLElement): void => r.removeStyle(el, 'font-size');"], []],
    ['a setProperty of another property passes', fontSizeAppPath,
      ["export const f = (el: HTMLElement): void => el.style.setProperty('line-height', '1.2');"], []],
    ['FitTextDirective may write a font size all three ways, and a loose type default beside them is refused once', fitTextPath,
      [
        "export const f = (el: HTMLElement): void => { el.style.fontSize = '12px'; };",
        "export const g = (el: HTMLElement): void => el.style.setProperty('font-size', '12px');",
        "export const h = (r: { setStyle(el: unknown, name: string, value: string): void }, el: HTMLElement): void => r.setStyle(el, 'font-size', '12px');",
        looseTypeLine,
      ], [4]],
    ['a testing helper may size a probe, and a loose type default beside it is refused once', testingHelperPath,
      ["export const f = (el: HTMLElement): void => { el.style.fontSize = 'var(--text-sm)'; };", looseTypeLine], [2]],
    ['a style.fontSize assignment in a spec passes', 'src/app/features/about/font-size-fixture.component.spec.ts',
      ["export const f = (el: HTMLElement): void => { el.style.fontSize = '12px'; };"], []],
  ];
  for (const [shape, filePath, lines, expected] of fontSizeCases) {
    const linted = await fixtureEslint.lintText(`${lines.join('\n')}\n`, { filePath });
    check(shape, syntaxLines(linted), expected);
  }

  const swallowedAppPath = 'src/app/core/services/swallowed-fixture.service.ts';
  const swallowedSpecPath = 'src/app/core/services/swallowed-fixture.service.spec.ts';
  const caught = call => [
    'declare function swallowed(error: unknown, reason?: string, more?: string): void;',
    'declare function risky(): void;',
    "const WHY = 'a reason held in a constant';",
    'export function run(): string {',
    '  try {',
    '    risky();',
    '  } catch (error) {',
    `    ${call}`,
    '  }',
    '  return WHY;',
    '}',
  ];
  const swallowedCases = [
    ['a swallowed call with a reason of a few words passes', swallowedAppPath,
      caught("swallowed(error, 'a refused write costs one repeat next visit');"), []],
    ['a swallowed call with no reason is refused once', swallowedAppPath, caught('swallowed(error);'), [8]],
    ['a swallowed call with an empty reason is refused once', swallowedAppPath, caught("swallowed(error, '');"), [8]],
    ['a swallowed call with a one-word reason is refused once', swallowedAppPath,
      caught("swallowed(error, 'ignored');"), [8]],
    ['a swallowed call with a two-word reason is refused once', swallowedAppPath,
      caught("swallowed(error, 'best effort');"), [8]],
    ['a swallowed call with a reason of spaces is refused once', swallowedAppPath,
      caught("swallowed(error, '      ');"), [8]],
    ['a swallowed call with a template literal reason is refused once', swallowedAppPath,
      caught('swallowed(error, `a refused write costs one repeat`);'), [8]],
    ['a swallowed call with its reason in a constant is refused once', swallowedAppPath,
      caught('swallowed(error, WHY);'), [8]],
    ['a swallowed call with a third argument is refused once', swallowedAppPath,
      caught("swallowed(error, 'a refused write costs one repeat', 'more');"), [8]],
    ['a swallowed call with a one-word reason in a spec is refused once', swallowedSpecPath,
      caught("swallowed(error, 'ignored');"), [8]],
    ['a swallowed call with a reason of a few words in a spec passes', swallowedSpecPath,
      caught("swallowed(error, 'the probe may already be gone');"), []],
    ['a swallowed call with a one-word reason in the analytics transport is refused once',
      'src/app/core/services/analytics-transport.ts', caught("swallowed(error, 'ignored');"), [8]],
    ['a swallowed call with a one-word reason in FitTextDirective is refused once', fitTextPath,
      caught("swallowed(error, 'ignored');"), [8]],
    ['a swallowed call with a one-word reason in a testing helper is refused once', testingHelperPath,
      caught("swallowed(error, 'ignored');"), [8]],
  ];
  for (const [shape, filePath, lines, expected] of swallowedCases) {
    const linted = await fixtureEslint.lintText(`${lines.join('\n')}\n`, { filePath });
    check(shape, syntaxLines(linted), expected);
  }

  const emptyLines = lintResults =>
    lintResults.flatMap(result => result.messages).filter(m => m.ruleId === NO_EMPTY_RULE_KEY).map(m => m.line);
  const emptyCatch = ['declare function risky(): void;', 'try {', '  risky();', '} catch {', '}'];
  const noEmptyCases = [
    ['an empty catch in app code fails no-empty once', swallowedAppPath, emptyCatch, [4]],
    ['an empty catch in a spec fails no-empty once', swallowedSpecPath, emptyCatch, [4]],
    ['an empty catch in a testing helper fails no-empty once', testingHelperPath, emptyCatch, [4]],
    ['an empty catch in FitTextDirective fails no-empty once', fitTextPath, emptyCatch, [4]],
    ['an empty catch that binds its error fails no-empty once', swallowedAppPath,
      ['declare function risky(): void;', 'try {', '  risky();', '} catch (error) {', '}'], [4]],
    ['a catch that calls swallowed passes no-empty', swallowedAppPath,
      caught("swallowed(error, 'a refused write costs one repeat next visit');"), []],
    ['a promise catch given an empty arrow is not no-empty’s business', swallowedAppPath,
      ['declare function risky(): Promise<void>;', 'void risky().catch(() => {});'], []],
  ];
  for (const [shape, filePath, lines, expected] of noEmptyCases) {
    const linted = await fixtureEslint.lintText(`${lines.join('\n')}\n`, { filePath });
    check(shape, emptyLines(linted), expected);
  }

  check('a no-empty entry with the option on allows an empty catch', allowsEmptyCatch(['error', { allowEmptyCatch: true }]), true);
  check('a no-empty entry with the option off does not', allowsEmptyCatch([2, { allowEmptyCatch: false }]), false);
  check('a no-empty entry with no options does not', allowsEmptyCatch('error'), false);
  check('a missing no-empty rule resolves to null', allowsEmptyCatch(undefined), null);

  const enterCases = [
    ['a focus moved in an Enter keydown binding', '<input (keydown.enter)="next.focus()" /><button #next>n</button>', 1],
    ['a focus moved through an optional call in an Enter keydown binding',
      '<input (keydown.enter)="next?.focus()" /><button #next>n</button>', 1],
    ['a focus moved after another statement in an Enter keydown binding',
      '<input (keydown.enter)="commit(); next.focus()" /><button #next>n</button>', 1],
    ['a focus moved in an Enter keydown binding that cancels the Enter',
      '<input (keydown.enter)="$event.preventDefault(); next.focus()" /><button #next>n</button>', 0],
    ['an Enter keydown binding that calls a handler', '<input (keydown.enter)="commit($event)" />', 0],
    ['a focus moved in an Enter keyup binding', '<input (keyup.enter)="next.focus()" /><button #next>n</button>', 0],
    ['a focus moved in an Escape keydown binding', '<input (keydown.escape)="next.focus()" /><button #next>n</button>', 0],
    ['a focus moved in a click binding', '<button (click)="next.focus()">a</button><button #next>n</button>', 0],
  ];
  for (const [shape, source, expected] of enterCases) {
    const linted = await fixtureEslint.lintText(source + '\n', { filePath: templatePath });
    check(`${shape} ${expected === 0 ? 'passes' : 'fails'} the rule${expected === 0 ? '' : ' once'}`, countSyntaxMessages(linted), expected);
  }

  const importCases = [
    ['a feature component importing MatDatepickerModule', 'src/app/features/about/date-fixture.component.ts',
      "import { MatDatepickerModule } from '@angular/material/datepicker';", 1],
    ['a spec importing MatDatepickerModule', 'src/app/features/about/date-fixture.component.spec.ts',
      "import { MatDatepickerModule } from '@angular/material/datepicker';", 1],
    ['app.config.ts importing MatNativeDateModule', 'src/app/app.config.ts',
      "import { MatNativeDateModule } from '@angular/material/core';", 1],
    ['a provider service importing NativeDateModule', 'src/app/core/services/openai.service.ts',
      "import { NativeDateModule } from '@angular/material/core';", 1],
    ['an analytics owner importing NativeDateModule', 'src/app/core/services/analytics.service.ts',
      "import { NativeDateModule } from '@angular/material/core';", 1],
    ['a namespace import of the datepicker entry point', 'src/app/features/about/date-fixture.component.ts',
      "import * as dp from '@angular/material/datepicker';", 1],
    ['an import of the standalone datepicker pieces', 'src/app/features/about/date-fixture.component.ts',
      "import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';", 0],
    ['an import of the native adapter provider', 'src/app/features/about/date-fixture.component.spec.ts',
      "import { provideNativeDateAdapter } from '@angular/material/core';", 0],
    ['a feature component importing an analytics SDK path', 'src/app/features/about/analytics-fixture.component.ts',
      "import { Analytics } from '@angular/fire/analytics';", 1],
    ['a feature component importing the firebase/analytics pattern', 'src/app/features/about/analytics-fixture.component.ts',
      "import { getAnalytics } from 'firebase/analytics';", 1],
    ['a provider service importing an analytics SDK', 'src/app/core/services/gemini.service.ts',
      "import { getAnalytics } from 'firebase/analytics';", 1],
    ['an analytics owner importing its SDK', 'src/app/core/services/analytics.service.ts',
      "import { getAnalytics } from 'firebase/analytics';", 0],
    ['a feature component importing a model SDK', 'src/app/features/about/model-fixture.component.ts',
      "import OpenAI from 'openai';", 1],
    ['an analytics owner importing a model SDK', 'src/app/core/services/analytics.service.ts',
      "import OpenAI from 'openai';", 1],
    ['a provider service importing its model SDK', 'src/app/core/services/openai.service.ts',
      "import OpenAI from 'openai';", 0],
    ['the OpenRouter service importing the SDK whose request shape it speaks', 'src/app/core/services/openrouter.service.ts',
      "import OpenAI from 'openai';", 0],
  ];
  for (const [shape, filePath, source, expected] of importCases) {
    const linted = await fixtureEslint.lintText(`${source}\n`, { filePath });
    check(
      `${shape} ${expected === 0 ? 'passes' : 'fails'} the rule${expected === 0 ? '' : ' once'}`,
      countImportMessages(linted),
      expected
    );
  }

  check('a severity string resolves to its number', ruleSeverity('error'), 2);
  check('a severity in an entry with options resolves to its number', ruleSeverity(['warn', {}]), 1);
  check('a rule switched off resolves to 0', ruleSeverity(['off']), 0);
  check('a rule the config does not set resolves to no severity', ruleSeverity(undefined), null);

  const countControlFlowMessages = lintResults =>
    lintResults.flatMap(result => result.messages).filter(m => m.ruleId === CONTROL_FLOW_RULE_KEY).length;
  const controlFlowCases = [
    ['a structural *ngIf in a template', templatePath, '<span *ngIf="shown">a</span>', 1],
    ['an *ngIf on an ng-template', templatePath, '<ng-template [ngIf]="shown"><span>a</span></ng-template>', 1],
    [
      'a structural *ngIf in an inline template',
      'src/app/features/about/flow-fixture.component.ts',
      "import { Component } from '@angular/core';\n" +
        "@Component({ selector: 'app-flow-fixture', template: '<span *ngIf=\"shown\">a</span>' })\n" +
        'export class FlowFixtureComponent {\n  shown = true;\n}',
      1,
    ],
    ['an @if block in a template', templatePath, '@if (shown) {\n  <span>a</span>\n}', 0],
  ];
  for (const [shape, filePath, source, expected] of controlFlowCases) {
    const linted = await fixtureEslint.lintText(`${source}\n`, { filePath });
    check(
      `${shape} ${expected === 0 ? 'passes' : 'fails'} the control-flow ban${expected === 0 ? '' : ' once'}`,
      countControlFlowMessages(linted),
      expected
    );
  }

  let failed = 0;
  for (const result of results) {
    if (result.ok) {
      console.log(`  ok  ${result.name}`);
    } else {
      failed += 1;
      console.error(`  FAIL ${result.name}`);
      console.error(`       expected ${JSON.stringify(result.expected)}`);
      console.error(`       actual   ${JSON.stringify(result.actual)}`);
    }
  }

  if (failed > 0) {
    console.error(`\n${failed} self-test failure(s) — the checker itself is broken.`);
    process.exit(1);
  }
  console.log(`check-lint-guards self-test: ${results.length} passed`);
}

if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  await run();
}
