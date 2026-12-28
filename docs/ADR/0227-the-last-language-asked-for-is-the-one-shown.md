# 227. The last language asked for is the one shown

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #593

Reference documentation lives in [../i18n.md](../i18n.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

`TranslationService` counts its catalog requests, and only the newest one
decides what is shown: a catalog that lands after a newer request was made is
dropped, whichever order the fetches finish in. `syncFromDatabase` compares
the account's language with the language last asked for, not the one on
screen. So on a first load the account's saved language wins over the
browser's in both orders the issue names. The finding is draft F30 of the
whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Follows 0207's row A102, commit `d4cf2ade`, which made the preferences
sync's read of the language untracked and left the first load as it was.

## Context

`TranslationService.init()`, an app initializer, awaits
`setLocale(browserLocale)`, and `setLocale` set `currentLocale` only once its
catalog had landed, so while it loaded `currentLocale()` still read `en`.
`AuthService`'s preferences effect calls `syncFromDatabase` with the
profile's language when the profile loads, and `syncFromDatabase` returned
early when that language equalled `currentLocale()`.

Before `d4cf2ade` (2026-11-25) the effect read `currentLocale()` tracked, so
init's catalog landing ran the sync again and put the profile's language
back. `d4cf2ade` made the read untracked, to stop a language chosen in
Settings flipping the page to the old language and back (ja, en, ja in
71ms), and since then nothing ran the sync again when init's catalog landed.
Read in the code, not seen in a browser, two orders ended in the wrong
language:

- **A Japanese browser, an English profile that arrives before `ja.json`.**
  The sync saw `en` equal to `currentLocale()` and did nothing; `ja.json`
  then landed and the app showed Japanese.
- **An English browser, a Japanese profile.** The sync started
  `setLocale('ja')` while init's `setLocale('en')` was loading; when
  `ja.json` landed first, `en.json` landed after it and the app showed
  English.

#593 offered two fixes: the sync waits for the first catalog
(`TranslationService.isLoaded`) before it compares, or the last language
asked for wins whatever order the catalogs land in.

## Decision

### A ticket per request

`setLocale(locale)` takes a ticket from a counter, `requestCount`, sets the
language last asked for and starts its load, all before its first await. A
catalog that lands under a ticket that is no longer the count applies
nothing: no translations, no `translationsVersion` bump, no
`currentLocale`, no `<html lang>`, no direction. The newest request's whole
run, its fallback included, is kept as `newestRequest`.

`syncFromDatabase(locale)` compares with the language last asked for, which
`TranslationService` exposes read-only as `requestedLocale`. A sync for the
language whose catalog is still in flight makes no second request; a sync
for another language overtakes the request in flight rather than racing it.

### Three things that go with it

- **An overtaken request waits for the newest one.** `setLocale` resolves
  only once the newest request has settled, so `init()`, which holds the
  app's start, does not resolve before it.
- **A newest request that fails puts the marker back.** A language other
  than English falls back to English through `setLocale`, as before, which
  takes a ticket of its own. An English request that fails sets the language
  last asked for back to the one on screen, so a later sync for the language
  that failed asks again. An overtaken request that fails falls back to
  nothing.
- **A catalog dropped as stale is kept while nothing is on screen.** If the
  newest request then ends in a failure with no fallback left (English
  failing, its own or as another language's fallback), the kept catalog is
  shown, whether it landed before that failure or lands after it: its
  language becomes the one on screen, `<html lang>` follows, and the
  language last asked for is put back to it, so a later sync for the
  language that failed asks again. The kept catalog is released once any
  catalog is applied, and never shown over a newest request that succeeded.
  So `init()` resolves with no catalog applied only when every catalog it
  and the requests that overtook it asked for has failed, or, among three
  or more requests, when the newest has failed while an older one is still
  in flight: that one is shown when it lands, after the app has started.
- **The degraded profile is seeded from the language asked for.** When the
  profile read fails, `AuthService` builds its never-written fallback
  profile from `requestedLocale()`, not `currentLocale()`, so a profile that
  fails before any catalog has landed under a Japanese browser carries
  `ja`.

The effect in `AuthService` still calls the sync inside `untracked`, and
reads neither signal: only the profile re-runs it.

### Where it is held

- **The service.** `translation.service.spec.ts`, describe *catalogs that
  land out of order*, holds each catalog with `HttpTestingController`:
  - *asks for English when a Japanese browser syncs to it, and ends in
    English* when `en.json` lands first, and when `ja.json` lands first;
  - *ends in Japanese when an English browser syncs to it and ja.json lands
    before en.json*;
  - *makes no second request when the sync asks for the language already
    asked for*;
  - *does not fall back to English over a newer request when a stale one
    fails*, and *still falls back to English when the newest request fails*;
  - *holds init until a catalog is applied when its own request was
    overtaken*;
  - *asks again for a language whose newest request failed with nothing to
    fall back to*;
  - *shows the overtaken Japanese catalog when the newest request, for
    English, fails after ja.json landed, and asks for English again on the
    next sync*, and the same *… fails before ja.json lands …*;
  - *does not show an overtaken catalog over a newest request that
    succeeded*;
  - *ends in English when three overlapping requests land ja, en, tc*, and
    *tc, ja, en*;
  - *makes one request and changes <html lang> once for a lone choice*.
- **The effect.** `auth.service.spec.ts`: the cases `a925cbc5` added beside
  `d4cf2ade`, *leaves the chosen language on screen until the profile is
  written* among them,
  now choose a language by setting both signals, as the real `setLocale`
  does once its catalog lands, so they also hold that the effect does not
  track `requestedLocale`; *seeds the degraded fallback profile under a
  Japanese browser with ja before any catalog has landed*.
- **On the emulators.** `auth.service.smoke.spec.ts`, describe *the first
  load, with the real TranslationService*: a ja browser with a stored `en`
  and an en browser with a stored `ja`, the browser's catalog landing last,
  each ending in the stored language with its `lang`.

## What was rejected

- **The sync waits for the first catalog.** #593's first choice. It needs
  `isLoaded` in four spec stand-ins (`dashboard-layout.service.spec.ts`,
  `analytics.service.smoke.spec.ts`, `auth.service.smoke.spec.ts`,
  `delete-undo.smoke.spec.ts`), and it still leaves two fetches racing.
- **Tracking the language on screen again.** That is the flip `d4cf2ade`
  removed.

## Consequences

- Whatever order the catalogs land in, the app ends in the language asked
  for last. A Settings choice still loads one catalog and sets `lang` once.
- `init()` can now wait for a request it did not make: the sync's, when it
  overtook init's own.
- A stand-in for `TranslationService` that a profile load reaches needs
  `requestedLocale`. `createTranslationStub` carries it, following
  `currentLocale`, its own or one passed as an override.
- [Journey 159](../e2e.md#159-the-first-loads-language) reads the first
  load in a browser.

## Departures from the issue and the plan

- **The degraded profile.** Not in the issue. Seeded from the language on
  screen, the fallback profile of a Japanese session whose catalog had not
  landed yet would have carried English.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 159](../e2e.md#159-the-first-loads-language)). With Alex's
profile in ja under the pane's `en-US` browser, ten full loads (the
dashboard twice, transactions, reports, settings, budgets, data, ai, about
and import history) each settled on `<html lang="ja">` and a Japanese `h1`;
each asked for `en.json` and then `ja.json`, and `en.json` landed first
every time, the natural order. The second reading made two more loads,
with the same result.

Both orders were staged from the page by a wrapped `window.fetch` holding
one catalog back 1.5 seconds (diagnostic-grade), from tc: `setLocale('ja')`
held and `syncFromDatabase('en')` behind it asked `ja.json`, asked
`en.json`, landed `en.json` and landed `ja.json`, and the page was English
from the moment `en.json` landed and still English after `ja.json` landed
last, the first call resolving with English applied; the mirror,
`setLocale('en')` held and `syncFromDatabase('ja')`, ended in Japanese.
Both orders read the same again in the second reading. A language chosen
once, `setLocale('tc')`, asked one catalog and changed `lang` once. No
defect was met. A first attempt that wrapped `XMLHttpRequest` staged
nothing: the app's `HttpClient` uses `fetch`. A failed catalog was not
staged in the browser.

## Known gaps

- **Raw keys need every catalog asked for to fail.** A first load shows
  nothing but keys only if init's own catalog and the newest request's,
  with its English fallback, all fail: nothing landed to keep. As first
  written, one failure was enough: a Japanese browser whose account is
  stored in English asked for `ja.json`, then `en.json`, and when
  `en.json` failed the landed `ja.json` had already been dropped as stale.
  The final review found it before merge; the overtaken catalog is now kept
  and shown, the wrong language for that account until a later sync asks
  for English again, but words.
- **The kept catalog is the one that landed last, not the one asked for
  last.** With three requests of which the newest fails, the older two are
  shown in the order they land, so the language left on screen is whichever
  landed second. No case stages three.
  *Narrowed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  four cases stage three requests whose newest fails and pin what is
  shown. They read that with English failing first, the first of the older
  two to land is shown and stays, not the second. Which catalog ought to be
  kept is still undecided.*
- **A failed first English catalog ignores a later English sync.** If
  init's own `en.json` fails, the language asked for and the language on
  screen are both `en` with no catalog behind them, so `sync('en')` does
  nothing, as before this change.
- **A profile change during a Settings choice fetches twice more.** A
  profile that arrives while a language chosen in Settings is in flight
  overtakes it with the old language, and the write then overtakes that:
  up to two extra fetches, ending on the chosen language.
- **A fallback fetches English again.** A newest request that fails falls
  back by fetching `en.json`, even when English is already on screen, as
  before.
