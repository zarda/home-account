# 254. The shell promises a saved change only where one can be saved

**Status:** Accepted, implemented · **Date:** 2026-12-18 · **Issues:** #641

Reference documentation lives in [../pwa.md](../pwa.md),
[../page-states.md](../page-states.md), [../household.md](../household.md),
[../accessibility.md](../accessibility.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

Offline, the household page said *You're offline* twice, in the shell's
line and in its own, and the two disagreed: the shell said changes are
saved when the connection returns, and the page said household changes
need a connection. Now the sentence is said once. On `/household` the
shell's line leaves out its promise of a save, and the page's line says
only what the shell's does not: *Household changes need a connection.* The
finding is a row of tracker #622.

Closes a gap of
[0215](0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md):
offline, `/household` showed two lines that opened with the same sentence.

## Context

0215 put one offline line in the shell and let two pages keep a line of
their own for what the shell's sentence does not say. `/ai`'s says a
scanned image will be queued. `/household`'s read:

> *You're offline. What's shown may be out of date, and household changes
> need a connection.*

under the shell's:

> *You're offline. What's shown may be out of date, and changes are saved
> when the connection returns.*

Both are polite status regions, so a screen reader was told twice. And the
second half of the shell's sentence is not true of that page: every
household action is refused offline before it writes
([household.md](../household.md)).

## Decision

### The page keeps only what the shell does not say

`household.offline` is now *Household changes need a connection.*, in en,
ja and tc. It stands where it stood, in `p.household-offline`, a status
region of the page's own, while the page is offline.

### The shell's line follows the route

A route whose changes need a connection carries `offlineWrites: false` in
its data. `/household` does, and no other route. On such a route, and on
any route under it, `app-offline-line` reads `shell.offlineNoSave`: *You're
offline. What's shown may be out of date.* Everywhere else it reads
`shell.offline`, as before.

The component reads the whole chain of routes down to the page shown, not
the last route's data. The router hands a parent's data down only from a
route with no path or no component, and `/household/:hid` stands under a
route that has both.

The words follow a navigation made while offline, in the same region: the
line is recomputed on each `NavigationEnd`.

### Where it is held

- **The line.** `offline-line.component.spec.ts`, *on a page that saves
  nothing while offline (#641)*: the shorter sentence on a marked route
  and on its child, the full one on any other, in en, ja and tc; the words
  changing in the same region with a navigation made while offline; and
  *marks the app's own household route, and no other, as one that saves
  nothing offline*, over the real route table.
- **The page.** `household.component.spec.ts`, *in the catalogs' words,
  under the shell's line that says the app is offline (#641)*: in each
  language the page's line says only that household changes need a
  connection, without saying offline again or promising a save.
- **On the emulators.** `page-states.smoke.spec.ts`, in its offline case:
  the shell's line holds exactly `shell.offline` on `/budgets`, exactly
  `shell.offlineNoSave` after a move to `/household` made while offline,
  and `shell.offline` again back on `/budgets`. The smoke lane serves
  keys, not sentences, so the sentence itself is the unit specs' to count.
- **In a browser.** Journey 185 in [../e2e.md](../e2e.md), run on the
  emulators in the desktop browser pane, out of view, and read from the
  DOM, offline being the browser's own event. Its four steps passed, in
  en, ja and tc at 320 by 640 and at 1024 by 768, both at text size 1.3.
  Not read: a household change tried offline, and the SDK's network
  turned off for real.

## What was rejected

- **Changing the page's line alone.** The issue allowed it. *You're
  offline* would be said once, and the shell would still promise, on that
  page, a save that cannot happen.
- **Removing the page's line.** The shell's shorter sentence does not say
  that household changes need a connection.
- **Dropping the promise from the shell's sentence everywhere.** On every
  other page a change made offline is queued, and 0215 chose to say so.

## Consequences

- Offline, `/household` shows two lines that say two things.
- A new page whose changes need a connection marks its route
  `offlineWrites: false` and says why in a status region of its own.

## Departures from the issue and the plan

None.

## Known gaps

- **`household.errors.offline` still opens with *You're offline*.** It is
  the notice an action raises when it is refused offline, *You're offline.
  Household changes need a connection.*, not a line that stands on the
  page, and it was left as it is.
  *Closed by
  [0284](0284-five-small-holds.md):
  the error has the page line's own words.*
- **Only the household route is marked.** An action elsewhere that is
  refused offline, as a split is (0215), still stands under the shell's
  full sentence.
- **The mark is the route's, not the action's.** The shell cannot tell a
  page on which some changes are queued and some refused.
- **Not heard:** what a screen reader says as the words change with a
  navigation. The region and its contents are read in the DOM.
