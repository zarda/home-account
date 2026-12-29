# 305. The introduction is measured in the background, and a browser that opts out is counted apart

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #711, #520

Reference documentation lives in
[../analytics.md](../analytics.md) and
[../landing.md](../landing.md).

The introduction at `/welcome/`
([0304](0304-a-visitor-who-is-not-signed-in-is-shown-an-introduction-three-static-pages-beside-the-app.md))
exists to bring visitors to the app, and whether it does is a number
nobody had: how many people read it, and how many of them go on to sign
in. It is now measured with the app's own Google Analytics property, with
no banner and no notice on the page, which is the owner's decision. A
browser that sends an opt-out signal is not sent to Google and is counted
in a tally of the site's own. A new account is reported by the app as
`sign_up`.

Amends [0004](0004-tier-gated-analytics.md): its rule that a signed-out
surface is never measured now holds for the app and not for the
introduction.

Keeps 0004's tiers inside the app, and
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)'s
typed taxonomy, which `sign_up` joins.

## Context

Inside the app, collection follows the account's tier, and with no
account there is none (0004). The introduction has no account by
definition. The owner was told that measuring it with no consent sets
analytics cookies for visitors in the EU and the UK without the notice
those rules ask for, and chose no banner and no notice.

## Decision

**The page's script.** `landing/analytics.js` is served only when the
build has a measurement id. It appends Google's tag after the page's
`load` event, so the tag never delays the words or the pictures. Every
advertising use is denied by consent defaults and both ad signals are
off, as in the app. The page is reported by its origin and path, with the
`utm_` parameters and nothing else of its query. A press of one of the
three sign-in links sends `landing_cta` with `placement` (`header`, `hero`
or `closing`) and `lang` (`en`, `ja` or `tc`), both from fixed lists. The
script draws nothing: blocked or failed, the page is the same.

**A browser that opts out.** Where `navigator.globalPrivacyControl` is
true or Do Not Track is `1`, the script loads no tag and sends nothing to
Google. It sends one request instead, to Firestore's REST API, raising
`landingTally/{year-month-day}` (UTC, no leading zeros) by one under the
page's language, once per tab. The request carries no cookie, no
identifier and no referrer, and the document holds three counts and
nothing else.

**The rule.** `firestore.rules` lets a client with no sign-in raise one
of `en`, `ja` or `tc` by one, or start it at 1, on the document named for
the current UTC day. No other field, day or step, no delete, and no read
by any client: the figures are read in the console. The rule deploys in
the same job as Hosting, so a page never meets a rule that is not there
for longer than that job.

**A new account.** The sign-in page sends `sign_up` when the sign-in
wrote the account its profile. `AnalyticsService` holds it until
collection is on for that account, since an event handed to the transport
earlier is dropped, and forgets it if another account is signed in by
then. The page and the app share an origin and a property, so a visitor's
session carries from the introduction into the app with no marker in the
address.

## The exposure that is accepted

A visitor in the EU or the UK gets analytics cookies from the
introduction with no consent asked. That is not what the ePrivacy rules
and the GDPR allow. Either of these closes it: a consent banner on the
page that holds the tag until it is answered, or loading the tag only
outside those regions, which needs the visitor's region from a header a
function or the CDN supplies. Neither is built. #520 is the open issue
this belongs with.

## Alternatives rejected

- **No measurement on the page.** The page's purpose could not be judged.
- **A consent banner.** Declined by the owner.
- **Counting opted-out browsers in Google Analytics without cookies.** It
  still sends the visit to Google, which is what the signal asks not to
  happen.
- **An HTTPS function for the tally.** It would work, and it is the
  fallback if the rule ever proves too loose. The rule needs no new
  deploy unit and no cold start.

## Consequences

- The tally is a rough count. Rules cannot limit how often a client
  writes, so a script can inflate it; nothing is decided from it but
  roughly how many visits Google Analytics does not see.
- A visit that crosses midnight UTC between the page's clock and the
  server's is refused and not counted.
- `placement` and `lang` need custom dimensions in the Google Analytics
  console before they can be read in a report, and `sign_up` needs
  marking as a key event there. Both are console work
  ([../deploy.md](../deploy.md#first-run-checklist)).
- The app's own unresolved regional caveat (0004) is unchanged.
