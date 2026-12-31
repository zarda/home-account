# 336. A landed save, the lock screen's refused states and a failed token refresh are driven on the emulators, a card draws one edge in forced colours, and no unit spec reaches the network

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716, #621, #685, #664

Reference documentation lives in [../testing.md](../testing.md),
[../accessibility.md](../accessibility.md), [../app-lock.md](../app-lock.md)
and [../ui-audit/tools/README.md](../ui-audit/tools/README.md).

The cases earlier records listed as held over fakes, or not at all, and the
two looks that writing them found wrong. Five things are now driven on the
emulators that were not: a save that lands before the budget step after it
fails, two picks out at once with the older one refused, the lock screen
after a wrong PIN, in its wait and past a failed Face ID, an insight card and
the narrative on the routed Reports page, and a session whose token cannot be
refreshed. Real forced colours read a card, and found six cards drawing two
lines; one rule leaves each with one. *Export*'s busy arc was the one arc
under 3 to 1 and now reads like the others. The emulator and date lanes have
run under forced reduced motion. The seeders take two more flags, and a unit
spec that asks another host for anything is refused.

Closes three gaps of
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md):
an insight card's title and the narrative's meet a page's outline, the
dashboard cards' looks are read in the app's sheet order, and a card's
outline in forced colours is measured and follows the card's corner.

Closes a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the six painted reads made before any settle are settled first.

