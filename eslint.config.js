// @ts-check
const eslint = require("@eslint/js");
const { defineConfig } = require("eslint/config");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

/**
 * Two SDK families are confined to the files that own them: the analytics
 * SDKs to AnalyticsService and its wiring (ADR 0003), the model SDKs to the
 * four provider services (ADRs 0005 and 0208). A third ban has no owner at
 * all: the Material date modules, which no file may import (below). Flat config
 * resolves a rule key to the LAST matching config object's options, replaced
 * wholesale — two blocks that overlap on `files` and both set
 * no-restricted-imports silently disable each other, which is how the
 * analytics ban died once (#262, ADR 0038). So each ban is declared once here,
 * and every block below restates the full set that applies to its files.
 * scripts/check-lint-guards.mjs resolves the real config per file population
 * and fails the build when a ban stops applying.
 */
const ANALYTICS_IMPORT_PATHS = [
  {
    name: "@angular/fire/analytics",
    message:
      "Use AnalyticsService. It owns the consent gate, the no-op paths and the parameter allowlist.",
  },
  {
    name: "@capacitor-firebase/analytics",
    message: "Use AnalyticsService. The native transport is selected inside it.",
  },
];
const ANALYTICS_IMPORT_PATTERNS = [
  {
    group: ["firebase/analytics", "firebase/analytics/*", "@firebase/analytics"],
    message:
      "Use AnalyticsService. It owns the consent gate, the no-op paths and the parameter allowlist.",
  },
];
/**
 * Ban method names that read from Firestore listeners (ADR 0034,
 * docs/one-shot-reads.md, #427): firstValueFrom over one of these takes the
 * listener's first emission, which under the persistent cache is whatever
 * window the session happened to browse before — a plausible-looking
 * subset, not the collection. The names are TransactionService's Observable
 * methods, FirestoreService's (subscribeToCollection,
 * subscribeToCollectionAnswers, subscribeToCollectionWithMetadata, subscribeToDocument,
 * subscribeToDocumentWithMetadata — every household listener goes through
 * one of them — and the private listener they all open), and watch — this selector flags them wherever they are
 * called, not just on those services. The names are anchored, so a longer
 * name sharing a prefix needs its own entry.
 * Every production call site now goes through a `…Once`/`…FromServer` sibling
 * that resolves once against the server; this bans the shape that read directly
 * from the listener so it cannot come back. scripts/check-lint-guards.mjs
 * re-derives the method list from TransactionService and FirestoreService
 * themselves and fails the build if the alternation falls behind either.
 */
const LISTENER_METHOD_ALTERNATION =
  "getTransactions|getTransactionById|getTransactionsInRange|getTransactionsWithReceipts|" +
  "getRecentTransactions|getExpensesInRange|getPeriodTotals|getPeriodCategoryTotals|" +
  "getTransactionDatesForMonth|getByDateRange|" +
  "subscribeToCollection|subscribeToCollectionAnswers|subscribeToCollectionWithMetadata|subscribeToDocument|subscribeToDocumentWithMetadata|listener|watch";
const FIRST_VALUE_FROM_LISTENER_MESSAGE =
  "firstValueFrom takes a listener's first emission, which the persistent " +
  "cache can answer from a stale subset (docs/one-shot-reads.md). Use the " +
  "…Once/…FromServer sibling instead.";

/**
 * The dynamic half of the analytics ban. no-restricted-imports reads import
 * declarations only, so `await import('@capacitor-firebase/analytics')`
 * passes it, and check-analytics-registry.mjs follows only relative
 * specifiers, never a package. The two bans are the same decision (ADR 0003:
 * AnalyticsService owns the consent gate, the no-op paths and the parameter
 * allowlist), so they cover the same specifiers. This one is a syntax
 * selector because that is the only rule that sees an ImportExpression, and
 * it matches by prefix, so `firebase/analytics/lite` is covered the way the
 * static ban's `firebase/analytics/*` pattern covers it.
 */
