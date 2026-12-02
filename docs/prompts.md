# Prompts

Every prompt the app sends to a language model lives in `src/app/core/prompts/`, is rendered through `renderPrompt(id, input)`, and is listed in the table below. `npm run prompts:check` fails the build when the table, the registry and the provider call sites disagree.

## Why a registry

The app talks to four providers — Gemini, OpenAI, Claude and OpenRouter — through `CloudLLMProviderService`. Each of the first three provider services used to carry its own copy of every prompt; OpenRouter arrived after the registry ([ADR 0208](ADR/0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md)) and never had one. Nothing compared the copies, and they had already drifted:

| Drift | Effect |
|---|---|
| Only Gemini's receipt prompt asked for `receiptCount` | With OpenAI or Claude configured, the multi-receipt review flow in `transaction-form.component.ts` could never trigger — the field it reads was never requested. |
| Only Gemini's narrative prompt carried the language instruction | OpenAI and Claude described spending patterns in English regardless of the app's locale. |
| The spending summary opened with two different sentences | Gemini was asked for "structured AI Insights" with every heading on its own `## ` line; the other two were asked for "a brief, helpful spending summary" with headings merely "in the same language". The renderer needs the headings, and sets them under the card's title ([below](#the-headings-a-prose-answer-writes)). |
| Claude's advice prompt was missing its closing instruction | Claude could prefix advice with preamble the other two were told to suppress. |
| Gemini's CSV prompt was a compressed rewrite | It named the nine target fields without saying what any of them meant. |
| Generation settings were written per call site per provider | Gemini categorized at `temperature: 0.05`; OpenAI and Claude sent no temperature at all. |

Temperature, token budget and the expected response kind are now properties of the prompt, because that is what they are — properties of the task, not of the provider.

Where they *land* is a separate question, and only a transport can answer it. The token budget and the response kind reach all four providers. Temperature reaches every Gemini and Gemma model and every model in the OpenRouter list, whose records all list the parameter, and a Claude model only once it is flagged `acceptsSampling`, because the SDK says models released after Claude Opus 4.6 do not support setting it and any value but 1.0 is rejected with a 400. It reaches no OpenAI model, whatever the flag says: the OpenAI transport sends none and never reads the flag, so reaching one takes the transport changing as well as a flag (`openai.service.ts`). The vendor documents one only on GPT-5.4 at reasoning effort `none`, and no OpenAI id is flagged until a keyed run of the model probe with `--sampling force`, made by hand, shows it takes one. The declared value stays required — `acceptsSampling` in `core/config/ai-models.ts` records each model's answer, and `check-prompts.mjs` holds every provider to reading the field or naming an exemption. [ADR 0043](ADR/0043-a-declared-setting-reaches-every-transport-that-accepts-it.md) records why that is a limit of the transports rather than a gap in the registry, and [ADR 0177](ADR/0177-the-catalog-dates-its-vendors-and-adds-only-what-is-no-worse-than-the-default.md) why the OpenAI reason changed.

## Writing a prompt

Prompts take **pre-rendered strings and nothing else** — never a `Category[]`, a `Transaction[]`, or an injected service. Callers run the formatting helpers they already own (`buildCategoryPromptCatalog`, `CurrencyService.formatAmount`, `RagContextService`) and pass the result in. That keeps `src/app/core/prompts/` free of Angular DI, lets the registry spec run without TestBed, and means no raw user record reaches the prompt layer.

A prompt declares its inputs by typing its render function; `PromptInput<K>` is derived from that signature, so a missing field is a compile error at the call site rather than a blank in the rendered text.

```ts
const rendered = renderPrompt('categorizeTransactions', {
  categoryCatalog: buildCategoryPromptCatalog(categories, translate),
  rows: transactions.map((t, i) => ({ index: i, description: t.description, amount: t.amount })),
});
```

