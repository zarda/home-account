# 208. A fourth provider reaches the app through OpenRouter, and every provider is named in one list

**Status:** Accepted, implemented · **Date:** 2026-12-01 · **Issues:** #627

Reference documentation lives in [../ai-models.md](../ai-models.md),
[../prompts.md](../prompts.md) and [../analytics.md](../analytics.md).

Amends [0005](0005-prompt-registry-and-provider-parity.md) and
[0025](0025-provider-variation-lives-in-the-transport-seam.md). Their
decisions stand: one registry, one base, and a provider's differences in its
two sends alone. One statement of theirs does not: that each model SDK is
imported by exactly one provider service. The `openai` package now has two
owners.

Follows [0177](0177-the-catalog-dates-its-vendors-and-adds-only-what-is-no-worse-than-the-default.md)
(a dated, hand-kept list),
[0179](0179-a-provider-arm-applies-only-if-nothing-superseded-it.md) (the
arm and bring-up guards) and
[0180](0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)
(the saved-key chain). None of them changes.

## Context

The app offered three cloud providers, Gemini, OpenAI and Claude, and a
reader holding an OpenRouter key had nowhere to put it. OpenRouter serves
several hundred models from many vendors behind one key, some at no charge,
and speaks the request shape the app already sends to OpenAI.

**All three providers arrived in the first commit**, so nobody had ever
added one. The provider id was a closed union, `'gemini' | 'openai' |
'claude'`, and the three ids were also written out by hand wherever the
providers had to be treated alike. A fourth member broke about seven places
at compile time. About fifteen more compiled and then misbehaved, each
quietly:

- `pickProviderSecrets` looped over the three ids, so a stored fourth key was
  dropped on every read and its provider never came up.
- The bring-up destructured three keys and the reset tore down three
  services. A fourth would never be armed, and worse, never torn down on
  sign-out, which is the leak 0179 closed.
- `hasAnyCloudProvider`, `hasVisionProvider`, `availableProviders`, the
  fallback order and the AI page's count each named three. With only the new
  provider set up, photo translation was never offered.
- `providerAbsent` ended in `!keys.gemini && !keys.openai && !keys.claude`,
  so an account holding only the new key was told no provider was set.
- The secrets rule is a closed field set, so the key save was refused and
  surfaced as *Could not save the API key*. The import record's provider is
  a closed list for the same reason.

**What was read from OpenRouter, with no key, on 2026-11-30 and
2026-12-01.** The API answers at `https://openrouter.ai/api/v1`. A preflight
for `/chat/completions` answers 204 with `access-control-allow-origin: *` and
allows `Authorization` and the SDK's own headers, so a browser and the iOS
web view can call it as they call the other vendors. The model list is public
and held 472 records, 334 of them taking images. Each record names its input
and output modalities, its supported parameters, a `reasoning` object when
the model reasons (with `mandatory` and a default effort), and an expiration
date when it is on its way out. A request with no key answers 401 with an
error object.

## Decision

### One list of providers

`src/app/core/config/llm-providers.ts` declares `LLM_PROVIDERS`, in fallback
order, and `LLMProvider` is derived from it. Everything that treats the
providers alike reads the list: the stored-key filter, the bring-up, the
reset, the availability counts, the fallback order, the no-provider check and
the AI page's count. The façade's status object became
`Record<LLMProvider, boolean>` and the stored keys
`Partial<Record<LLMProvider, string>>`, so the compiler asks for a new
member's entry. One record of short brand names serves the two chips that
each kept their own.

Gemini is the one provider that differs, and its difference now lives in one
place. The façade arms through a private `arm(provider, key, geminiModels?)`:
a bring-up hands Gemini its two model ids, and with no key Gemini is cleared,
never handed to `reinitialize(undefined)`, which falls back to the build's
own key. Tearing down goes through `disarm(provider)`, and a reset calls it
for every provider before its first await, as the hand-written reset did.

This landed first, as a refactor with no behaviour change, with the existing
cases of the façade's spec green and unedited. Adding the provider was then
one more member.

### The transport

`OpenRouterService` extends `CloudLLMProviderBase`, so every operation is the
one the other providers run and only `sendText` and `sendVision` are its own
(0025). It is written on the installed `openai` package with `baseURL` set,
loaded on demand as that package already is, so it adds no dependency and no
bytes to the first load.

- **Chat Completions, not Responses.** It is the surface every model
  OpenRouter lists is served through. A prompt's `system` text travels as a
  system message, which the OpenAI transport has to flatten into its input.
  `finish_reason: 'length'` is the cut-answer signal the base asks every
  transport for.