const DYNAMIC_ANALYTICS_IMPORT_SELECTOR =
  "ImportExpression[source.value=/^(@angular\\/fire\\/analytics|" +
  "@capacitor-firebase\\/analytics|@?firebase\\/analytics)/]";
const DYNAMIC_ANALYTICS_IMPORT_MESSAGE =
  "Use AnalyticsService. A dynamic import of an analytics SDK bypasses the " +
  "consent gate exactly as a static one does; NativeAnalyticsTransport is the " +
  "one file that may load it, and it takes the loader as an injected seam.";

/**
 * A spec that listens for a rejection nobody caught on window hears nothing
 * under zone.js (docs/testing.md). Angular-compiled code runs on
 * ZoneAwarePromise, which reports an unhandled rejection through the zone's
 * own hook and never dispatches the DOM event; so such a spec passes
 * vacuously, or never reaches its assertion. Both selectors name the event
 * itself: the first reads any string literal equal to an event name (an
 * addEventListener / removeEventListener / fromEvent argument, or a constant
 * holding it), the second the `on…` handler properties.
 */
const REJECTION_EVENT_LITERAL_SELECTOR =
  "Literal[value=/^(unhandledrejection|rejectionhandled)$/]";
const REJECTION_EVENT_HANDLER_SELECTOR =
  "MemberExpression[property.name=/^on(unhandledrejection|rejectionhandled)$/]";
const REJECTION_LISTENER_MESSAGE =
  "zone.js never lets window hear a rejection nobody caught in Angular-compiled " +
  "code (a ZoneAwarePromise): it goes to console.error, or to NgZone.onError for " +
  "code created inside the Angular zone. Spy on the console or subscribe to " +
  "NgZone.onError (docs/testing.md).";

/**
 * A transaction type read loosely: `x.type || 'expense'`, or the same with a
 * cast in front of the member. The right-hand default is the tell. It reads as
 * "expense unless told otherwise", but it keeps whatever truthy value the left
 * side holds, so a model that answered "Income", "refund" or "credit", or a
 * hand-edited file that did, goes on as that string: a row typed by a word no
 * category can sit under, and no gate asking about it (ADR 0162). Five sites
 * read a type this way until readTransactionType replaced them. The left side
 * is matched on its member name, so `transaction?.type || 'expense'` (an
 * optional chain, the transaction form's own seed) and `x.type ?? 'expense'`
 * (a test-data default) stay legal: neither is reading an answer off a model
 * or a file. scripts/check-lint-guards.mjs carries its own copy of the string.
 */
const LOOSE_TYPE_DEFAULT_SELECTOR =
  "LogicalExpression[operator='||'][right.value=/^(expense|income)$/]" +
  ":matches([left.type='MemberExpression'][left.property.name='type'], " +
  "[left.type='MemberExpression'][left.property.value='type'], " +
  "[left.type='TSAsExpression'][left.expression.property.name='type'], " +
  "[left.type='TSAsExpression'][left.expression.property.value='type'])";
const LOOSE_TYPE_DEFAULT_MESSAGE =
  "Read a model's or a file's type with readTransactionType " +
  "(core/utils/receipt-extraction.utils.ts). `|| 'expense'` keeps any truthy " +
  "answer as the type, \"Income\" and \"refund\" included; the reader files exactly " +
  "\"income\" as income and everything else as an expense (ADR 0162).";