Most prompts are rendered once, in `CloudLLMProviderBase` (`core/services/cloud-llm-provider.base.ts`), which every provider service extends. What each provider still owns is its transport: `sendText` and `sendVision`, and the `renderedText` strategy behind them. Gemini prepends the JSON-only preamble when `expects === 'json'`, doubles the token budget for Gemma's verbose drafting, and carries the declared temperature in `generationConfig`; OpenAI flattens `system` into the input and sends no sampling parameter at all; Claude hoists `system` to its top-level parameter and sends the temperature only on models that still accept one; OpenRouter, on Chat Completions, sends `system` as a system message ahead of the user's, the budget as `max_tokens`, and the temperature for every model in its list. Nobody writes "return ONLY valid JSON" for Gemini's benefit again — they set `expects: 'json'`, on the render and on the prompt's registry entry. The entry's copy is a literal the type system can read, and a registry spec holds it equal to the render's. `ProsePromptId` is every id whose entry does not expect JSON, and Gemini's prose clean-ups are a table keyed by it, so a new prose prompt does not compile until the Gemini transport says what happens to its answer, even when that is nothing. The cancellation signal travels the same way for all four: the base's `requestOptions` builds the options argument each SDK call takes. ADR 0025 records why the variation lives there and nowhere else, and [ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md) why the table and the options moved.

A call site in the base reaches all four providers by construction, so `npm run prompts:check` counts it as all four. It also fails on the two ways that can go wrong: a prompt rendered in the base *and* in a provider file, where one of the two must be drift, and a single-provider exemption claimed by a prompt the base renders.

### Do not enumerate what the model already knows

A prompt must not carry a hand-written list of currencies, countries, languages or scripts. `npm run prompts:check` fails on one.

The receipt prompts used to name their own currencies — three shortlists, in three prompts, no two the same and none matching the app's catalog. A model reading a receipt in a currency nobody had typed out was being steered towards one that had been, and the failure was invisible: an amount in the wrong currency looks exactly like an amount in the right one. The worked examples had the same problem in a quieter form, all being in one language.

Ask for the shape of the answer, validate the answer on the way back:

```ts
// in the prompt
'ISO 4217 code for the money on this receipt … use "" when you genuinely cannot tell'

// in the provider adapter
currency: readCurrencyCode(parsed.currency),   // '' unless the ISO table knows it
```

`readCurrencyCode` (`core/utils/receipt-extraction.utils.ts`) checks against `Intl.supportedValuesOf('currency')`, so neither the prompt nor the validator keeps a list. Empty is deliberate: the caller substitutes the account's own base currency, which is a better answer than any constant the prompt layer could name.

The country works the same way. `COUNTRY_FIELD` asks for an ISO 3166-1 alpha-2 code concluded from what the receipt prints, and `readCountryCode` checks it against `Intl.DisplayNames` with `fallback: 'none'`, so neither side keeps a list. The vocabulary scan in `check-prompts.mjs` would not catch a run of two-letter codes — `prompt-registry.spec.ts` pins that no prompt carries one. A prompt or a Swift `@Guide` that started naming countries would pass the check and fail the rule; review is the other guard, and [ADR 0064](ADR/0064-the-country-comes-off-the-paper-before-the-phone.md) records why the list is forbidden.

The same rule applies to examples. Demonstrate the *shape* with placeholders (`"<item name as printed>"`) rather than a real receipt in one language, and say explicitly that the receipt's own script must be reproduced.

`translateNote` is where that rule bites hardest, because the obvious prompt names the languages it can translate into — and that list would be a ceiling on the app's own locales, extended by hand every time one was added. It names none: the target language arrives as the same `languageInstruction` sentence every user-facing prompt already carries, and the source language comes back from the model as a name rather than a tag, written in the target language because it is shown to whoever is reading the translation. The prompt asks for a reproduction rather than a rendition — every line, in order, nothing summarised, merged, omitted or added, with numbers, currency symbols, dates and codes left exactly as written — because a note is a list of lines and a model left to its own judgement writes the gist of it, which reads well and loses the third item. The answer is JSON (`{"translation", "sourceLanguage"}`) for the same reason: prose would have to be told where the note ends and the commentary begins. Nothing is written back to the transaction; the translation is a view of a note, not a second copy of it.

