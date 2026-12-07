# 216. An empty state is a sentence-case title, one sentence and a button, and a new account is not told to adjust filters or welcomed back

**Status:** Accepted, implemented · **Date:** 2026-12-06 · **Issues:** #577, #578

Reference documentation lives in [../page-states.md](../page-states.md),
[../onboarding.md](../onboarding.md), [../i18n.md](../i18n.md),
[../one-shot-reads.md](../one-shot-reads.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

Every empty state in the shell now has one shape: a title in sentence case,
one sentence that ends with its stop, and a button wherever the action
exists. An account that holds no transaction reads *No transactions yet* on
its list, whatever the filters hold, and is no longer told to adjust them.
Budgets, Recurring and Goals name what they are loading, every catalog
writes an ellipsis as one character, the Budgets page is headed with the
nav's word, and the dashboard behind the first-run welcome greets *Welcome*
without *back*. The findings came from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and are rows of tracker #622.

## Context

Read in a browser against the emulators as Robin, the demo account that
holds nothing but its first sign-in, in English:

- **Titles came in two cases:** *No Recurring Transactions*, *No Data
  Available* and *No Expenses* beside *No budgets set*, *No goals yet* and
  *Nothing scheduled*.
- **Some states gave directions and no button.** Upcoming Bills said
  *Create a rule under Budget → Recurring.*, Forecast the same,
  `/search-history` *Ask a question in Smart Search…*, and Trends, Monthly
  and the dashboard's donut asked for transactions with nothing to press.
  Monthly's sentence named *spending analysis*, the Trends tab's words.
- **One action wore two names on one screen:** Budgets' header *Add Budget*
  over its empty state's *Create Budget*, and Recurring's *Add* over *Add
  Recurring Transaction*.
- **The page was headed *Budget*** where the sidebar and the bottom bar say
  *Budgets*.
- **Three pages loaded behind a bare spinner** named *Loading...*, where
  the others said what was loading, three dots in some catalogs' values and
  an ellipsis in others.
- **A new account was welcomed back.** The first dashboard read *Welcome
  back, Robin* behind the first-run *Welcome to Home Account*.
- **A new account was told to adjust its filters (#578).** `/transactions`
  had one empty state, *No transactions found* over *Try adjusting your
  filters or add a new transaction*, for an account that had never held a
  row and for a set of filters that left a month empty. The list held
  neither the filters nor whether the account had any row; the page read
  the oldest row once, for the date pickers' floor, and dropped the answer.

## Decision

### The shape

- **The title is in sentence case in en:** one capital, and a name keeps
  its own (*AI*). `settings.noRecurring`, `reports.noDataAvailable`,
  `reports.noExpenses` and `reports.noIncome` change their values; ja and
  tc have no case to change.
- **The sentence under it ends with a terminal mark,** a full stop, a
  question mark or an exclamation mark, in either width, in every
  language. One sentence opens a list drawn under it and ends with a
  colon: `insights.gettingStartedBody`.
- **A button stands wherever the action exists,** and reads the word the
  same action carries elsewhere on the screen:

| Surface | Button | What it does |
|---|---|---|
| The transaction list; the dashboard's Recent Transactions | *Add Transaction* | the add form |
| The dashboard's donut; Reports' Trends, Monthly and Category Breakdown | *Add Transaction* | the add form, through `QuickAddService` |
| Budgets | *Add Budget* (`budget.addBudget`), the header's word | the budget form, still titled *Create Budget* |
| Recurring | *Add recurring* (`settings.addRecurringShort`), on the header's button too | the recurring form, still titled *Add Recurring Transaction* |
| Goals; import history; the category manager | *Add Goal*; *Start Import*; *Add Category* | as before |
| Upcoming Bills; Forecast | *Add recurring* | opens `/budgets?tab=recurring` |
| `/search-history` | *Open Smart Search* (`aiSearch.openSmartSearch`) | the dialog the header's button opens, through `SmartSearchOpenerService` |

With the buttons in place the two sentences that sent the reader to *Budget
→ Recurring* no longer name a route. Monthly has a sentence of its own,
`reports.addTransactionsToCompare`. The states left without a button have no
action to offer where they stand: an offline or a failed read, a period
that holds nothing to count, and the insights that need more history.

### The page's name

The owner chose **Budgets**: en's `budget.title` becomes *Budgets*, the
nav's word, and the key stays. ja and tc already matched.

### What is loading

Budgets, Recurring and Goals pass a message to their spinner:
`budget.loading`, `settings.loadingRecurring` and `goal.loading`, *Loading
budgets…*, *Loading recurring transactions…* and *Loading goals…*.

### One ellipsis, held by a gate

Every catalog writes an ellipsis as the one character `…`: placeholders,
*Saving…*, *…and 3 more* and the loading lines alike, 31
values in en and 28 each in ja and tc. `npm run i18n:check` gains a scan,
`findThreeDotValues`, that fails a value holding three ASCII dots in any
locale, a plural's members included, and names its catalog and key.

### No rows at all wins over the filters

The list takes one new fact, the input `accountHasRows`, and words its
empty state from it: false reads `transactions.noneYet` over
`transactions.noneYetHint`, *No transactions yet* and *Add your first
transaction to get started.*; true keeps *No transactions found* and the
adjust-filters sentence. Both offer *Add Transaction*.

An account with no rows reads the none-yet words whatever the filters
hold. An account with rows and an empty list keeps the adjust-filters
words, the default month included, since the period is a filter too.

The page keeps the fact in `TransactionsComponent.accountHasRows`:

- **It starts true,** so a new account's words never flash over an
  account that has rows while the answer is out.
- **The server's answer sets it.** The page's read of the oldest row,
  `getEarliestTransactionDateFromServer()`, already made for the pickers'
  floor, is also the answer to whether the account holds a row.
- **An add turns it true** whatever month the row is dated in, through
  `TransactionService.lastMutation`, and **a row the list shows proves
  it.**
- **A delete asks the server again only once it has been carried out.** A
  confirmed delete waits out its Undo window
  ([0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
  [0203](0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)),
  and during it the row still exists, so the list keeps the adjust-filters
  words. A delete that was undone asks nothing.
- **A read that fails keeps the last answer,** and a counter drops an
  answer that an add or a later read has overtaken.

The dashboard's Recent Transactions card, which shows the latest rows
whatever the period, takes the same title, *No transactions yet*.

### The first visit is not welcomed back

The stored first-run flag cannot tell a first visit from a return: it is
written as the welcome closes, and a degraded profile lacks it whatever
the account's age. `OnboardingService` keeps a latch for the page load,
`firstVisitFor`, the account `show()` opened the welcome for as a first
run, and `isFirstVisit`. The dashboard's greeting passes it to
`welcomeGreeting`, which then reads `common.welcomeFirstNamed` (*Welcome,
{{name}}*) or `common.welcomeFirst`. The greeting stays so for the rest of
that page load and reads *Welcome back* from the next.
[onboarding.md](../onboarding.md#the-greeting-on-a-first-visit) has the
detail.

### Where it is held

- **Titles and sentences.** `empty-state-titles.spec.ts` lists every key a
  shell template passes to `app-empty-state` as a title and as a sentence.
  It holds each title to sentence case in en and to a value in ja and tc,
  and each sentence to a terminal mark in en, ja and tc, or to a colon
  where it opens a list. A new empty state adds its keys there.
- **The ellipsis.** `i18n:check`, in CI, with self-test cases for the
  scan.
- **The list.** `transaction-list.component.spec.ts`, *an empty list, in
  the words a reader sees (real template)*: both states in en, ja and tc.
  `transactions.component.spec.ts`, *whether the account holds any row*:
  the default, the server's two answers, a failed read, an add outside the
  month, a shown row, the Undo window, a landed delete, an undone one, and
  an answer an add overtook.
- **The greeting.** `onboarding.service.spec.ts`, *the first visit, for
  this page load*; `person-name.utils.spec.ts` and
  `dashboard.component.spec.ts` in three languages.
- **Buttons and words.** Each surface's own spec holds its new button and
  what it does; `budgets.component.spec.ts` and
  `recurring-transactions.component.spec.ts` hold one key on the header
  and the empty state.
- **On the emulators.** `page-states.smoke.spec.ts`: a new anonymous
  account reads the none-yet state on `/transactions`, a row once one is
  written, and the none-yet state again once its delete is past its Undo
  window.
- **In a browser.** Journeys 145 and 146 in [../e2e.md](../e2e.md).

## What was rejected

- **Two facts for the list,** whether the filters narrow and whether the
  account has rows, as #578 proposed. The filters' own test is private to
  the filters panel, and the second fact decides the words by itself: an
  account with no rows has nothing to adjust, whatever is set.
- **A read of the list's own.** The page already asks the server for the
  oldest row.
- **Counting a pending delete as gone.** During the Undo window the row
  exists, and Undo brings it back; none-yet words would be wrong for as
  long as the notice shows.
- **One ellipsis in the loading lines only.** Six values a catalog would
  change and the next string added would write three dots again; the scan
  holds the whole catalog.
- **Telling a first visit by the stored flag,** which is written when the
  welcome closes, so the greeting would change under the reader.
- **Renaming the nav to *Budget*.** The owner chose the plural.

## Consequences

- An empty state reads alike on every page, and every one that can be
  acted on is one press from its action.
- `/transactions` on a new account names the account's state, not the
  filters'.
- A catalog value with three dots fails CI.
- A new empty state lists its keys in one spec, or is not held.

## Departures from the issues and the plan

- **One fact, not two** (above).
- **Every empty sentence ends with a terminal mark.** Neither issue asked
  for it. The first browser run read three sentences without a full stop,
  on the dashboard's recent card, on its donut and in the adjust-filters
  words, and the catalog spec now holds all of them in three languages.
- **The Recurring header wraps.** *Add recurring* is wider than *Add*, so
  the header's row is allowed to wrap (`flex-wrap`).
- **The directions follow the nav by losing the route.** #577 asked that
  the directions name the page as the nav does; the two sentences that
  named it now have a button.

## What the browser runs found

Two runs on 2026-12-06 against the emulators (journeys 145 and 146 in
[../e2e.md](../e2e.md)). The first read Robin's first dashboard as
*Welcome, Robin*, ようこそ、Robinさん and 歡迎，Robin, and Alex's after a
reload as *Welcome back, Alex*; `/transactions` in the none-yet words in
three languages with nothing scrolling sideways at 320px and text size
1.3; the adjust-filters words during a delete's Undo window and the
none-yet words after it, with focus on *Add Transaction*; and every empty
state's button pressed once. It met one defect, the three sentences
without a full stop, fixed and held by the catalog spec.

## Known gaps

- **The loading lines were not read in a browser.** On the emulators each
  is gone before it can be read; the unit specs hold them.
- **No spinner stands in a live region.** #577 notes it outside its
  criteria.
- **`/search-history` after the last answer is deleted** hands focus to
  the empty state's region, not to its new *Open Smart Search* button.
- **The list's answer is the server's.** Offline the oldest-row read
  fails, the page keeps *true*, and a new account reads the adjust-filters
  words until it is back online or adds a row.
- **Sentence case is held in en only,** and by a list of names: a title
  that gains a proper name adds it to the spec.
- **The spec's lists are written by hand.** An empty state whose keys are
  not added is held to nothing.
- **Title case elsewhere is untouched:** buttons (*Add Transaction*, *Add
  Budget*), dialog titles and card headings keep theirs, beside *Add
  recurring*.