/**
 * A focus moved inside a render hook outside focusWhenRendered
 * (shared/utils/focus-when-rendered.ts). Chrome and WebKit press a focused
 * button on every repeat of a held Enter, and on the keyup that ends a held
 * Space, so a hook that focuses a control hands the rest of the hold to it;
 * the helper cancels those repeats until the key is let go. A render hook is
 * a call of `afterNextRender`, `afterEveryRender` or `afterRenderEffect`, by
 * its bare name or off a namespace (`core.afterNextRender(…)`); they are the
 * three this Angular exports. The selector reads the hook's own arguments, a
 * phase object included, and spares the function declared with the helper's
 * name, so the helper needs no exemption block. Inside the hook it reads a
 * member named `focus` or `focusVia`, plain or computed (`el['focus']`), in
 * the three places that use one as a function: called, an optional call
 * included; with `.call`, `.apply` or `.bind` taken off it; and handed on as
 * an argument (`afterNextRender(el.focus)`, `.then(el.focus)`). A signal or a
 * method named focus that a hook calls is refused too. A member that is only
 * read through is not: components hold their focus context in a field named
 * `focus`, and a hook reads `this.focus.injector` and `this.focus.host` off
 * it. The context handed to focusWhenRendered as an argument is spared by
 * name; handed to any other function inside a hook, it is refused. A focus
 * the hook reaches through a method is not read: Upcoming Bills focuses a
 * `tabindex="-1"` row that way, which a held key cannot press. Nor is a
 * function held in a variable and passed by its name, a hook imported under
 * another name, or a focus moved by a method called something else
 * (`setActiveItem`, `focusInitialElement`). The selector is in the app's
 * shared list, so every block that restates the list carries it; specs
 * resolve none of them.
 * scripts/check-lint-guards.mjs carries its own copy of the string.
 */
const RENDER_HOOK_FOCUS_SELECTOR =
  "CallExpression:matches([callee.name=/^(afterNextRender|afterEveryRender|afterRenderEffect)$/], " +
  "[callee.property.name=/^(afterNextRender|afterEveryRender|afterRenderEffect)$/])" +
  ":not(FunctionDeclaration[id.name='focusWhenRendered'] *) " +
  "MemberExpression:matches([property.name=/^(focus|focusVia)$/], [property.value=/^(focus|focusVia)$/])" +
  ":matches(CallExpression > .callee, MemberExpression[property.name=/^(call|apply|bind)$/] > .object, " +
  "CallExpression:not([callee.name='focusWhenRendered']) > .arguments)";
const RENDER_HOOK_FOCUS_MESSAGE =
  "Move focus after a render with focusWhenRendered " +
  "(shared/utils/focus-when-rendered.ts). A focus moved in a render hook lands " +
  "on a control that every repeat of a held Enter then presses; the helper " +
  "cancels those repeats until the key is let go.";

/**
 * A font size written from TypeScript (#671): an assignment to a member named
 * `fontSize`, plain or computed, a `setProperty('font-size', …)`, and a
 * `setStyle(el, 'font-size', …)` or `setStyle(el, 'fontSize', …)`, on a
 * renderer or called bare. Settings'
 * text size scales the root, and every size in a stylesheet or a template is
 * held to `rem` and `em` by font-size:check, which reads no TypeScript; a
 * size set from code is a size that gate never sees. The assignment is matched
 * on the member's name, whatever it is written on, so a style object held in a
 * variable (`const s = el.style; s.fontSize = …`) is read too.
 * FitTextDirective is the one writer in the app's own code (ADR 0241), and the
 * helpers under core/services/testing build probes that only specs run; each
 * has a block below that restates the list without these three. Not read: a
 * `font` shorthand (`style.font`, a canvas context's `font`), `cssText`,
 * `setAttribute('style', …)`, `Object.assign(el.style, { fontSize })`, a
 * `setStyle` whose property name is not a string literal, a `setStyle`
 * reached by a computed name (`renderer['setStyle'](…)`), and a Chart.js
 * option object (`font: { size: 12 }`), which is no style at all.
 * scripts/check-lint-guards.mjs carries its own copies of the strings.
 */
const FONT_SIZE_ASSIGNMENT_SELECTOR =
  "AssignmentExpression > MemberExpression.left" +
  ":matches([property.name='fontSize'], [property.value=/^(fontSize|font-size)$/])";
const FONT_SIZE_SET_PROPERTY_SELECTOR =
  "CallExpression[callee.property.name='setProperty'][arguments.0.value='font-size']";