Closes two gaps of
[0307](0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
`SaveLandedError` and the tickets are held on the emulators too.

Closes three gaps of
[0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md):
`specificityOf` weighs a functional pseudo-class, the failed-reads file
holds the console errors it causes, and no read is left that was made before a settle.

Closes a gap of
[0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
the emulator lane and the date lane have run under forced reduced motion.

Narrows a gap of 0319: a card is read in forced colours, a tonal surface and a
disabled button are not. Narrows a gap of
[0269](0269-a-memberships-read-refused-while-signed-in-is-unavailable.md): a
token refresh that fails for want of a network ends no listener. Narrows a gap
of
[0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
the lock screen's other states are read by axe as a routed page; the
walkthrough still opens no `/lock`.

Extends the opt-out of
[0246](0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md),
`--high-contrast-card-edge`, to forced colours. Keeps the local lanes of 0319.

## Context

- **What the doubles stood for.** 0307 raised `SaveLandedError` and staged
  two picks over fakes, 0312 read three of the lock screen's states in its
  component spec, and 0202 read the insights' titles in theirs, since the
  walkthrough's account is too young for a detector and has no provider.
- **A question nobody had asked Firestore.** 0269 lists what a listener
  hears when the token cannot be refreshed while the session stands as not
  known. A refusal would show *Your households couldn't be loaded.* over a
  session that is only offline.
- **Two lines on one card.** Forced colours paint the transparent 1px
  border Material lays over a card on `::after`. Six cards draw a border of
  their own and give up Material's line in high contrast, by
  `--high-contrast-card-edge: transparent`: the sign-in card, `/about`'s
  donate card, import history's, the budget progress card, the AI summary
  and the insight narrative. Forced colours overrode that, so each drew
  both, the sign-in card one at 24px and the other inside it at 16px.
- **An arc dimmed by the rule that lifts one.** *Export* gave its spinner
  `currentColor`. That lifts an arc off a filled button that stays enabled.
  *Export* is disabled while it waits, so the arc took the disabled label's
  translucent ink: 2.24 to 1 in light and 2.87 in dark.
- **An answer from outside.** `budget.service.spec.ts` left `CurrencyService`
  real, and 80 of its cases asked for the exchange rates. An answer that came
  after its case was stored under whichever spec was running then.

## Decision

### Five things driven on the emulators

- **A save that lands.** `budget-recalc.smoke.spec.ts` adds a row, edits a
  row and moves a budget to another category, each with the budget step after
  it refused by the emulator's rules. The rules never refuse an account its
  own budgets, so a read that fails is sent to another account's, and the
  write that fails is on a budget whose `createdAt` was made no timestamp
  past the rules. Each time the change is on the server and the call rejects
  with `SaveLandedError`, the id in it and `permission-denied` its cause; the
  added row is there once.
- **Two picks out at once.** `profile-settings.component.smoke.spec.ts` picks
  two Date Formats, sends the older save to a profile the rules refuse and
  holds the newer one until the refusal is said. The select stays on the
  newer pick through both answers, and one notice is raised.
- **The lock screen refused.** `app-lock.smoke.spec.ts` reads a wrong PIN,
  the wait after the third, and a Face ID prompt that answers `failed` or
  `lockedOut`, each with axe in both schemes. After each pass the case reads
  that the state it named is still drawn, since a wait that ran out under axe
  leaves another screen.
- **An insight card and the narrative.** `app.smoke.spec.ts` has a describe
  with an account of its own, four months of one payment and 0315's provider
  stand-in. It holds the page's `h1`, the narrative's `h2` with the model's
  heading at `h3` under it, each card's title at `h2`, and axe in both
  schemes.
- **A token that cannot be refreshed.** `household.service.smoke.spec.ts`
  expires the token, fails every refresh as a network error and reopens the
  stream. The SDK asks for a token again, three times at least, and ends no
  listener with any code. A plain listener beside the app's own has its last
  answer from the cache, and the household, its members and the session stand as last
  answered. A member added meanwhile is heard once a refresh succeeds.

### A held console line is read, or the case fails

The cases of `failed-reads.smoke.spec.ts` hold the lines they expect through
`holdLines`, `[TransactionWindow]` and `[InsightSnapshot]` among them, and the
file's `afterEach` calls `expectEveryHeldLineRead` on each. A line a case
holds and does not read fails it, where it would have been hidden.

### A card draws one edge in forced colours

One rule in `src/styles.scss`, under `forced-colors: active`, takes the
`::after` of every card but an outlined one out of the forcing
(`forced-color-adjust: none`), rounds it as the card is rounded, and colours
it: transparent where the card sets `--high-contrast-card-edge: transparent`,
`CanvasText` where it does not. A card that draws a border of its own sets
that property once and shows one edge in both modes.

The rule's selector opens with `:root`. It then weighs what high contrast's
own rule over the same `::after` weighs, and wins by coming after it, so the
two modes together draw what forced colours alone draw.

### *Export* draws Material's arc

The rule that gave it `currentColor` is gone. Its arc is the theme's primary
colour on the disabled fill, 4.83 to 1 in light and 8.18 in dark, as on the
other filled buttons that are disabled while they wait. The three that stay
enabled keep `currentColor`.

### `specificityOf` weighs what holds a list

`:not()`, `:is()` and `:has()` weigh what the heaviest selector of their list
weighs, `:where()` nothing, and one whose argument is no selector, as
`:nth-child(2n)`, one class. It refuses what it cannot weigh: a list of
selectors, `:host()`, `::slotted()` and `:nth-child(… of …)`.

The look cases of Recent Transactions, Upcoming Bills and Budget Progress,
the links, the titles and the chevrons, read under `withAppCascade`. The six
reads 0205 lists, in the snapshot timeline, the dropzone's bubble, the
transaction form's actions row, the goal card, Goals and the recurring list,
end the page's transitions before they read.

### The two other lanes under reduced motion

Run by hand on 2026-12-31 with 0319's configuration in place of their own.
The emulator lane passed 1,161 of 1,161, the date lane 1,912 of 1,912 and
the emulator date lane 61 of 61, the last two in New York and again in
Tokyo. The first emulator run passed every case and still failed: the lock
screen's file left the `reduced-motion` class on `<html>`. It calls
`keepTheThemeWhereFound()` now.

### Two more seed flags

`--rules-ahead`, on `seed.mjs` and `seed-household.mjs`, dates the four
recurring rules after today, so that opening the app posts nothing.
`--two-countries`, on `seed-audit.mjs`, writes four purchases in two countries
for Reports' By Country. Neither writes anything unless it is given, so the
figures the journeys pin on the plain seed stand.

### A unit spec asks no other host

`page-guard.ts` puts `refusingFetch` over the page's `fetch` as it loads. A
request to any host but this machine rejects with the address and is never
sent. A run that serves a smoke file is left the network
(`runsOnEmulators`). `budget.service.spec.ts`, the one spec that reached it,
stubs `fetch` itself.

### Where it is held

- `budget-recalc.smoke.spec.ts`, *a save whose budget step the rules refuse*,
  three cases; the Date Format case of
  `profile-settings.component.smoke.spec.ts`; three cases of
  `app-lock.smoke.spec.ts`; *Reports' Insights over months of rows, with a
  provider set up* in `app.smoke.spec.ts`; and *hears no ending on its
  listeners while the token refresh fails and the session stands, and what
  changed meanwhile once it succeeds* in `household.service.smoke.spec.ts`.
- `card-shape.forced-colors.spec.ts`, thirteen cases: an elevated, a filled,
  an outlined, a stat and a nested card, the six cards with a border of their
  own, each held to one line with high contrast off and on, and the colour of
  an elevated card's. The lane holds four files and thirty-one cases.
- `export-dialog.component.spec.ts`: the arc's token in both themes, and its
  contrast on the disabled fill.
- `style-rules.spec.ts` for the weights, and `page-state.spec.ts`, *its
  refusal of the network*, four cases.

## What was rejected

- **A rule for each of the six cards.** Each would repeat what the property
  already says, and a seventh card would draw two lines until someone looked.
- **Rounding Material's line to the card's corner and leaving it.** Two lines
  on one curve are still two lines.
- **Opening `/lock` in the walkthrough.** 0312 turned it down; the screen's
  own smoke file reads its states.
- **Changing a seeder's default.** [../e2e.md](../e2e.md) pins figures on the
  rows the plain seed's first dashboard posts.
- **Weighing `:host()` by a guess.** A refusal names the selector; a wrong
  weight would pass a case.
- **Moving every smoke file to the shared helpers.** It is a large change
  that reads nothing new.

## Consequences

- A unit spec that needs an answer from `fetch` spies on it. One that forgets
  gets an error naming the address.
- A new card with a border of its own sets one property for both modes.
- A case in `failed-reads.smoke.spec.ts` reads each line it holds.

## Known gaps

- **Only a network failure was driven on the token.** A refresh the server
  refuses, for a revoked or a disabled account, was not, and what a listener
  hears then is not known.
- **The refusals of a landed save are staged.** The rules never refuse an
  account its own budgets, so the read is sent elsewhere and the budget is
  spoiled past the rules. The refusal itself is the server's.
- **`refusingFetch` reads `fetch` alone.** An `XMLHttpRequest` is not
  refused, and an `<img>` whose address is on another host still asks for
  it. A run that mixes unit and smoke files is left the network whole.
- **The two lanes were run under reduced motion once**, by hand, on one Mac.
  No script and no CI step repeats it.
- **The forced-colours lane is still local**, in one forced palette. No
  browser has shown the six cards in a system's own high-contrast theme.
- **Face ID is a double.** No device has answered `failed` or `lockedOut`.
- **The seeds' new flags were run and not walked.** No journey has opened
  Reports' By Country on them.
- **The narrative's text is staged.** Whether a model writes headings the
  page can hold is not read here.
