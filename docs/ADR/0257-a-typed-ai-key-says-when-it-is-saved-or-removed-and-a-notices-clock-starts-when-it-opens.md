# 257. A typed AI key says when it is saved or removed, and a notice's clock starts when it opens

**Status:** Accepted, implemented · **Date:** 2026-12-19 · **Issues:** #656, #659

Reference documentation lives in [../ai-models.md](../ai-models.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Saving a typed AI key, or removing one, said nothing on the three cards
that take a key. Now a write that changes the stored key raises one
success notice that names the provider, *Gemini API key saved* or *Gemini
API key removed*, and a field left as it was says nothing. And a notice
given a length to stay, a saved transaction's *Added …* with *View*, now
counts that length from the moment it has opened, not from the call, and
is held when it opens under a pointer that was already resting there. The
findings are rows of tracker #622.

Closes a gap of
[0208](0208-a-fourth-provider-reaches-the-app-through-openrouter-and-every-provider-is-named-in-one-list.md)
and one of
[0222](0222-a-save-or-a-delete-that-lands-says-so-and-one-that-fails-says-that.md):
saving or removing a typed key said nothing.

Amends 0222 on where the clock of a length to stay starts and on what
holds it. It keeps 0222's one voice, the notice being its own
announcement, and its hold that gives the whole length again on release.

## Context

**The keys.** `/ai` draws a card each for Gemini, OpenAI and Claude with a
key field. `saveKey` in `ai-settings-page.component.ts` writes the field
each time focus leaves it, changed or not, and the clear button writes an
empty one. A refusal raised `aiPage.keySaveFailed`; a write that landed
changed the card's look and said no word. Every other save and delete in
the app has said so since 0222, and OpenRouter's card, which takes no
typed key, already says connected and disconnected.

**The clock.** `NotificationService.withAction` started its `durationMs`
timer as it was called. A notice that takes another's place waits for that
one to leave before it opens, and the wait was taken out of the three
seconds it is shown. The hold that keeps a notice up was driven by
`pointerenter` and `focusin`; a pointer already over the place the notice
opens in fires no `pointerenter`, so the notice left from under it. Both
were found in the review of PR #653.

## Decision

### A notice only when the stored key changes

A notice per blur would be noise, since the fields save on every blur. So
`saveKey` reads the stored key before the write, since after it the store
already holds the new one, and compares it with the field trimmed, as the
store trims it:

| The write | Says |
|---|---|
| a new key, or a changed one | `aiPage.keySaved` |
| a stored key emptied, by the clear button or by hand | `aiPage.keyRemoved` |
| the field left as it was, a key that differs only by a space, an empty field with nothing stored | nothing |
| a refusal | `aiPage.keySaveFailed`, as before, and no success |

| | en | ja | tc |
|---|---|---|---|
| `aiPage.keySaved` | *{{provider}} API key saved* | *{{provider}}のAPIキーを保存しました* | *已儲存 {{provider}} API 金鑰* |
| `aiPage.keyRemoved` | *{{provider}} API key removed* | *{{provider}}のAPIキーを削除しました* | *已移除 {{provider}} API 金鑰* |

The provider's name is the one its card shows. The notice is a plain
success, as a budget's is, and is its own announcement.

- **Two blurs say it once.** The clear button takes focus from the field,
  so one press can send two writes. The page keeps, per provider, the
  newest write still out and what it leaves stored. A write that follows
  one still on its way is compared with what that one leaves, unless that
  one was refused, and not with the store.
  *Amended by
  [0298](0298-three-small-holds.md):
  while writes overlap, a write is compared with what the last one to land
  left, where the same account wrote it, and otherwise with the key stored
  when it was asked.*
- **Nothing while the keys are unknown.** Before the stored keys have been
  read nothing is written at all. With the keys not known, before the
  write or once it has landed, nothing shows what the write changed, and
  nothing is said.
- **Nothing once the account has changed.** A write that lands after
  another account has signed in says nothing: the notice would tell that
  account of a key that is not theirs.
- **OpenRouter's card is unchanged.**

### The clock starts at `afterOpened`

`withAction` now starts the clock from the notice's `afterOpened`. A
notice that takes an Undo notice's place stays its whole length counted
from its own open.

Material can report a notice as opened after its exit has begun, when
another notice has already taken its place. So the clock is not started
for a notice that is down, or one Material has marked with `mat-exit`, by
then. A hold let go before the open starts no clock, and neither does a
service destroyed before it. A notice still held as it opens starts its
clock when it is let go.

### A pointer that was already there holds it

As the notice opens the service asks once whether its element matches
`:hover`, and only where the device has a hovering pointer, `(hover:
hover)`: a tap leaves a phone's `:hover` where it landed, and would pin a
notice that opened under it.

A pointer that held the notice this way can leave in one move with no
`pointerleave`, the browser never having made the notice its target. So
until the notice's first `pointerenter` or `pointerleave`, or its end,
each `pointermove` on the document asks `:hover` again and lets the notice
go once it no longer answers. The listener runs outside Angular, as the
clock does.

*Amended by
[0270](0270-a-press-elsewhere-or-a-key-lets-go-a-notice-held-where-it-opened.md):
the premise above and in the Context, that a pointer already over the
place fires no `pointerenter`, does not hold. The browser sends the
notice one by itself, with no `pointermove`, as layout puts the notice
under the pointer or most of a second later. The service now knows
whether the pointer has moved since the notice was raised: a
`pointerenter` before any move takes this same hold and is followed the
same way, and only one that follows a move ends the following. `:hover`
is still asked once as the notice opens, for when no such event has
come. A press elsewhere or a key also lets this hold go.*

A notice with no length, the Undo, is asked nothing and held by nothing
new.

### Where it is held

- **The keys.** `ai-settings-page.component.spec.ts`, *a typed key says
  when it is saved or removed*, on each of the three cards: one notice
  naming the provider for a new key and for a changed one; one *removed*
  by the clear button, by the clear alone, by emptying the field and for a
  field left holding only spaces; nothing for an unchanged blur, a
  trailing space or an empty field with nothing stored; a save said once
  however often the field is left afterwards, and once when it is left
  again while the first write is out; the error and no success on a
  refused save or remove; the save that landed said when the write before
  it was refused; nothing, and no write, before the keys have loaded;
  nothing with the keys not known; nothing when the write lands after the
  account has changed; and both notices in each language's own words.
- **The clock.** `notification.service.spec.ts`, *given a length to stay*,
  over the real `MatSnackBar`: the length counted from the open, also for
  a notice opened while another is up; a notice opened under a resting
  pointer held until the pointer leaves and given its whole length after;
  one opened clear of the pointer not held; `:hover` never asked on a
  device with no hovering pointer; no clock for a notice dismissed or
  replaced before it opened, reported open on its way out, with its action
  pressed or its service destroyed before the open, or for a hold that
  came and went before it; a notice let go by the pointer's next move when
  no `pointerleave` came, and the following stopped once the pointer has
  left or the notice is down; and nothing new for a notice with no length.
- **The catalogs.** `npm run i18n:check` resolves both keys in en, ja and
  tc.
- **On the emulators.** `src/app/routes-arrival.smoke.spec.ts`, on `/ai`:
  a key typed on a card is written to the emulator's
  `users/<uid>/secrets/providers` and one saved notice stands in the DOM,
  and a removed key likewise.
- **In a browser.** Journeys 189 and 191 in [../e2e.md](../e2e.md).

## What was rejected

- **A notice on every blur.** A reader who Tabs through the three fields
  would be told three times that nothing changed.
- **Comparing with the store after the write.** The store already holds
  the new key by then.
- **A second announcement beside the notice.** The service announces what
  it shows (0222).
- **Asking `:hover` on every device.** A tap on a phone leaves `:hover` on
  what it touched, and the notice would stay until the next tap.
- **Trusting `afterOpened` alone.** Material fires it for a notice that
  was replaced before its entrance ended, and the clock would run for a
  notice already on its way out.

## Consequences

- Each of the three key cards says a save and a removal, to the eye and
  to a screen reader, in the reader's language.
- A saved transaction's *View* is shown for three seconds, not for three
  seconds less the Undo notice's exit.
- A notice with a length cannot leave from under a mouse that has not
  moved.
- A caller of `withAction` that passes `durationMs` gets no timer until
  the notice has opened; one that reads the clock in a spec opens the
  notice first.

## Departures from the issue and the plan

- **A save that changes nothing says nothing.** #656 asked for a notice
  after the key is stored. The fields store on every blur, so the notice
  follows a change of the stored key.
- **Two quick blurs say *saved* once.** The plan left a second notice as a
  known cost. The clear button's press sends two writes, the field's blur
  and its own, so the page keeps the newest write per provider.
- **Silence after an account change** is not in the plan. It landed as a
  second fix commit.
- **The `pointermove` follow.** The plan asked `:hover` once and waited
  for `pointerleave`. A pointer that held the notice without entering it
  can leave with no `pointerleave`, and the notice then stayed for good;
  the follow landed as a second fix commit.

## What the browser runs found

Journeys 189 and 191 of [e2e.md](../e2e.md), run on 2026-12-19 against the emulators.
A key typed and left said *Gemini API key saved*; the same field left
again said nothing; a changed key said it again; the remove button said
*Gemini API key removed*. The OpenAI card read in Japanese and the Claude
card in Traditional Chinese. A saved notice that took a standing notice's
place stayed 3,400ms from its own appearance. With the pointer resting
where it opened it was still up 6.8 seconds later, and it left 3.2
seconds after the pointer moved away. At 375px with touch emulated the
pane's click arrives as a mouse's and held the notice the same way; a
finger's tap was not read.

## Known gaps

- **A mouse parked where notices open holds every *View* notice.** A
  reader who works by keyboard with the pointer resting at the foot of the
  page sees each one stay until the mouse is moved or another notice takes
  its place.
  *Closed by
  [0270](0270-a-press-elsewhere-or-a-key-lets-go-a-notice-held-where-it-opened.md):
  a key, or a press outside the notice, lets it go, and it leaves after
  its whole length. A mouse parked there with nothing pressed still holds
  it, by decision.*
- **`:hover` and `(hover: hover)` are stubbed in the specs.** The spec
  answers both by hand; what a real pointer and a real touch screen report
  is read only in journey 191.
- **Three writes can say *saved* twice.** With write 1 landed and said,
  write 2 refused, and write 3 repeating write 1 sent before write 1 had
  landed, write 3 is compared with the store as it stood and says *saved*
  again.
  *Closed by
  [0298](0298-three-small-holds.md):
  write 3 is compared with what write 1, the last to land, left, and says
  nothing.*
- **A refused write after an account change still raises its error.** Only
  the success is withheld.
  *Closed by
  [0298](0298-three-small-holds.md):
  the error is withheld as well, and the field is left as it is. OpenRouter's
  card, whose connect and disconnect go another way, still raises its own.*
- ***View* still stays three seconds.** 0222's gap stands: nothing
  lengthens it.
- **Not heard on a screen reader.**