const FONT_SIZE_SET_STYLE_SELECTOR =
  "CallExpression:matches([callee.property.name='setStyle'], [callee.name='setStyle'])" +
  "[arguments.1.value=/^(fontSize|font-size)$/]";
const FONT_SIZE_WRITE_MESSAGE =
  "Set a font size in a stylesheet, in rem or em, where font-size:check reads it. " +
  "A size written from TypeScript does not follow Settings' text size unless the code " +
  "does the arithmetic itself; FitTextDirective is the one place that does (ADR 0241).";

/**
 * A call of `swallowed` (core/utils/swallowed.utils.ts) that does not say why
 * (#621). `no-empty` refuses an empty `catch`, so a `catch` that drops a
 * failure calls the helper, and this refuses the call unless it has exactly
 * two arguments and the second is a string literal of at least three words:
 * no reason, an empty one, one word such as "ignored", a template literal and
 * a reason held in a constant all fail. It applies to specs as well as to the
 * app, since `no-empty` does. What the words say is not read.
 * scripts/check-lint-guards.mjs carries its own copy of the string.
 */
const SWALLOWED_REASON_SELECTOR =
  "CallExpression[callee.name='swallowed']" +
  ":not([arguments.length=2][arguments.1.type='Literal'][arguments.1.value=/\\S\\s+\\S+\\s+\\S/])";
const SWALLOWED_REASON_MESSAGE =
  "Give swallowed(error, '…') the reason as a string literal of a few words: what is lost " +
  "and why that is acceptable here. An empty catch says nothing to the next reader " +
  "(core/utils/swallowed.utils.ts).";

/**
 * A focus moved in a template's Enter `keydown` binding with the Enter left
 * as it was (ADR 0201): `(keydown.enter)="next.focus()"`. A button presses
 * itself on the keypress that follows Enter's keydown to whatever holds focus
 * by then, so the landing is pressed by the press that moved focus to it. A
 * binding that also calls `preventDefault()` passes: cancelling the keydown
 * is the repair the review card's editors and the filters' save box took.
 * Only the binding's own expression is read. A handler method that hands
 * focus on (`(keydown.enter)="commit($event)"`) is in another file, and
 * whether it cancels the Enter is a fact about its body and the methods it
 * calls, which no selector joins to the binding.
 * scripts/check-lint-guards.mjs carries its own copy of the string.
 */
const ENTER_KEYDOWN_FOCUS_SELECTOR =
  'BoundEvent[name="keydown.enter"]:has(:matches(Call, SafeCall)[receiver.name="focus"])' +
  ':not(:has(:matches(Call, SafeCall)[receiver.name="preventDefault"]))';
const ENTER_KEYDOWN_FOCUS_MESSAGE =
  "Cancel the Enter ($event.preventDefault()) before moving focus on its keydown. The " +
  "keypress that follows presses whatever holds focus by then, so the landing is pressed " +
  "by the press that moved focus to it (ADR 0201).";

/**
 * A `width`, `maxWidth` or `minWidth` in the object literal a `.open(...)` call is given (#567).
 * Every dialog takes its width from a named size, `...dialogSize(name)`
 * (core/config/dialog.config.ts), whose variables hold the window's whole width on a phone, so
 * a literal at a call site is a dialog that ignores the rule. Only a property written in the
 * literal is read, which is why no constant holds one: a config in a constant, or spread in,
 * is not seen. It is in the app's shared list, so every block that restates the list carries
 * it; specs resolve none of them. scripts/check-lint-guards.mjs carries its own copy of the
 * string.
 */
const DIALOG_OPEN_SIZE_SELECTOR =
  "CallExpression[callee.property.name='open'] > ObjectExpression.arguments > " +
  "Property:matches([key.name=/^(width|maxWidth|minWidth)$/], [key.value=/^(width|maxWidth|minWidth)$/])";
