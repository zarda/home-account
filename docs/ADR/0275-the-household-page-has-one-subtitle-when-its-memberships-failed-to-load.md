# 275. The household page has one subtitle when its memberships failed to load

**Status:** Accepted, implemented · **Date:** 2026-12-23 · **Issues:** #685

Reference documentation lives in [../household.md](../household.md),
[../page-states.md](../page-states.md), [../testing.md](../testing.md)
and [../e2e.md](../e2e.md).

When the memberships read fails, `/household` shows one box, *Your
households couldn't be loaded.*, and no switcher. The line under the
page's title then read one of two things, by how the read had failed.
After a failure that followed an answer, a client that shut down under a
household on show say, it kept the member's line, *The transactions its
members share, and its own budgets and goals*, with no household named
above it. After a failure before any answer it showed the general line,
*Share the transactions you choose with the people you live with*. Both
now show the general line. The finding is a row of tracker #622, from its
follow-up bundle #685: the in-view reading of journeys 202 and 203 wrote
it down.

Amends
[0267](0267-a-failed-memberships-read-is-unavailable-not-none.md) and
[0269](0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)
on the one thing neither decided, the line under the title while the
memberships read stands failed.

Keeps 0267's status, sentence, *Retry* and *Reload page*, its hidden
switcher and its kept address, and 0269's reading of a refusal. Adds no
string.

## Context

`household.component.html` gives the page header one of two keys:

- `household.subtitle`, the general line, for the set-up view and for an
  account with no household to choose;
- `household.memberSubtitle`, the member's line, otherwise.

The test was `view() === 'setup' || choices().length === 0`.

0267 made a failed memberships read `unavailable` and had the service
keep what the index last answered. So `choices()` is empty when the read
failed before any answer and holds the last answer when it failed after
one, and the two failures drew two lines. 0267 also hides the switcher
while the read stands failed, since a choice made from what the index
last answered would act behind the notice. With the switcher hidden,
*its members* in the member's line names nothing.

The in-view reading of 2026-12-23 met both: the member's line after a
real client shutdown, and the general line under the stand-in that
refuses the read. #685 lists it.

## Decision

The general side of the test gains `membershipsFailed()`:

```
view() === 'setup' || choices().length === 0 || membershipsFailed()
  ? 'household.subtitle' : 'household.memberSubtitle'
```

- **While the memberships read stands failed** the line is the general
  one, whatever the index last answered.
- **Once the memberships are heard again**, by a *Retry* or a reload, the
  member's line is back with the switcher.
- **A household's own read that fails** is another state: the memberships
  answered, the switcher still shows and still names the household, and
  the member's line stays.

No string is added or changed, in any language.

### Where it is held

`household.component.spec.ts`, under *HouseholdComponent*, in the
describe *the line under the title while the page is unavailable*, four
cases:

- *is the general one once the memberships read failed after it answered,
  no household being named above it*, the case the change turned;
- *is the general one when the memberships read failed before any answer
  (pin)*;
- *stays the member's when one household's own read failed and the
  switcher still names it (pin)*;
- *is the member's again once the memberships are heard*.

On the emulators, `failed-reads.smoke.spec.ts`, under *a read that fails,
on the pages that own up to it (emulator smoke test)*. Its helper
`expectMembershipsUnavailable`, which the memberships cases call, now
also holds the line under the title to `household.subtitle`. And a new
case, *keeps the line under the title naming no household's members when
the client shuts down under a page that had drawn the household*, shuts
the client down under a page that had drawn the household, the one road
on which the memberships are kept while their read has failed. It was run
against the template before the fix and failed, reading
`household.memberSubtitle`.

## Consequences

- The unavailable household page reads the same under its title however
  the memberships read failed.
- The file holds twelve emulator cases, four of them on `/household`'s
  memberships read, the rules' refusal among them.

## What the browser runs found

Journey 211 of [e2e.md](../e2e.md), read on 2026-12-23 at 1024 by 768 on
the tree at `abb450a5`, on the emulators as Alex, owner of *Chen home*.
The window was reported off screen for the whole run, so it
was not read in view: what is read is the model and the DOM, with real
clicks that landed.

**A real shutdown.** With the member view drawn, the member's line and
the *Viewing household* switcher showing, the origin's Firestore
IndexedDB database was deleted from the open page. Within three seconds
the page showed *Your households couldn't be loaded.* with *Reload page*,
the only button, no member view, no set-up form and no switcher, and the
line under the title read *Share the transactions you choose with the
people you live with*. A real click on *Reload page* loaded a new
document with the member view, the member's line and the switcher.

**A refusal, by a stand-in.** The household service's own
`indexListenerFailed` was called with a `permission-denied`: the box with
*Retry* alone, and the general line. In Japanese the line read
「選んだ取引を一緒に暮らす人と共有」 beside 「世帯の一覧を読み込めませんでした。」 and
「再試行」; in Traditional Chinese 「與同住的人分享你選擇的交易」 beside
「無法載入家庭清單。」 and 「重試」. A real click on *Retry* brought the member
view, the member's line and the switcher back, with focus on the
overview's heading.

Not read: Japanese and Traditional Chinese on the real shutdown; a
household's own read failing with the switcher shown, which the spec
holds; a phone's width; and the journey in view.

## Known gaps

- **Japanese and Traditional Chinese were read under the stand-in only.**
  The line is one key either way.
- **A household's own failed read keeps the member's line**, by decision:
  the switcher names the household there.
- **The refusal in the journey is a stand-in in the page**, as journey
  203's is; the rules' own refusal is read by the emulator case alone.
- **Not read in view, and not driven on a device.**
