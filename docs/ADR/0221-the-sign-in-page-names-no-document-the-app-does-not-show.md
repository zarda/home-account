# 221. The sign-in page names no document the app does not show

**Status:** Accepted, implemented · **Date:** 2026-12-07 · **Issues:** #582

Reference documentation lives in [../routes.md](../routes.md),
[../auth.md](../auth.md), [../analytics.md](../analytics.md),
[../i18n.md](../i18n.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

The notice under *Sign in with Google* no longer asks the reader to agree to
a Terms of Service and a Privacy Policy that the app never shows. It now
says what About's privacy card already says, in two sentences: *Your records
are kept in your own account and are never sold or shared. Anonymous usage
statistics are part of the free plan.* Its key is renamed from
`auth.termsNotice` to `auth.signInNotice`. No `/terms` or `/privacy` route is
added. The finding is draft F19 of the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
read as row A52.

## Context

Read on 2026-11-21 on `/login` at 375px, dark, English: the card's footer
read *By signing in, you agree to our Terms of Service and Privacy Policy.*
as plain text. Nothing on `/login`, or anywhere in the app, linked to or held
either document. The page holds one control, *Sign in with Google*, and the
audit's name probe listed no other. ja and tc made the same promise.

The nearest thing to a policy is About's privacy card, *Your data stays
yours*, a summary that says records stay in the reader's own account and are
never sold or shared, and that anonymous usage statistics are part of the
free plan
([0004](0004-tier-gated-analytics.md)). `/about` is inside the signed-in
shell, so a reader on `/login` cannot open it.

#582 left the choice to the owner: supply the two documents and link them
where a signed-out reader can open them, or reword the notice so it names
nothing the app does not show.

## Decision

### Reworded, not linked

The owner chose the rewording. The notice names no document, and states the
two facts About's card states:

| Catalog | `auth.signInNotice` |
|---|---|
| en | *Your records are kept in your own account and are never sold or shared. Anonymous usage statistics are part of the free plan.* |
| ja | *記録はご自身のアカウントに保存され、販売や共有されることはありません。匿名の利用統計は無料プランに含まれます。* |
| tc | *您的紀錄儲存在您自己的帳戶中，絕不出售或分享。免費方案包含匿名使用統計。* |

ja and tc say the same in the voice of About's privacy card. The footer
stays plain text in `mat-card-footer`, at the card's small muted size, and
the page keeps its one control.

### The key is renamed

`termsNotice` would name what is gone, so the key is `auth.signInNotice` in
`login.component.html` and in all three catalogs, and `auth.termsNotice` is
removed from each.

### No document route

No `/terms` or `/privacy` route is added, and nothing on the sign-in page
links anywhere. If the documents are written, they need routes outside the
signed-in shell, so a signed-out reader can open them, and the notice would
then link each in the reader's language. What a privacy policy would state
about usage statistics is being settled in two open issues: #520, on
consent beside a paid plan for readers in the EU and the UK, and #127, on
what the App Store is told. Neither asks for the documents themselves.

### Where it is held

- **The page.** `login.component.spec.ts`, *its notice, which names no
  document the app does not show*, on the real template: for each of en, ja
  and tc the footer reads that catalog's `auth.signInNotice` and contains
  neither document's name in any of the three languages; no catalog keeps
  `auth.termsNotice`; and the page has exactly one control, the Google
  sign-in button.
- **The catalogs.** `npm run i18n:check` resolves the key in all three.
- **In a browser.** Journey 151 in [../e2e.md](../e2e.md).

## What was rejected

- **Writing a Terms of Service and a Privacy Policy now.** They are legal
  documents the owner has not written, and what the second would say about
  usage statistics depends on #520 and #127.
- **Linking About's privacy card.** `/about` is behind the sign-in guard, so
  the link would lead a signed-out reader back to `/login`; and the card is a
  summary, not a policy.
- **Removing the notice.** The two facts it now states are worth reading
  before a first sign-in, and are what the app's privacy card says.
- **Keeping the key `auth.termsNotice`.** A key that names terms would
  invite the old words back.

## Consequences

- The sign-in page promises nothing it cannot show.
- A reader learns, before signing in, that their records stay in their own
  account and that the free plan includes anonymous usage statistics.
- A change to About's privacy card, or to what the free plan collects, now
  has a second place to change: this notice.

## Departures from the issue and the plan

None. The issue offered the rewording as one of two choices.

## What the browser runs found

One run on 2026-12-07 against the emulators (journey 151 in
[../e2e.md](../e2e.md)): on `/login` at 320px in English the notice stood
inside the card at 12px with no overflow, beside the one control. At text
size 1.3, set by hand, each of en, ja and tc read at 15.6px with no overflow
and no clipping, the card ending inside the 700px view. No catalog the app
served held `auth.termsNotice`.

## Known gaps

- **There is no Terms of Service or Privacy Policy.** If the owner supplies
  them, each needs a route a signed-out reader can open and a link from this
  notice in the reader's language; #582's other choice still describes that
  work.
- **The notice and About's privacy card say the same thing in two keys.**
  Nothing holds them to each other.
- **Not driven in a browser:** a screen reader reading the footer, and any
  device.