const DIALOG_OPEN_SIZE_MESSAGE =
  "Name a size with ...dialogSize('compact' | 'form' | 'roomy' | 'wide' | 'viewer') " +
  "(core/config/dialog.config.ts), or take the default, and pass no width, maxWidth or minWidth. " +
  "On a phone every dialog is the window's width, and from 600px up it keeps its own cap and a " +
  "16px gutter, both set by one stylesheet (#567).";

const MODEL_IMPORT_PATHS = [
  {
    name: "@google/generative-ai",
    message:
      "Use CloudLLMProviderService. Prompts live in src/app/core/prompts and are parity-checked across providers.",
  },
  {
    name: "openai",
    message:
      "Use CloudLLMProviderService. Prompts live in src/app/core/prompts and are parity-checked across providers.",
  },
  {
    name: "@anthropic-ai/sdk",
    message:
      "Use CloudLLMProviderService. Prompts live in src/app/core/prompts and are parity-checked across providers.",
  },
];

/**
 * The Material date modules, for every file under src/app, specs included.
 * Each one provides again, in the injector of whatever imports it, something
 * the app already provides once at the root: MatDatepickerModule its own
 * MatDatepickerIntl (the calendar's English labels), MatNativeDateModule the
 * native date adapter and Material's default formats, NativeDateModule the
 * native adapter alone. A page that imports any of them shadows the app's one
 * adapter (which reads the reader's language and date format) and the app's
 * one set of labels, and its calendar answers in the browser's locale again
 * (#500). The pickers import the standalone pieces instead (MatDatepicker,
 * MatDatepickerInput, MatDatepickerToggle), which provide nothing; a spec that
 * renders one provides an adapter itself, provideNativeDateAdapter() or
 * provideAppDatepickerForTests when it asserts date text. Only the module
 * names are banned: the rest of both entry points stays importable.
 * scripts/check-lint-guards.mjs keys each of these paths with its importNames,
 * so a name dropped from a list is a diff, not a quietly narrower ban.
 */
const DATE_MODULE_IMPORT_PATHS = [
  {
    name: "@angular/material/datepicker",
    importNames: ["MatDatepickerModule"],
    message:
      "Import MatDatepicker, MatDatepickerInput and MatDatepickerToggle instead. The module provides its own calendar labels, so this page would not use the app's.",
  },
  {
    name: "@angular/material/core",
    importNames: ["MatNativeDateModule", "NativeDateModule"],
    message:
      "The app provides its one date adapter at the root (provideAppDatepicker). A spec that renders a picker uses provideNativeDateAdapter(), or provideAppDatepickerForTests when it asserts date text.",
  },
];

/**
 * Every syntax selector the app's own .ts files are held to, in one list. Flat
 * config gives a file the LAST matching block's options for a rule key, whole,
 * so a block that exempts some files from one selector must restate all the
 * others; each such block below takes this list less the selectors it names,
 * and scripts/check-lint-guards.mjs asserts, from plain strings of its own,
 * what each population resolves to in both directions.
 */
const APP_SYNTAX_RESTRICTIONS = [
  {
    selector:
      "CallExpression[callee.name='firstValueFrom'] > CallExpression.arguments:first-child" +
      `[callee.property.name=/^(${LISTENER_METHOD_ALTERNATION})$/]`,
    message: FIRST_VALUE_FROM_LISTENER_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.name='firstValueFrom'] > CallExpression.arguments:first-child" +
      "[callee.property.name='pipe']" +
      `[callee.object.callee.property.name=/^(${LISTENER_METHOD_ALTERNATION})$/]`,
    message: FIRST_VALUE_FROM_LISTENER_MESSAGE,
  },
  {
    selector: DYNAMIC_ANALYTICS_IMPORT_SELECTOR,
    message: DYNAMIC_ANALYTICS_IMPORT_MESSAGE,
  },
  {
    selector: LOOSE_TYPE_DEFAULT_SELECTOR,
    message: LOOSE_TYPE_DEFAULT_MESSAGE,
  },
  {
    selector: RENDER_HOOK_FOCUS_SELECTOR,
    message: RENDER_HOOK_FOCUS_MESSAGE,
  },
  {
    selector: DIALOG_OPEN_SIZE_SELECTOR,
    message: DIALOG_OPEN_SIZE_MESSAGE,
  },
  {
    selector: FONT_SIZE_ASSIGNMENT_SELECTOR,
    message: FONT_SIZE_WRITE_MESSAGE,
  },
  {
    selector: FONT_SIZE_SET_PROPERTY_SELECTOR,
    message: FONT_SIZE_WRITE_MESSAGE,
  },
  {
    selector: FONT_SIZE_SET_STYLE_SELECTOR,
    message: FONT_SIZE_WRITE_MESSAGE,
  },
  {
    selector: SWALLOWED_REASON_SELECTOR,
    message: SWALLOWED_REASON_MESSAGE,
  },
];