`translateReceiptImage` is its vision twin, and it inherits every one of those rules — no language list, the same `languageInstruction`, the same reproduction-not-rendition instruction, the same `{"translation", "sourceLanguage"}` answer read by the same mapper in the base. What it does not carry is any text at all: like every receipt prompt it takes no image, because the photo travels on the vision transport that attaches it, and the prompt is only the instruction that goes along with one. So it asks for a **transcription** rather than a translation of something already extracted — every line printed on the receipt, in the order it is printed, each translated, with amounts, dates and codes copied out exactly as printed. That distinction is the whole prompt: a model handed a receipt and told to translate it writes a summary of a shopping trip, which reads well and is not a receipt. Nothing is written back here either — the answer lives in the viewer and in a session cache, and the stored image is never touched ([translation-lens.md](translation-lens.md)).

A list the user owns is not a list in source. `suggestTags` asks the model to tag a row using only the tags this account already uses, and that vocabulary is rendered at request time — from the last six months of transactions and from tag memory, one `- tag` per line — so `categorization.prompts.ts` names no tag at all and no build ships an opinion about what people tag things with. The answer is filtered back down to the same list by `applyTagSuggestions`, so an invented, translated or respelled tag is dropped rather than created. An account with no tags gets no request: there is nothing to choose from, and a prompt that had to supply the candidates itself would be exactly the hand-written list this rule forbids.

### Do not ask the model for a verdict the app makes

A prompt asks for what the paper says, not for a conclusion the app draws for itself. `multiImageReceipts` asked, from the registry's first version, whether each item had been merged across photos; the model's `wasMerged` was copied onto the row and counted on the confirm card beside consolidation's own verdict, so a lone item the model called merged was counted as one. The field is gone from the prompt, the shared base writes `false` whatever an answer says, and only consolidation and the review card's merge set the mark ([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)). `prompt-registry.spec.ts` pins that the prompt no longer names it.

Which way the money moved is what the paper says, so every receipt prompt asks for it: `type`, in one shared fragment, `RECEIPT_TYPE_FIELD` — *"income" for credits/refunds — money given back to the customer — "expense" for purchases/debits, whatever the payment method is called*. The clarifier is there because receipts print the payment method as *CREDIT* or *クレジット*, and the bare word would file a card purchase as income. The amount stays a positive figure in every prompt, and `type` says the direction; the app reads the answer strictly (`readTransactionType`: exactly `income`, or an expense) and never from a sign. What the app keeps for itself is the verdict built from the answers: a multi-photo receipt's type is its lines' net, decided by consolidation, and the grade a refund carries for review is the app's policy, not a confidence the model reports ([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)). `statementTransactions` keeps its own credits-and-deposits wording: a deposit on a statement is not a refund.

### Registered in TypeScript, not JSON

