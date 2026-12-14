# First-run onboarding

A three-pane welcome that opens once per account, explains the three ways a
transaction gets into the app, and offers to start one. It is deliberately a
small feature; almost all of its complexity is in deciding whether this launch
is a first run at all. The About page can replay it at any time.

The reasoning and the rejected alternatives are in
[ADR 0072](ADR/0072-onboarding-runs-once-and-never-against-a-fallback-profile.md)
for the automatic run, and
[ADR 0076](ADR/0076-the-welcome-replays-on-request-and-a-first-login-speaks-the-browsers-language.md)
for the replay.

## The flow

| Pane | What it says |
|---|---|
| 1 | What the app is for, and that it starts with a single transaction |
| 2 | The three ways money gets in: by hand, by camera, by import |
| 3 | Start with one — **Add a transaction** and **Scan a receipt** |

The footer carries a `1/3` indicator, **Back** from pane 2 on, **Skip** until
the last pane, and **Next** / **Done**. The header carries the usual close-X.
**Each step holds one filled primary.** On panes 1 and 2 it is **Next**, a
filled button; on pane 3 it is **Add a transaction** in the pane's body,
and **Done** in the footer is a stroked button, as **Scan a receipt** is, so
the reader is not offered two filled buttons at once. **Back** and **Skip**
are text buttons. The footer takes the padding, gap
and top line every dialog's action row shares, and is left out of the phone
stack by name (`.onboarding-actions`), so its step count stays beside its
buttons ([ADR 0250](ADR/0250-a-dialogs-actions-share-one-look-and-one-row.md); [layout.md](layout.md#the-action-row)).
The panes differ in height, so the content keeps a floor
(`min-block-size: 180px`) and the footer does not jump as the reader steps
through them.

The outline is the dialog's title, `onboarding.title`, an `h2` through the
shared dialog header, and each pane's title an `h3` under it
(`onboarding.welcomeTitle`, `onboarding.waysTitle`, `onboarding.startTitle`),
one pane at a time
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).

**Focus moves on when its button gives way.** On the last pane **Next**
gives way to **Done**, and on the first **Back** is not offered, so pressing
Next into the last pane or Back into the first used to take focus with the
button and leave it on the page, with Done three Tabs on. `next()` and
`back()` now hand focus to **Done**, or to **Next**, through
`focusWhenRendered` with `onlyIfDropped`: where the button stays, it keeps
focus, and focus the reader put elsewhere is left there (the audit's row
A37 in
[ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md);
the helper is
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)'s).

The indicator is a `role="status"` region, which does two jobs at once. It is a
polite live region, so advancing a pane — which otherwise swaps the content
silently while focus stays on **Next** — announces itself. And it is a role
that *permits* an author-supplied name, which a bare `<span>` is not: a
`<span>` maps to `generic`, whose name from author is prohibited, so an
`aria-label` on it may be dropped outright. What is announced is the localized
`onboarding.stepOf` sentence ("Step 2 of 3"), rendered into the region as
visually hidden text (`a11y.visually-hidden`, the app's one clip); the `1/3`
glyph beside it is `aria-hidden`, or the same fact would be read twice.

`OnboardingDialogComponent` holds a `stepIndex` signal and renders `@if` panes
— not a `mat-stepper`. Nothing else in the app puts a stepper in a dialog, its
header would duplicate the footer's own step count, and the computed view
guards (`isFirstStep`, `isLastStep`, `canSkip`) are the in-dialog idiom
`AiSearchDialogComponent` already uses.

The two calls to action close the dialog with a result — `'add'` or `'scan'` —
and `OnboardingService` runs it in `afterClosed()`, never over the closing
dialog: the quick-add dialogs are the same `MatDialog` surface and would stack
on a welcome still animating out. Both go through `QuickAddService`, like every
other add-transaction entry point in the app (see
[shortcuts.md](shortcuts.md)).

## The flag

`UserPreferences.onboardingCompleted?: boolean`. Absent means not yet
completed. It is written through `AuthService.updateUserPreferences`, which
sends the dotted field path `preferences.onboardingCompleted` so nothing else
in the map is touched.

**Every close path writes it** — Done, Skip, the close-X, the backdrop, Escape.
A first-run dialog that can come back is a nag, and every "did they really mean
it?" branch is a way for it to come back.

A failed write is swallowed with no toast. The flag stays absent and the next
launch offers the welcome again; the retry is the construction.

No rules change was needed: `preferences` is validated as a map, not field by
field. `firestore-rules.smoke.spec.ts` pins that the dotted update is accepted.

## The gate

This is the part worth understanding before changing anything here.

`OnboardingService.shouldShow` is a computed:

```ts
const user = this.auth.currentUser();
if (!user) return false;
if (this.auth.profileDegraded()) return false;
if (user.preferences?.onboardingCompleted === true) return false;
return this.attemptedFor() !== user.id;
```

**`!profileDegraded()` is the interesting clause.** When the profile read fails
— an offline launch, a rules or quota error — `AuthService` keeps the session
alive on an in-memory fallback built by `buildNewUserProfile()`: it carries
`DEFAULT_USER_PREFERENCES`, so no `onboardingCompleted`, and a `createdAt` of
*now*, whatever the account's real age. See
[auth.md](auth.md) under *The degraded profile*.

Field by field, that fallback is indistinguishable from a brand-new account. So:

- Reading it would greet a two-year-old account as a stranger.
- The write that followed would target a document this session never read.

A degraded session therefore shows **nothing at all** and waits. That costs
nothing: `AuthService`'s retry effect clears `profileDegraded` when the real
profile arrives, `shouldShow` is a computed watched by an effect in
`MainLayoutComponent`, and it becomes true at that moment — or stays false,
because the real preferences already carry the flag. There is no heuristic
standing in for the answer, because the answer arrives on its own.

**`attemptedFor` is keyed by uid**, not a bare boolean. An account switch inside
one session is a different first run and re-arms; a degraded→recovered
transition for a uid already welcomed does not re-open the dialog. It is set
*before* the dialog opens, not in the close callback — opening is what makes a
second read of `shouldShow` re-entrant, and the guard has to be standing by
then or two welcomes stack.

## Where it is wired

`MainLayoutComponent`'s constructor, in an effect:

```ts
effect(() => {
  if (this.onboarding.shouldShow()) {
    this.onboarding.show();
  }
});
```

The authed shell, not the app root: `/login` and `/lock` are top-level routes
outside this layout, and `authGuard` has already waited out
`AuthService.isLoading` before routing here. An effect rather than a one-shot in
`ngOnInit`, because a launch that started degraded becomes eligible only later,
with the shell already mounted.

This is the only place `shouldShow` is read. The About page's replay card
calls `show()` directly — see *Seeing it again* below.

## Empty states

#83's other half, finished by #577. `EmptyStateComponent` has always accepted
`actionLabel`, `actionIcon` and an `(action)` output, and an empty state now
passes them wherever the action exists:

| Surface | Action |
|---|---|
| Transaction list (empty, **and** filters matching nothing) | **Add Transaction**, via `QuickAddService` |
| The dashboard's recent transactions | **Add Transaction**, by `/transactions?action=add` |
| The dashboard's donut; Reports' Trends, Monthly and Category Breakdown | **Add Transaction**, via `QuickAddService` |
| Budgets, Recurring and Goals | **Add Budget**, **Add recurring**, **Add Goal**: the word the tab's own header button carries, into the same form |
| The dashboard's Upcoming Bills and Reports' Forecast | **Add recurring** (`settings.addRecurringShort`), which opens `/budgets?tab=recurring` |
| `/search-history` | **Open Smart Search**, via `SmartSearchOpenerService`, the door the header's button uses |
| Import history, the category manager | **Start Import**, **Add Category** |

The transactions CTA is shown for both empty cases on purpose: when a filter
matches nothing, adding a transaction is still the one action worth offering,
and the filter controls are already on screen.

The two cases are worded apart (#578). An account that holds no transaction
reads *No transactions yet* over *Add your first transaction to get
started.* (`transactions.noneYet`, `transactions.noneYetHint`), whatever
its filters hold; an account with rows and an empty list keeps *No
transactions found* and the adjust-filters sentence. The page tells the two
apart by its read of the oldest row
([one-shot-reads.md](one-shot-reads.md#the-oldest-row-read-is-also-whether-the-account-holds-a-row)).
The dashboard's Recent Transactions card takes the same title.

The empty states left without a button have no action to offer where they
stand: an offline or a failed read, a period or a month that holds nothing
to count, and the insights that need more history.

Every title is in sentence case in en (*No recurring transactions*, not *No
Recurring Transactions*): `empty-state-titles.spec.ts` lists the keys the
templates pass as a title and holds each to it, a name such as *AI* aside.
The same spec holds the sentence under each title to a terminal mark in en,
ja and tc, or to a colon for the one sentence that opens a list
(`insights.gettingStartedBody`). A new empty state adds its keys to those
lists.

An empty state is one of five states a page can be in;
[page-states.md](page-states.md) has the others, and
[ADR 0216](ADR/0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md)
the reasoning.

Budgets, Recurring and Goals name what is loading on their spinner
(`budget.loading`, `settings.loadingRecurring`, `goal.loading`), as the other
pages do, and the Budgets page is headed with the word the nav gives it,
*Budgets* (`budget.title`).

## The greeting on a first visit

The dashboard behind the welcome greets too, and a first visit is not
welcomed *back*. The stored flag cannot tell the two apart: it is written as
the welcome closes, and a degraded profile lacks it whatever the account's
age. So `OnboardingService` keeps a latch for the page load:

- `firstVisitFor`, a read-only signal: the uid `show()` opened the welcome
  for *as a first run*, or `null`. `show()` reads `shouldShow` before it
  marks the attempt, and latches only when that was true, so a replay from
  About and a degraded session, where `shouldShow` is false, never set it.
- `isFirstVisit`, a computed: the latch names the account signed in.

`DashboardComponent.greeting` passes `isFirstVisit()` to `welcomeGreeting`
([i18n.md](i18n.md#a-person-with-no-name)), which then reads
`common.welcomeFirstNamed` (*Welcome, {{name}}*, ようこそ、{{name}}さん,
歡迎，{{name}}) or `common.welcomeFirst` with no name, in place of
`common.welcomeNamed` and `common.welcome`. The greeting stays *Welcome,
Robin* for the rest of that page load, after the welcome has closed and the
flag is written, and reads *Welcome back, Robin* from the next load on. A
write that failed leaves the flag absent, so the next load is a first run
again, greeting included.

## Seeing it again

**About → Replay welcome.** The About page carries a card between Privacy and
Feedback, keyed under `about.welcome.*`, whose button is one line of component:

```ts
onReplayWelcome(): void {
  this.onboarding.show();
}
```

`show()`, not `shouldShow()`. The replay is **unconditional on purpose**:
someone tapping a button labelled *Replay welcome* is asking for the dialog,
not asking whether they still qualify for a first run. The gate goes false the
moment the first run completes, which is exactly when this button starts being
useful — gating on it would make it do nothing for everyone it is for.

A replay runs the whole of `show()`, and that is the right behaviour in every
part:

- `attemptedFor` is set to the uid again — ordinarily the value it already
  holds, and in any case a write that can only push `shouldShow` further
  towards false.
- **Every close still persists the flag**, exactly as on the first run. It is a
  dotted single-field write of a value that is already `true`, so replaying
  cannot un-complete the first run and cannot arm an automatic one.
- The two calls to action still return `'add'` / `'scan'` and still open the
  quick-add dialog after the close.

One caveat: `show()` has no `profileDegraded` guard. The dialog reads nothing
but its own `MatDialogRef`, so it renders fine on a degraded session — but the
flag write then targets a document this session never read, and is swallowed
if it is refused. See [ADR 0076](ADR/0076-the-welcome-replays-on-request-and-a-first-login-speaks-the-browsers-language.md).

### The scripted alternatives

The replay card shows the dialog, not the first run. To exercise the **gate**:

1. **The user document.** In the Firebase console (or the emulator UI), open
   `users/{uid}` and delete the `preferences.onboardingCompleted` field — or
   set it to `false`; the check is `=== true`. Reload the app, and the welcome
   arrives the way a new account gets it.
2. **A fresh account** is the honest test: sign in with an account that has
   never run the app, and the welcome is what it sees.
3. **The dialog alone**, without the gate, is
   `OnboardingDialogComponent` — its spec constructs it directly and steps
   through the panes, which is the quickest way to iterate on copy.

Note that clearing the flag on a device whose session is degraded still shows
nothing automatically. That is the gate working; get the profile to load
first. The About card still opens the dialog there, because it never asks.

## What is tested

- `onboarding.service.spec.ts` — the gate in every combination: no user, a
  degraded profile, a completed flag, a second read in the same session, an
  account switch, a degraded→recovered transition for a uid already welcomed.
  It also asserts that each close reason persists the flag and that the two
  results reach `QuickAddService` after the close.
- `onboarding-dialog.component.spec.ts` — the pane sequence, the Back/Skip/Done
  visibility rules, the step indicator, and the two result values; the
  outline, "heads the welcome h2 and each pane h3"; and the two hand-offs,
  "keeps focus on Next to the middle step, then hands it to Done as Next
  gives way to it on the last" and "keeps focus on Back to the middle step,
  then hands it to Next as Back gives way on the first"; one filled button
  a step, "holds Add a transaction as the one filled button on the last
  step, Done stroked beside it", with the last step's order of focus kept;
  and the footer's shared row, left unstacked under the phone rule, each
  button at its own width.
- `main-layout.component.spec.ts` — that the shell watches `shouldShow` and
  calls `show()`.
- `about.component.spec.ts` — that the replay card renders with its translated
  button and that a click reaches `OnboardingService.show()`.
- `transaction-list.component.spec.ts` and `goals.component.spec.ts` — the
  empty-state CTAs reach the right dialog.