/** The app's list less the selectors named: what an exempting block restates. */
const appSyntaxWithout = (...selectors) =>
  APP_SYNTAX_RESTRICTIONS.filter(restriction => !selectors.includes(restriction.selector));

module.exports = defineConfig([
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
      "@angular-eslint/prefer-on-push-component-change-detection": "error",
      /**
       * An empty `catch` fails with every other empty block (#621). A `catch` that drops a failure
       * on purpose calls swallowed(error, 'why') (core/utils/swallowed.utils.ts), and the syntax
       * rule below refuses the call without its reason. The option is written out, though false is
       * its default, so that scripts/check-lint-guards.mjs has a stated value to hold.
       */
      "no-empty": ["error", { allowEmptyCatch: false }],
    },
  },
  {
    files: ["src/app/**/*.ts"],
    /**
     * Specs are left out because a spec that spies on the console names it, and the
     * core/services/testing helpers because they wrap the console and print through it on
     * purpose (silence-firebase-warnings.ts, page-guard.ts).
     */
    ignores: ["**/*.spec.ts", "src/app/core/services/testing/**"],
    rules: {
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
  {
    files: ["src/app/**/*.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [...ANALYTICS_IMPORT_PATHS, ...MODEL_IMPORT_PATHS, ...DATE_MODULE_IMPORT_PATHS],
          patterns: [...ANALYTICS_IMPORT_PATTERNS],
        },
      ],
    },
  },
  {
    /**
     * The analytics owners with their own specs: analytics-transport.spec.ts and app.config.spec.ts
     * import an analytics SDK to assert the wiring.
     */
    files: [
      "src/app/core/services/analytics*.ts",
      "src/app/core/config/analytics*.ts",
      "src/app/app.config*.ts",
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { paths: [...MODEL_IMPORT_PATHS, ...DATE_MODULE_IMPORT_PATHS] },
      ],
    },
  },
  {
    /**
     * The four provider services with their own specs: the OpenAI, Claude and OpenRouter specs
     * import their SDK's types for the fake client's answers. OpenRouter speaks the OpenAI request
     * shape, so its service is the second owner of the openai package (ADR 0208).
     */
    files: [
      "src/app/core/services/gemini.service*.ts",
      "src/app/core/services/openai.service*.ts",
      "src/app/core/services/claude.service*.ts",
      "src/app/core/services/openrouter.service*.ts",
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [...ANALYTICS_IMPORT_PATHS, ...DATE_MODULE_IMPORT_PATHS],
          patterns: [...ANALYTICS_IMPORT_PATTERNS],
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.ts"],
    /**
     * Specs are left out: a fixture double that calls a listener method by its name reads no
     * cache, and a spec cannot send an event, so a dynamic analytics ban that misses specs errs on
     * the safe side. Every selector for the app's .ts files is in the one list this block takes
     * whole rather than given a block of its own, since a second block over the same files would
     * replace these options wholesale (ADR 0038).
     */
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...APP_SYNTAX_RESTRICTIONS],
    },
  },
  {
    /**
     * The analytics transport's constructor default is the dynamic import of its SDK, kept out of
     * the initial bundle; it is the one file that may write it.
     */
    files: ["src/app/core/services/analytics-transport.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...appSyntaxWithout(DYNAMIC_ANALYTICS_IMPORT_SELECTOR)],
    },
  },
  {
    /**
     * FitTextDirective is the one place in the app's own code that fits text to its box: it
     * writes a font size in px, floored at 12px, that it measured against the size the stylesheet
     * gave, and takes the write back when the box changes (ADR 0241).
     */
    files: ["src/app/shared/directives/fit-text.directive.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...appSyntaxWithout(FONT_SIZE_ASSIGNMENT_SELECTOR, FONT_SIZE_SET_PROPERTY_SELECTOR, FONT_SIZE_SET_STYLE_SELECTOR),
      ],
    },
  },
  {
    /**
     * The helpers under core/services/testing are compiled into specs alone. One builds a probe
     * and gives it a size token to read what the token computes to (icon-box.ts), which is a
     * measurement and no size any reader is shown.
     */
    files: ["src/app/core/services/testing/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...appSyntaxWithout(FONT_SIZE_ASSIGNMENT_SELECTOR, FONT_SIZE_SET_PROPERTY_SELECTOR, FONT_SIZE_SET_STYLE_SELECTOR),
      ],
    },
  },
  {
    files: ["src/app/**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: REJECTION_EVENT_LITERAL_SELECTOR,
          message: REJECTION_LISTENER_MESSAGE,
        },
        {
          selector: REJECTION_EVENT_HANDLER_SELECTOR,
          message: REJECTION_LISTENER_MESSAGE,
        },
        {
          selector: SWALLOWED_REASON_SELECTOR,
          message: SWALLOWED_REASON_MESSAGE,
        },
      ],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    rules: {
      /**
       * The track pattern allows the whitespace the template parser keeps after the expression in
       * `trackBy.source`, and it reads source text, so `f['name']` and a track function pass unseen.
       * A sort header that the structural `*matHeaderCellDef` sits on still matches, because the
       * Template node wrapping it holds only hoisted copies of the attributes.
       */
      "no-restricted-syntax": [
        "error",
        {
          selector: 'BindingPipe[name="date"]',
          message:
            "Use | localeDate. Angular's date pipe formats against the build's LOCALE_ID, " +
            "so it ignores the language the account chose (ADR 0058).",
        },
        {
          selector: 'BindingPipe[name="number"]',
          message:
            "Use | localeNumber. Angular's number pipe groups digits against the build's " +
            "LOCALE_ID, so it ignores the language the account chose (ADR 0058).",
        },
        {
          selector: 'BindingPipe[name="currency"]',
          message:
            "Use | localeCurrency:<code>. Angular's currency pipe formats against the build's " +
            "LOCALE_ID, so it ignores the language the account chose (ADR 0058).",
        },
        {
          selector:
            'Element:has(> TextAttribute[name="mat-sort-header"], > BoundAttribute[name="mat-sort-header"])' +
            ':not(:has(> BoundAttribute[name="sortActionDescription"]))',
          message:
            "Bind [sortActionDescription]=\"'transactions.sortBy' | translate\". Material describes " +
            "a sortable header as the English word \"Sort\" otherwise, and a static " +
            "sortActionDescription=\"…\" is one language for every reader.",
        },
        {
          selector: "ForLoopBlock[trackBy.source=/\\.(name|preview)\\s*$/]",
          message:
            "Track the item itself or its id, not its name or its preview. Two files can share a " +
            "name (two iOS captures are both image.jpg; ADR 0186), two picks of one picture share " +
            "a preview read from its bytes (ADR 0187), and a list keyed by either hands one row " +
            "and its preview to the other.",
        },
        {
          selector: ENTER_KEYDOWN_FOCUS_SELECTOR,
          message: ENTER_KEYDOWN_FOCUS_MESSAGE,
        },
      ],
    },
  }
]);