The check needs prompt *ids* and call sites, which a regex finds in `.ts` just as well. Meanwhile a prompt in JSON is a `\n`-escaped single line whose diff is unreadable, and prompt wording is exactly the thing a reviewer most needs to see change. The analytics taxonomy, once JSON so that its check could read the values with `JSON.parse`, is a typed object in `analytics-events.ts` now too (#554): its check transpiles the file and loads the object, and the compiler holds each value.

## The registry

<!-- prompt-registry:start -->

| Prompt | Feature | Providers | Since | Purpose |
|---|---|---|---|---|
| `receiptParse` | receiptScanning | claude, gemini, openai, openrouter | 1.17.93 | One receipt photo → one transaction, with `receiptCount` so several receipts in one photo are noticed, and `type`, whether it was a purchase or a refund; reports the issuing country as an alpha-2 code |
| `receiptSummary` | receiptScanning | gemini | 1.17.93 | One receipt photo → one summary row carrying the full receipt body as notes, and `type`, whether it was a purchase or a refund; reports the issuing country as an alpha-2 code |
| `receiptItems` | receiptScanning | gemini | 1.17.93 | One receipt photo → one row per item, each typed as a purchase or a refund, plus the receipt's printed total; reports the issuing country as an alpha-2 code |
| `statementTransactions` | receiptScanning | claude, gemini, openai, openrouter | 1.17.93 | A statement or multi-row document image → one row per line item; reports the issuing country as an alpha-2 code |
| `multiImageReceipts` | receiptScanning | claude, gemini, openai, openrouter | 1.17.93 | Several photos at once, grouped by `receiptId` and deduplicated across overlapping edges, each line typed as a purchase or a refund, one printed total per group; reports the issuing country as an alpha-2 code. The only prompt whose `maxOutputTokens` is computed rather than fixed — the answer grows with the photo count, so the budget does too (ADR 0066) |
| `categorizeTransactions` | categorization | claude, gemini, openai, openrouter | 1.17.93 | Assign a catalog category and a confidence to each extracted row; sent in chunks of 25 rows so every answer fits the declared 800-token budget |
| `categorySuggestion` | categorization | claude, gemini, openai, openrouter | 1.17.93 | Single-description category lookup outside the import flow |
| `csvMapping` | categorization | claude, gemini, openai, openrouter | 1.17.93 | Map a bank export's columns onto the transaction fields |
| `suggestTags` | categorization | claude, gemini, openai, openrouter | 1.26.138 | Tag each extracted row from the account's own tag vocabulary, sent in chunks of 25; an answer outside the vocabulary is dropped |
| `spendingSummary` | insights | claude, gemini, openai, openrouter | 1.17.93 | The dashboard's period insights, in fixed `## ` sections |
| `patternNarrative` | insights | claude, gemini, openai, openrouter | 1.17.93 | Describe already-detected spending patterns in prose, without recalculating |
| `financialAdvice` | insights | claude, gemini, openai, openrouter | 1.17.93 | Two or three sentences of advice over the period totals |
| `searchQuery` | search | claude, gemini, openai, openrouter | 1.17.93 | A natural-language question → a structured filter or aggregate command |
| `translateNote` | translation | claude, gemini, openai, openrouter | 26.9.152 | A stored note → the same note in the app's language, line for line, plus the language it was written in |
| `translateReceiptImage` | translation | claude, gemini, openai, openrouter | 26.9.160 | A receipt photo → the same receipt in the app's language, line for line, plus the language it was printed in |

<!-- prompt-registry:end -->

`Since` dates the prompt id, not its wording: a prompt whose text changes keeps the version it was registered in, as the four receipt prompts did when their wording for `type` arrived or changed.

### The headings a prose answer writes

`spendingSummary` asks for its sections on `## ` lines, and `patternNarrative` may write a `#` of its own. The prompt keeps its `## `; where the headings land is the renderer's business, not the prompt's. `AiSummaryComponent` and `InsightNarrativeComponent` pass the final HTML of either render path, `markdownToHtml`'s or the sanitiser's, through `holdHeadingsUnder(html, 2)` in `core/utils/markdown.utils.ts`, which moves the model's headings under the card's `h2` title: the first becomes an `h3`, each later one keeps its step down from the shallowest level the text uses but lands no more than one level under the one before, none goes past `h6`, and only the tag's name changes, so a markdown heading keeps its `markdown-hN` class and the look of the level it was written at. A raw `h4` to `h6` takes the summary's heading look (weight 600, `--text-primary`), as the other levels do. The function reads the markup token by token (`MARKUP_TOKEN`), as the HTML tokenizer splits a page's body, so only a tag the parser makes a heading is held: one inside a comment, on one line or split over markdown's lines, a quoted attribute value, or a raw-text or RCDATA element's words (a textarea's, a title's) stays as written and takes no level, and so does a heading written as text, in inline code or escaped in a code block. `markdown.utils.spec.ts` pins it, among them "passes over a comment, a quoted attribute value and the words of a textarea or title whole, and holds the headings around them" and "counts no heading inside a comment that markdown has split over its own lines, so the first shown heading is h3" ([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)). It does not follow SVG or MathML foreign content or a select's own insertion rules, and `markdownToHtml` has no code fences, so a `## ` line between fences is a heading.

### Single-provider prompts

Two prompts reach only some providers. Each is a capability gap rather than a design choice, and `SINGLE_PROVIDER` in `scripts/check-prompts.mjs` names the issue that closes it — the check fails if a prompt reaches a provider the exemption does not list, so closing a gap means deleting an entry rather than widening one. An empty table is the goal.

An exemption names concrete provider files, so an exempted prompt has to be rendered from one. Rendering it from the shared base fails the check: the base is the one file all three providers inherit, which is the opposite of single-provider. That is why Gemini's own `extractTransactionsFromImage` — the only operation where it answers a different prompt from the other two — stays in `gemini.service.ts`.

`receiptSummary` also grades the date and the total it read: `amountConfidence` and `dateConfidence`, the pair `receiptParse` and `statementTransactions` carry. The two item prompts, `multiImageReceipts` and `receiptItems`, grade the date alone ([ADR 0079](ADR/0079-the-multi-photo-lanes-grade-the-dates-they-read.md)). Gemini reads both grades back through `readConfidence`, so a malformed one is dropped, and a missing date is forced to 0 whatever grade the model claimed for it ([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)). It asks for `type` as the other receipt prompts do, and Gemini's reader reads it strictly and grades an income answer for review, as `receiptParse`'s does; `receiptItems` types each item, and consolidation grades the receipt's net ([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md)). No door reaches `receiptSummary` today — it answers only `importFromImage`'s fallback, and no screen hands `importFromImage` a file — so its grades are ready for a path nothing takes.

| Prompt | Sent by | Gap |
|---|---|---|
| `receiptSummary` | gemini | The other two go straight to statement extraction |
| `receiptItems` | gemini | Single-image itemization has no OpenAI/Claude counterpart yet |

## What the check cannot see

Stated plainly, because a check that looks stronger than it is does more harm than none:

- **Whether the wording is any good**, or whether a placeholder got the right value. The compiler proves the declared inputs were passed; only a human knows the English says what it should.
- **Whether an adapter drops `system` or ignores `expects`.** That is behavioural — `provider-prompt-parity.spec.ts` asserts the text each SDK actually receives, including that the JSON preamble reaches Gemini and only Gemini.
- **Whether the sampling settings an adapter mentions actually reach the wire.** The check proves a provider file either reads `rendered.temperature` or carries a named `SAMPLING_EXEMPT` entry — enough to catch a new adapter that drops it silently, which is how #263 shipped. Only the parity spec proves the value arrives, and on which models.
- **A prompt assembled from concatenated short fragments** to slip under the long-literal heuristic. The inline-literal rule is a tripwire, not a proof.
- **Prompt text reaching a model from outside the provider files.** The `no-restricted-imports` rule in `eslint.config.js` covers that by keeping each SDK importable only from the service that owns it. The shared base is covered by the same rule from the other side: it imports no SDK and cannot, so nothing in it reaches a model except through a seam a provider implements. `npm run lint-guards:check` asserts that rule is actually in force per file population — a flat-config collision once switched the analytics half of it off without changing a visible line (ADR 0038).
- **Whether a shared call site and a provider call site render the same prompt for the same reason.** The check fails when both exist, because one of them must be drift — but it cannot tell you which one.

## Commands

```bash
npm run prompts:check
```

Runs the self-test first — fixtures that prove the checker still detects an unregistered literal, a missing provider, a stale `Since`, a prompt rendered both in the base and in a provider, and a single-provider exemption claimed from the base — then the real check.
