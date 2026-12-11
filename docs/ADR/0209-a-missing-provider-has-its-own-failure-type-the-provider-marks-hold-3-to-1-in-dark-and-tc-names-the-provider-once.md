# 209. A missing provider has its own failure type, the provider marks hold 3:1 in dark, and tc names the provider once

**Status:** Accepted, implemented · **Date:** 2026-12-01 · **Issues:** #587, #613, #581

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../ai-models.md](../ai-models.md) and [../i18n.md](../i18n.md).

Three small decisions about the surfaces
[0208](0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md)
touched: the import's error card, the AI page's provider marks, and the word
tc uses for a provider. Each came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
filed as its own issue.

## Context

**A missing provider read as a bad key (#587).** With no provider set up,
processing a photo in the import stopped on an error card titled *API Key
Issue*, over the right sentence (*No AI provider is configured…*) and the
wrong hint (*Your API key may be invalid or expired…*). `parseAIError` gave
the no-provider sentinel the type `auth`, the type of a 401, and the card's
title, icon, hint and class all read the type. The import record and the
`receipt_import` event already filed the same failure as `no_provider`,
through a special case in `classifyReceiptFailure` whose JSDoc said the
`auth` type existed so the wizard could offer the key hint.

**The marks lost their contrast in dark (#613).** Each provider card carries
a mark: a white glyph on the provider's gradient. The dark theme stepped the
gradients lighter and kept the glyph white, which left it between 2.12:1 and
2.99:1 on five of six stops. In light every stop held 3.06:1 or better. The
glyph is decorative, hidden from assistive technology beside the provider's
name, so nothing was lost to a reader; it was a look the dark theme broke.
No gate could see it: the contrast gate scores token pairs and reads no
gradient.

**tc named the provider three ways (#581, in part).** 服務商 on the AI page,
服務供應商 on the data page's line for stored keys, 供應商 in the six other
strings. The issue also asks for one form of address and one word for a
category in tc, and one form for ja's memory cards. Those are the owner's to
choose and are not decided here.

## Decision

### `no_provider` is a type

`AIErrorInfo['type']` gains `no_provider`, the name the record and the event
already use, and `parseAIError` gives it to the sentinel. The wizard's card
reads it: the title *No AI Provider Set Up*, the sentinel's own sentence, a
hint that a key from any one provider is enough, a `key_off` icon in the
warning text colour, and *Go to Settings*, with no *Try Again* since the
sentinel is not retryable. A key the provider refused keeps *API Key Issue*,
its hint and the `auth` type. The wizard's signal holding the type is typed
to the union, where it was a plain string.

`classifyReceiptFailure` reads the type and loses its special case. It still
files the sentinel as `no_provider` ahead of whatever diagnostics it arrives
wrapped in, because a pass that found nothing configured never reached a
provider.

The warning colour, not the error colour, because nothing failed: a step is
missing. The pairing was already scored by `contrast:check` on the page's
fill, and a spec paints the icon at 3:1 in both themes.

### One gradient for both themes

The dark theme now paints the light theme's gradients, and the lighter block
is deleted. A spec reads both stops of every mark as computed, in both
themes, and holds the white glyph at 3:1 over each; OpenRouter's stops were
chosen under the same rule and hold it above 4.4:1. The alternative the
issue offered, a dark glyph on the lighter stops, would have made the marks
two looks; the brand colours themselves are unchanged in light.

### 供應商

tc says 供應商 for a provider in every string. Five values moved, and a spec
reads every tc value and refuses the other two words.

## Departures from the issues

- **#587 names `NoteTranslationService.failureKey` as a reader that needs a
  case. It does not.** Translation is offered only while a provider is set
  up, and with none the façade throws its own plain sentence, which
  `parseAIError` reads as `unknown`. The sentinel never reaches `failureKey`,
  and a no-provider sentence for translation already exists
  (`noteTranslation.noProvider`). It is left alone.
- **#587 asks that the hint point to Settings → AI Processing.** The
  sentinel's sentence above the hint already does, and the button beside it
  goes there. The hint says what the sentence does not: that one provider's
  key is enough, and which providers there are.
- **#581 is closed in part.** The provider's word is settled; the form of
  address, the word for a category and ja's memory cards stay open on the
  issue.
  *Followed by
  [0233](0233-one-word-for-one-thing-in-tc-and-ja.md): tc says 你 and
  類別, and ja's memory cards say 記憶した.*

## Known gaps

- **A re-thrown strategy error loses its sentinel.** `AIImportService`
  re-throws a non-retryable strategy error as a new `Error` carrying only
  the message, which drops the code and the catalog key. All three throws of
  the no-provider sentinel sit outside that catch today, so the card is
  right; a sentinel thrown inside the strategy would read as `unknown`.
- **The marks are held by a spec, not a gate.** `colors:check` counts the
  literals and `contrast:check` cannot read a gradient, so a stop changed to
  a lighter one fails in the unit run only.
- **The audit's contrast probe still passes the marks for the wrong reason.**
  It reads background colours, not gradients, and scores the glyph against
  the card under it.
