# 231. A stored sum or average is rounded to the cent

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #598

Reference documentation lives in
[../smart-search.md](../smart-search.md) and
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md).

A Smart Search answer's `sum` and `average` are rounded to the cent with
`roundMoney` before the answer is returned, so the figure a live search
records and the figure a Refresh writes over it are amounts of money, not
what the floating-point additions leave. A sum of 32.50 and 27.99 is stored
as 60.49, where it was stored as 60.489999999999995. `count`, `max` and `min`
answer as before. The finding is draft F35 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md).

Follows
[0176](0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md),
which rounded the search's `topCategories` totals to the cent in the same
function: the sum and the average now take the same rule.

## Context

Read on 2026-11-25 on `/search-history` at 1024px, light, English, text size
1, against the emulators as the seeded user Alex: a real Enter on *Refresh*
on the saved answer *how much did I spend on board games this month*, its
rows unchanged, rewrote the stored `value` from 60.49 to
60.489999999999995. The page showed *$60.49* either way, since the figure is
formatted to the currency's decimals, so nothing wrong showed; the stored
figure was still not an amount of money, and an average was stored the
same way.

`NlSearchService.computeAggregate` added each matching row's base-currency
amount for `sum`, and divided that addition by the count for `average`, with
no rounding. `topCategories`, in the same `switch`, rounded each group's
total with `roundMoney` since 0176. The value is stored as computed: by
`buildAnswerFields` when a live search records a new answer, and by
`SearchAnswerHistoryService.writeSnapshot` when a Refresh, through
`NlSearchService.replayAggregate`, or the same question asked again
rewrites one. The audit's seed, `docs/ui-audit/tools/seed-audit.mjs`, writes
the saved sum rounded, so a Refresh right after the seed changed the stored
figure, and the JSDoc of its `seedAnswers` recorded that rewrite.

#598 asked that a money aggregate be rounded to its currency's minor unit
before it is stored, as `topCategories` rounds its group totals, so that a
record already stored takes the rounded figure on its next Refresh.

## Decision

### `roundMoney` on the two arms

In `computeAggregate`:

- **`sum`** is `roundMoney` of the addition of every match's base-currency
  amount.
- **`average`** is `roundMoney` of that addition, unrounded, divided by the
  count; an empty scope stays `0`.
- **`max` and `min`** are left as they were. Each answers one row's own
  base-currency amount, not an aggregate of several.
- **`count`** is a count, and `topCategories` already rounds.

`roundMoney` (`core/utils/transaction-aggregation.utils.ts`) rounds to two
decimals. It is the rule the category totals follow, the one `topCategories`
applies a few lines below, and every figure an answer carries is in the
account's base currency. A base currency with no minor unit, the yen, stores
two decimals all the same, as its group totals already do; a figure in yen
is shown at its currency's own decimals.

The JSDoc of `seedAnswers` in `seed-audit.mjs` now says the app stores the
sum rounded, so a Refresh of the seeded sum with its rows unchanged stores
60.49 again. Its code is unchanged.

### Where it is held

- **The service.** `nl-search.service.spec.ts`, describe *a stored aggregate
  is rounded to the cent*: *a live sum whose addition leaves float noise is
  handed to recordAnswer to the cent* (32.5 and 27.99, 60.49), *replayAggregate
  answers the same sum to the cent*, *an average whose division leaves float
  noise is stored to the cent* (0.1 and 0.2, 0.15), *an average that is not a
  two-decimal number is rounded to the cent on replay* (10, 10 and 10.01,
  10), and *count, max, min and topCategories answer as before*, where `max`
  and `min` still answer 12.345 and 3.001.
- **On the emulators.** `search-answer-history.component.smoke.spec.ts`,
  *stores the refreshed sum rounded to the cent, read back from the
  emulator*: rows of 32.5 and 27.99, a stored record whose value is not
  their sum, a click on Refresh, and the stored document read back holds
  60.49 and a count of 2. The rules refuse a row of 0, so the case writes
  those two amounts only.

## What was rejected

- **`roundToMinorUnit(value, code)`, the currency's own minor unit.** The
  issue's words point to it, and the app uses it for a row's own amount: the
  import's doors, the review card, a split. An answer's figures are
  aggregates in the base currency, and the base-currency aggregates beside
  these two arms, the group totals of `topCategories`, are rounded with
  `roundMoney`. Two rules in one `switch` would give a yen account a sum in
  whole yen beside top categories in hundredths.
- **Rounding `max` and `min`.** Each answers one row's own amount, not an
  aggregate of several.

## Consequences

- A live search and a Refresh store the same figure for the same rows, so a
  Refresh that changes nothing leaves the stored `value` as it was.
- A record stored before this takes the rounded figure on its next Refresh.
  Nothing migrates it before then.
- A Refresh right after the audit's seed leaves every seeded figure equal.
- [Journey 163](../e2e.md#163-a-refresh-that-changes-nothing) reads a
  Refresh after the seed in a browser and the stored value through the
  emulator.

## Departures from the issue and the plan

- **The cent, not the currency's minor unit.** The issue asked for its
  currency's minor unit; this record rounds to the cent, for the reason
  under *What was rejected*. In a base currency with two decimals the two
  are the same.

## What the browser runs found

Two readings on 2026-12-11 against the emulators
([journey 163](../e2e.md#163-a-refresh-that-changes-nothing)). Read through
the emulator's REST API, `audit-answer-sum`'s `value` was
`{doubleValue: 60.49}` before. A real Enter on the board-games answer's
*Refresh* gave the notice *Answer updated* (*答案已更新* in tc), the card
still *US$60.49* over 2 matching transactions. After it the `value` was
still 60.49 and `transactionCount` 2, the document's `updateTime` later
than its `createTime`: the Refresh wrote, and wrote the same figure. A
second Refresh in the second reading left `value` at 60.49. No defect was
met.

## Known gaps

- **A base currency with no minor unit stores hundredths.** A yen account's
  sum or average can be stored with two decimals, as its top-categories
  totals already are; only the display rounds it to whole yen.
- **`max` and `min` keep a conversion's remainder.** A converted row's
  base-currency amount is stored as the conversion left it.