- **`max_tokens` carries the budget.** The SDK types it deprecated in favour
  of `max_completion_tokens`. That deprecation is OpenAI's: in OpenRouter's
  list 450 models take `max_tokens` and 96 take the newer name.
- **No reasoning setting is sent**, as for the other providers. The list
  keeps out the models that would need one (below).
- **No header names the app.** OpenRouter's attribution headers
  (`HTTP-Referer`, `X-OpenRouter-Title`) are optional and none is sent. A
  spec reads the real SDK's request and holds that.
- **An error in place of choices is thrown.** OpenRouter can answer 200 with
  an error object where the choices would be, when the vendor behind the
  model failed. The transport throws it in the shape the SDK gives a failed
  status, the code then the message, so `parseAIError` sorts it as it would
  the same failure arriving as a status.

The rule that confines each model SDK to its own service gains
`openrouter.service*.ts` as a second owner of `openai`, and
`lint-guards:check` holds an import case for it.

### The model list

Hand-kept and dated, like the other lists (0177). An id is listed only when
its record in OpenRouter's model list says all of this: it takes images, it
answers in text alone, it lists `temperature`, it carries no `reasoning`
object and no expiration date, and it is a model, not an alias or a router.
Six ids were chosen on 2026-12-01, one of them free of charge, with
`google/gemini-2.5-flash-lite` the default. Because listing `temperature` is
a condition, every listed model is flagged `acceptsSampling`, and the
transport sends the prompt's temperature for all of them.

### Where the key lives, and what the rules allow

The key is a field of the account's secrets document beside the other
three, read by the same one read and saved through the same chain (0180). The
secrets rule and the import record's provider list each gain `openrouter`.
The `receipt_import` event's provider parameter lists the new value.

### No key is typed: the reader signs in at OpenRouter

OpenRouter can hand an app a key on the reader's own account through a
sign-in redirect, OAuth with PKCE. The app sends the reader to
`https://openrouter.ai/auth` with the SHA-256 of a secret it keeps and the
address to return to; OpenRouter returns them with a one-time code; and the
code and the secret together, posted to `/api/v1/auth/keys`, buy the key.
The exchange allows any origin, so the page makes it itself and there is no
server of the app's in the flow. What the reader uses is billed to their own
OpenRouter credits.

`OpenRouterConnectService` holds the one request in flight and nothing else:

- A new verifier and a new `state` for every request, kept in the tab's
  session storage and never in an address. The request lapses after ten
  minutes, which is how long OpenRouter's code lasts.
- The return's `state` must be the one this tab sent, or the return is
  refused before anything is asked of OpenRouter. The request is spent
  whatever happens, the code being single-use.
- The page takes `code` and `state` out of the address before it exchanges
  them, so neither stays in history or reaches a reload, and a code no
  request of this tab stands behind is dropped without a word.
- The key is stored through `applyProviderKey`, the path a typed key takes,
  into the same field of the secrets document. It is never shown.

**A native shell cannot be returned to.** OpenRouter's return goes to a web
address, and the iOS app is not one. There the card opens OpenRouter beside
the app with no way back, which makes OpenRouter show the code, and asks the
reader to paste it. A code is not a key: it is single-use, lasts ten minutes
and buys nothing without the verifier the app kept.

### The page

The OpenRouter card stands first among the provider cards, ahead of the
three that need a key copied from a vendor's console, because it is the one
a reader can set up without leaving for a console. It holds no key field, no
keys link and no Test: **Connect OpenRouter**, then *Connected*, the model
select and **Disconnect OpenRouter**. It carries the page's one
*Recommended* chip, which Gemini's card carried, while it is not connected.
The page's status card, its section
line and the import's missing-provider hint name connecting first. The
fallback order is unchanged, OpenRouter last, and every feature's default
stays Gemini: where the card stands says what is easiest to set up, not
which provider answers when several are.

## What was rejected

- **A live model list**, fetched from OpenRouter's public endpoint. It would
  offer several hundred models, most of them unable to read a receipt or
  inclined to reason through a 50-token budget, and it would make the page
  depend on a third party being reachable. A filter over the live list by the
  rule above is possible and is not built.
- **A key field on the OpenRouter card beside the sign-in.** Two ways in on
  one card, of which one is the thing the card exists to spare the reader.
- **A custom URL scheme to return to the iOS app.** OpenRouter's own
  documentation warns that another app registered for the same scheme can
  take the code, and a scheme needs native work no venue here could prove.
- **A free-text model id.** An id the list does not carry has no record the
  app has read, so nothing says whether it takes images or a temperature.
- **Pointing the OpenAI service at OpenRouter by a setting.** One service
  would then serve two vendors with two request shapes and one model field,
  and the per-provider preference could not tell them apart.
- **The Responses API**, which OpenRouter also offers. Fewer of its models
  are served through it.
