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
 * A focus call inside an `afterNextRender` hook outside focusWhenRendered
 * (shared/utils/focus-when-rendered.ts). Chrome and WebKit press a focused
 * button on every repeat of a held Enter, and on the keyup that ends a held
 * Space, so a hook that focuses a control hands the rest of the hold to it;
 * the helper cancels those repeats until the key is let go. The selector reads
 * the hook's own arguments, a phase object included, and spares the function
 * declared with the helper's name, so the helper needs no exemption block. A
 * focus the hook reaches through a method is not read: Upcoming Bills focuses
 * a `tabindex="-1"` row that way, which a held key cannot press. It is
 * matched on the member name `focus`, whatever it is called on, so a signal
 * or method named focus that a hook reads is refused too, and a focus moved
 * through a method of another name, such as the CDK's FocusMonitor.focusVia,
 * passes. It is appended to the app block's array and restated in the
 * analytics transport's block, which replaces that array; specs resolve
 * neither block. scripts/check-lint-guards.mjs carries its own copy of the
 * string.
 */
const RENDER_HOOK_FOCUS_SELECTOR =
  "CallExpression[callee.name='afterNextRender']" +
  ":not(FunctionDeclaration[id.name='focusWhenRendered'] *) " +
  "CallExpression[callee.property.name='focus']";
const RENDER_HOOK_FOCUS_MESSAGE =
  "Move focus after a render with focusWhenRendered " +
  "(shared/utils/focus-when-rendered.ts). A .focus() in a render hook lands " +
  "on a control that every repeat of a held Enter then presses; the helper " +
  "cancels those repeats until the key is let go.";

/**
 * A `width`, `maxWidth` or `minWidth` in the object literal a `.open(...)` call is given (#567).
 * Every dialog takes its width from a named size, `...dialogSize(name)`
 * (core/config/dialog.config.ts), whose variables hold the window's whole width on a phone, so
 * a literal at a call site is a dialog that ignores the rule. Only a property written in the
 * literal is read, which is why no constant holds one: a config in a constant, or spread in,
 * is not seen. It is appended to the app block's array and restated in the analytics
 * transport's block, which replaces that array; specs resolve neither block.
 * scripts/check-lint-guards.mjs carries its own copy of the string.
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
      "no-empty": ["error", { allowEmptyCatch: true }],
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
     * the safe side. Every selector for the app's .ts files is appended to this one array rather
     * than given a block of its own, since a second block over the same files would replace these
     * options wholesale (ADR 0038).
     */
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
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
      ],
    },
  },
  {
    files: ["src/app/core/services/analytics-transport.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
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
      ],
    },
  }
]);