- **A new dependency** for OpenRouter's own SDK. The request shape is
  OpenAI's and the package is already installed.

## Consequences

- A reader with an OpenRouter key can use every AI feature, and can choose it
  per feature beside the others.
- The next provider is a member of the list, a transport, a card, and the
  hand edits [../ai-models.md](../ai-models.md) names. The compiler and the
  list-wide cases of the façade's spec cover the rest.
- A merge of this record deploys rules as well as hosting, because
  `firestore.rules` changed. A client from before it never writes the new
  field, so the order of the two does not matter.
- One id can now be reached two ways: Gemini 2.5 Flash-Lite through Google's
  own key or through OpenRouter's. The two lists spell it differently and a
  spec holds that no id is shared, so one stored id never answers for two
  transports.

## Departures from the plan

- **The list's reasoning rule is stricter than planned.** The plan kept out
  models whose reasoning is mandatory. Many of the others reason by default
  at a medium or high effort, which spends a small budget just the same, so
  the rule became: no `reasoning` object at all.
- **No row was added to the i18n gate's proper nouns.** The card's title,
  *OpenRouter*, is one word the gate does not read as an English sentence,
  and the gate refuses an allowance nothing uses.
- **The model probe was left alone.** Teaching it OpenRouter touches six
  places and needs a sender of its own; it is a follow-up.

## Things that only became apparent while building

- The façade's status is a computed over plain method calls in its spec, so
  it settles on its first read. A case that changes availability and reads
  twice reads the first answer twice. The fallback cases are one case per
  arrangement for that reason.
- A reset that awaited each teardown in a loop would have left the later
  providers armed for a microtask after sign-out. The teardowns are all
  called before the first await, and a case holds that.
- The colours gate counts the literals in a stylesheet exactly, in both
  directions, so the card's two gradient stops had to be counted in the same
  commit.
- The browser run of the new card found two defects that were older than
  it, and both were fixed here under 0207's size rule. A key test's result
  strip stood directly on the model select, so the select's floated label
  overlapped it on every provider card; a model field that follows a result
  now starts 12px lower. And the import's success card centred its count
  and left **Continue** at its start edge, the button being a block-level
  flex box that text alignment does not move; it takes automatic inline
  margins there. Both were read again in the browser.
- The card's one button is swapped when it connects or disconnects, so the
  pressed button leaves the page with focus on it. The browser read found
  focus on the document after Disconnect; it now goes to the replacement.
- The page's own words argued against the new card: its status card and its
  section line told the reader to add an API key. They now name connecting
  first.
- A select's label floats only once the select holds its value, which in a
  spec is one stable turn after the first render. The overlap case passed
  until it waited for that and asserted the float before measuring.

## Known gaps

- **Never measured against a real key.** No OpenRouter key exists in any
  venue this work ran in. The request shape is held by the real SDK over an
  injected `fetch`, and the model rule by OpenRouter's own records, but no
  request has reached a model.
- **The sign-in has never been walked to its end.** It needs an OpenRouter
  account to approve. The request's shape is held by specs and was read in
  the browser up to the address the page leaves for; the return was driven
  with the exchange answered from the page. No code has been exchanged with
  OpenRouter.
- **The native path is unproven.** That a native shell's `window.open`
  reaches the system browser, and that the reader finds their way back to
  paste the code, has not been read on a device.
- **Disconnect forgets the key and does not revoke it.** The key stays on
  the reader's OpenRouter account until they remove it there, which the card
  says. A reader who connects again gets a second key.
- **A reader with a key of their own cannot paste it.** The card takes the
  sign-in only.
- **Test does not ask the vendor**, on the three cards that have one. It
  reports that the client was built (0179).
- **A refusal that is not about the key reads as a key problem.** OpenRouter
  answers 403 when a prompt is refused by moderation, and `parseAIError`
  sorts every 403 as `auth`.
- **The list goes stale silently**, as the other lists do. A model taken out
  of OpenRouter's list fails at the first request, and nothing in CI reads
  the list.
- **A photo read through OpenRouter is read as a statement.** `receiptSummary`
  and `receiptItems` stay Gemini's alone, as they are for OpenAI and Claude.
- **Saving or removing a typed key says nothing.** A model change raises a
  notice and is read aloud, and so do OpenRouter's connect and disconnect; a
  key typed or removed on the other three cards changes the card and says no
  word. Kept for filing with #574.
  *Closed by
  [0257](0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md):
  a write that changes the stored key raises one notice that names the
  provider, saved or removed.*
- **The legacy key fields stay three.** No install ever held an OpenRouter key
  on the preferences map, so the migration that moves keys off it names the
  first three providers only, on purpose.
