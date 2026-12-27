# Bill and budget reminders

The app can raise a notification when a recurring bill is about to fall due,
when a budget has crossed its alert threshold, or on Monday morning to say
last week's recap is ready. All three are **local** notifications — raised by
the device, from figures the device already computes. There is no push, no
server, and nothing scheduled anywhere but on the phone in your hand.

The short version: **reminders are an opt-in you give once per account and a
permission you give once per device, and everything about their delivery is
per-device.** Two devices signed into one account each remind independently.

`ReminderService` is the app's only scheduler, which is why the recap's nudge
is raised here rather than by the recap itself — everything pending has to be
produced by one pass, or the pass would retire what the other booked. The
recap's own opt-in, card and figures are in
[weekly-recap.md](weekly-recap.md).

Why the record of what has already been raised lives on the device rather than
in Firestore, and what was rejected on the way, is in
[ADR 0092](ADR/0092-a-reminder-fires-once-and-the-record-of-it-lives-on-the-device.md).
Why each notification carries the path its tap opens, and why the recap nudge
waits for a week with news, is in
[ADR 0167](ADR/0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md).
This document is the part you need when turning them on, working out why one
did or did not arrive, or changing the service.

## Turning them on

**Settings → Profile → Bill and budget reminders**, between the app lock and
the weekly recap. Free tier, so there is no entitlement gate; the only gate
is the operating system's.

The switch asks for the OS permission **first** and stores the preference
second, both inside the click. That order is not cosmetic. Neither platform
raises its permission prompt outside a user gesture, and the sweeps deliberately
never ask, so a request that does not happen on that click never happens at all
— an opt-in stored after a refusal would be an account that has asked for
reminders it can never receive. A refusal therefore stores nothing, says why,
and puts the switch back.

Turning the switch off stores the opt-out without prompting, and **retires
whatever the operating system is still holding** before it stores anything. On
the installed app that matters: a sweep may have booked a month of reminders
ahead of time, no bill sweep runs once the preference is off to retire them,
and without the cancel the switch would leave them arriving for weeks with
nothing in the app able to stop them. Cancelling before the write rather than
after it means a write that fails still leaves the user's "stop" acted on.
The cancel first stands down every pass still running: the preference only
reads "off" once the server acknowledges the write, so a pass that woke from
the recap gate's read in between would otherwise book again what the cancel
retired.
Signing out cancels the same way, under the departing account — otherwise
"Rent is due in 3 days" fires on a device nobody is signed into, naming its
bill.

**The opt-out then sweeps**, because the cancel above empties the pending set
the recap's nudge rides in too. An account that keeps the weekly recap needs
that nudge re-booked, and the sweep does it from the stored preferences —
cancelling outright when neither preference is left on.

A granted opt-in sweeps immediately, so the first reminders arrive with the
click rather than at whatever later moment the service's own effect would have
reached.

`enableReminders` on the user's `preferences` map is the stored value. Absent
means off, and only a literal `true` counts as on — `firestore.rules` validates
`preferences` only as a map, so a foreign client can put any JSON on that key.

## When a sweep runs

| Trigger | What it does |
|---|---|
| App start | the service is constructed by an app initializer, so the sweep exists without a page having to reach it |
| `visibilitychange` back to visible | WKWebView fires this when the installed app returns to the foreground, so one handler covers native and web |
| Either settings toggle | an explicit sweep, deliberately outside the debounce |
| Closing the recap card | an explicit sweep too, so a nudge booked for the week just put away is retired with the click |
| An add or update this device saves into a week the recap gate called quiet | an explicit sweep, past the debounce, so the expense that gives the week news books its nudge ([below](#the-weekly-recap-nudge)) |

**The gate is either preference.** Reminders on, the weekly recap on, or both
— any of those sweeps. Both signals are read on every pass rather than
short-circuited, because an effect only re-runs for the signals it actually
read, and a gate that stopped at reminders would never notice the recap being
switched on.

A sweep does nothing until an account whose preferences ask for one of them
has loaded, so a cold start and a signed-out session raise nothing and open no
listener.
Automatic sweeps are debounced to one per five minutes: each may open and
close a Firestore listener, and flapping between two browser tabs fires
`visibilitychange` every time. A toggle's own sweep skips that debounce —
otherwise turning a preference on within five minutes of an app-open sweep
would appear to do nothing.

**`sweep()` means "make what the operating system holds match the
preferences".** It is one pass with two outcomes:

- **Either preference on** — produce the set the preferences ask for, deliver
  it, and retire everything pending that this pass did not produce.
- **Both off** — close any listener still open, then cancel everything
  pending. Not an empty set through the sweep: that path would open a listener
  and read a month of occurrences for an account that asked for neither.

Closing the listener first is load-bearing on both branches. One left waiting
for its first snapshot delivers after the cancel and books bills the cancel
had just retired.

**A recap-only sweep never opens the recurring listener at all.** That
listener reaches Firestore through `getRecurring()`, which refreshes shared
state as a side effect, and reading a month of occurrences for a pass that
cannot produce a single bill would be a background path rewriting the UI's
state for nothing.

## Bill reminders

A recurring rule carries `remindDaysBefore`: **absent means no reminder, and
zero means on the day.** See [recurring.md](recurring.md#reminders) for the
picker and the field.

The sweep reads the next occurrences the same way the dashboard's Upcoming card
does, over a window wide enough for the longest lead the picker offers. For
each rule:

- An occurrence **already past its date** is skipped. It is owed, not upcoming
  — the catch-up's business — and warning about it would say the wrong thing.
  (The Upcoming card still shows it; see
  [ADR 0091](ADR/0091-the-upcoming-card-reads-the-live-schedule-not-the-ledger.md).)
- An occurrence **inside its lead window** produces an immediate reminder, at
  most one per rule. A daily rule with a month's lead has all 31 of its
  occurrences inside their windows at once.
- An occurrence **beyond its lead window** produces a scheduled reminder for
  09:00 local on its reminder day — again at most one per rule, the nearest.
  The 09:00 is built from that day's own local parts, so a lead spanning a DST
  change still lands at 09:00 rather than an hour out.

The stored lead is rounded and clamped to 30 days on read. `firestore.rules`
accepts any non-negative whole number with no ceiling — deliberately, so a
restore of a rule written by any build still validates — so a foreign client
can leave a fraction or a decade in the field.

**The bill copy uses `{{count}}` on purpose.** `t()` selects a plural form only
when the parameter is named exactly `count`; called `days` or `n`, the key
would resolve to nothing and `t()` would return the key itself.

## Budget reminders

A budget over its alert threshold produces one reminder per severity per
period. The alert stream is `BudgetService.budgetAlerts()`, the same computed
the in-app alert banner reads, consumed through an effect rather than a
subscription of its own — a subscription would make the reminder service a
second driver of the `freshenSpent` recalculation writes.

**The consequence is worth knowing:** `budgetAlerts()` is computed off the
`budgets` signal, and only a `getBudgets()` subscriber fills it. So a budget
reminder can only be raised in a session where some page has loaded budgets.
The dashboard landing route does, which in practice means every session — but a
session that went straight to Settings and stayed there would raise none.

An alert with no `spentPeriod` stamp is skipped rather than raised. Without the
period the spend was computed for there is nothing to scope the "already sent"
decision to, and one alert would repeat into every period it survives into.
Budget documents written before that field existed land here.

## The weekly recap nudge

One notification, *Your weekly recap is ready*, at **09:00 local on Monday**.
It announces the card described in [weekly-recap.md](weekly-recap.md) and
carries no figures — a notification carrying last week's spending puts an
account's finances on a lock screen.

It is produced by the same sweep, as one more prepared reminder in the set the
pass hands to delivery. That is the whole reason it lives here: the stale
cancel retires everything pending the pass did not produce, so a nudge booked
by any separate path would be retired by the next bill sweep.

- **Always scheduled ahead, never immediate.** It announces a card; one raised
  as the app opens would name a week the user is already looking at. So it is
  **installed-app only** — the web path skips anything carrying a scheduled
  moment, and a browser gets the card instead. Nothing about the recap asks a
  browser for notification permission.
- **The key is the Monday it fires on**, not the week it recaps:
  `recap|{day key}`. One notification per Monday, and the same key on every
  sweep until it fires.
- **A week already dismissed on this device is not announced.** Producing
  nothing also retires an already-booked nudge, since the stale cancel spares
  only what the pass produced. Closing Monday's card at 08:30 therefore
  cancels that morning's notification — the card was read, and the
  notification would point at a card that is gone.
- **A week with nothing to say is not announced either.** On the installed
  app the pass first asks `recapWeekHasNews` whether the card would show:
  the card's own `hasSomethingToSay`, over the announced week so far and the
  week before, both read from the server with
  `getTransactionsInRangeFromServer`. A quiet fortnight produces no nudge, and
  so retires one already booked. A failed read books it, and the failure is
  not remembered. A yes is remembered per account and week for the session;
  a quiet answer is asked again on the next pass. The web never books the
  nudge, so it never asks ([one-shot-reads.md](one-shot-reads.md)).
- **A quiet week that gains an expense on this device books the nudge.**
  While a quiet answer stands for the account, `watchOwnWrites` watches
  `TransactionService.lastMutation`. The first add or update this device
  saves that can give the week news (`mayGiveQuietWeekNews`: saved under that
  account, the recap on, dated in the fortnight the gate reads for the week
  announced at the write) drops the answer and sweeps at once, past the
  debounce; that sweep asks the gate again. A delete never makes a week news,
  and any other write starts nothing, so an import of last month's statement
  asks the gate nothing however many rows it saves. A yes ends the watch
  ([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
- 09:00 is built from that Monday's own local parts, so a week spanning a DST
  change still lands at nine.

Note the asymmetry with bills: a bill reminder is produced only when
**reminders** are on, and the nudge only when the **recap** is on. An account
with just the recap sweeps, books at most one notification a week, and touches
nothing else.

**The read sits inside the pass, so the pass guards it.** A sweep closes any
listener an earlier pass left open and numbers itself before the gate reads.
When the read comes back, a pass that a later pass or a cancel has overtaken
stands down and resolves with the later pass's run, so `await sweep()` still
means "booked", and a pass whose account has changed delivers nothing. A pass
overtaken later, while its listener waits for a first snapshot, is settled as
the listener is closed and resolves with the later run the same way.

## What counts as "already sent"

Each reminder has a dedup key, and the key names everything that should make it
speak again:

| Kind | Key |
|---|---|
| Bill | `bill \| {recurringId} \| {occurrence day} \| {effective lead}` |
| Budget | `budget \| {budgetId} \| {spentPeriod} \| {severity}` |
| Recap | `recap \| {day key of the Monday it fires on}` |

So an escalation from warning to exceeded speaks again, a widened lead
reschedules to its new day instead of reading as already delivered, a new
Monday is a new nudge, and a re-render does nothing at all.

Delivered keys are written to `localStorage` under
`home-account.reminders.sent.{uid}`, scoped to the account so switching users
does not silence the new one. Entries are pruned at 60 days as the log is read
— pruning on read rather than on write, because a device whose permission was
refused never delivers again and would otherwise keep every key it ever
recorded.

Every access is wrapped. Private-mode Safari throws on both halves, and a full
quota throws on the write; the cost of that has to be a possible repeat rather
than a failed sweep. An in-memory mirror of this session's deliveries bounds
that to one repeat: the budget effect re-evaluates on change detection, so a
storage that refuses writes would otherwise turn one alert into a stream.

**A cancel takes its keys with it.** Scheduling marks a key delivered the
moment the OS accepts it, so retiring the notification without retiring the
entry would make the cancel one-way: turning reminders back on would never book
that reminder again, and its day would pass in silence. Only the keys whose
notification was actually cancelled are dropped — a reminder that already fired
is no longer pending, so it is not among them, and its entry is exactly what
stops the next sweep raising it a second time.

That applies to **both** cancels. The opt-out's full retirement does it, and
so does every sweep's own stale-prune, which drops the log entries of exactly
what it just cancelled. Without the second one a rule edited away and
restored, or a recap switched off and on inside the same week, would never be
booked again.

**This log is per device, by design.** A shared one would let the first device
to sweep silence every other, so a phone that swept in a drawer would cost you
the reminder on the laptop you are actually using. Deleting the account
removes it: the `reminders` step of the erasure cascade drops this key on this
device, beside the `weeklyRecap` step that drops the recap's two
([account-deletion.md](account-deletion.md)).

## A change of the account's language

A reminder booked ahead keeps the words it was booked with, and its key does
not name the language. So the device also records, under
`home-account.reminders.language.{uid}`, the language its pending reminders
were booked in. When the catalog in use becomes the account's own and differs
from that record, a sweep runs, and on a whole sweep the delivery books again
every reminder that still has a moment ahead of it: the bills due later, the
Monday nudge, and a reminder still pending for 09:00 this morning. The id is
the key's, so the operating system replaces the pending notification;
nothing is cancelled and no log entry is dropped
([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md),
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).

- **Only what is ahead.** A bill due today is produced with no scheduled
  moment, and so is a budget alert. One whose notification was booked
  yesterday for 09:00 and has not fired is still ahead, though: on a
  re-booking sweep that has permission, `deliverNative` asks `stillPending`,
  which reads `getPending()` once and takes each reminder the sweep produced
  with no moment of its own and did not queue whose id is still pending at a
  moment after now, set at that moment. It goes into the one schedule call
  with the rest, in the new words, and replaces the pending request under the
  same id. A moment that is not ahead is left alone, 09:00:00 sharp included,
  since iOS raises such a request at once, a second banner. The moment is read
  in both forms, the ISO string iOS hands back and a `Date`. A refused read,
  or an answer with no list in it, books none of them and lets the rest of the
  sweep go on, the language recorded all the same. A reminder with a moment of
  its own is never taken from the list. What was raised when it was due is
  never raised again.
- **Only the account's own catalog counts.** A cold start loads the device's
  language first and the account's second. On a phone set to another language
  than its account's, that is no change of language, and nothing is booked
  again.
- **A booking ahead records the words it was made in**, whoever's they were.
  One made before the account's catalog had loaded records the device's
  language, and is booked again when the account's arrives.
- **The record is written once the operating system has taken the booking.**
  A refusal leaves the old language on record, and the next sweep tries again.
- **The first start on a build that kept no record** books what is ahead once
  more, in the same words.

Native only: the web books nothing ahead. The record goes with the sent log
when the account is deleted.

## Where a tap lands

Every prepared reminder carries a `route`, the in-app path its tap opens,
built in `core/utils/notification-route.utils.ts`:

| Kind | Route | What the page does with it |
|---|---|---|
| Bill | `/dashboard?bill={recurringId}` | Brings the rule's row on the Upcoming card into view and focuses it, or opens the recurring rules when the card is hidden or has no row for it ([dashboard.md](dashboard.md#links-from-a-notification-bill-and-recap)) |
| Budget | `/budgets?tab=budgets` | Opens the budgets tab, where the alert's budget is listed, whether the page is being built or is already open on another tab; the page then takes `tab` off the URL, so a second tap on the same alert is followed too ([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)) |
| Recap | `/dashboard?recap={week key}` | Focuses the recap card when it shows that week and the reader has not moved focus since the tap ([weekly-recap.md](weekly-recap.md#the-monday-nudge), [ADR 0297](ADR/0297-five-landings-0201-and-0253-left.md)) |

The recap's key is the week the nudge announces, fixed when it is booked, so
the route reads the same in whatever zone the tap lands.

A route comes back from the worker or the operating system as plain data, so
everything that reads one passes it through `safeAppRoute` first. It admits a
string that starts with exactly one `/` and carries no backslash and no
control character, and refuses everything else: `//host` is
protocol-relative, a URL parser reads `\` as `/`, and it drops tabs and
newlines before parsing, so `/\t/host` would open `//host`. The worker carries
a copy, because it cannot import the module; `share-target-sw.spec.ts` runs
one table of candidates through both.

How the route travels, and who opens it:

| Raised by | The route rides in | The tap is handled by |
|---|---|---|
| The worker's registration (web) | `data: { route }` | The worker's `notificationclick`: it focuses the first open tab and posts it `{ type: 'notification-route', route }`, or opens a tab at the route when there is none or `focus()` is refused. A missing or refused route becomes `/` |
| The page's constructor (web) | The page's own `onclick` | That page: `window.focus()`, `notification.close()`, then `router.navigateByUrl(route)` |
| The plugin (iOS) | `extra: { route }` | `NotificationTapService`, listening for `localNotificationActionPerformed`; the plugin holds a tap that launched the app until the listener attaches |
| A tap on the widget (iOS) | Nothing: the URL `com.homeaccount.app://widget` names no route | `NotificationTapService`, listening for the widget plugin's `tapped`, which the plugin holds until the listener attaches; it opens `/dashboard` (`widgetRoute()`) ([widget.md](widget.md#a-tap-opens-the-dashboard)) |

`NotificationTapService` (`core/services/notification-tap.service.ts`) is the
page's half on both platforms. On the web it listens for the worker's message
on `navigator.serviceWorker`; in the iOS app it listens to the plugin, acting
only on the `tap` action, and to the widget's plugin beside it. Either
listener can be refused without the other: each is logged once, and the
other stays armed. It is loaded by dynamic import,
`armNotificationTaps` in `app.config.ts`, so it stays out of the initial
bundle: from an idle task on the web, and at once in the iOS app, where a
listener attached seconds after launch would open the held tap over wherever
the user had gone meanwhile. On the web, until the service is armed, a
listener on `navigator.serviceWorker` hears the worker's message: the first
tap loads and arms the service at once and hands it the route, the latest if
several arrive while it loads, and the idle task then arms nothing a second
time. The listener comes off once the service is armed, whether arming worked
or not. The worker container is read inside the guard, since a frame
sandboxed without `allow-same-origin` throws from its getter; such a page arms
nothing and logs why. The message's reader, `workerMessageRoute`, lives in
`notification-route.utils.ts`, so the service's chunk stays lazy. A route
`safeAppRoute` refuses is ignored and the app stays where it is. Before the
router has completed its first navigation, the service waits for it to
settle, because the start-up navigation, or the lock screen's redirect, would
otherwise replace the tap's.
A tap that reaches a locked app goes through the lock screen and comes back
with its query intact. So does a tap that arrives as the app relocks on its
return from the background: the relock remembers the navigation in flight,
not the page it is leaving
([app-lock.md](app-lock.md#relocking-and-a-tap-that-races-it)).

## The two delivery paths

They share no API. The installed iOS app has no `Notification` constructor, and
on the web the Capacitor plugin proxy has no native half to call, so each path
is fenced off from the other's.

**Web** — raised immediately, **only while the page is open**, through the
service-worker registration the app already holds: `showWebNotification` asks
`navigator.serviceWorker.getRegistration()` and, when that registration has an
active worker, calls its
`showNotification(title, { body, tag, data: { route } })`. It constructs a
page `Notification` only where there is no registration, or where the
registration has no active worker yet because its first one is still
installing, when `showNotification` would refuse the call; that page sets the
notification's `onclick` itself, since the worker's click never sees it. The
registration comes first everywhere, not only where the constructor is known
to fail — Android Chrome and Firefox refuse `new Notification()` with a
`TypeError` at construction, which no feature test can see coming. Either way
the tap opens the reminder's route ([Where a tap lands](#where-a-tap-lands)).
The `tag` is the dedup key, so the browser coalesces a repeat rather than
stacking it. The permission is read once per pass and
tested only after the sent-log read that prunes stale keys — a refused device
must still prune — and a call the browser refuses skips that reminder alone:
its key is not marked, the batch goes on, and the next sweep tries again.
Nothing is scheduled: `showTrigger` ships in no browser, so anything carrying
a scheduled moment is still skipped entirely on the web. That covers the
far-off bill reminders and the recap nudge, which is always scheduled ahead
and therefore never raised in a browser at all. Why the worker is the
share-target one and not a second registration, and what was rejected, is in
[ADR 0104](ADR/0104-a-web-reminder-is-raised-through-the-worker-the-app-already-registers.md).

A denied web permission is **sticky**. The browser will not prompt again until
the user resets the site's permissions, and the switch says so instead of
silently failing to ask.

**Native** — `@capacitor/local-notifications`. Immediate reminders are
scheduled with no `at`; ahead-of-time ones carry 09:00 local on their reminder
day, and the OS raises them whether or not the app is running. Each carries
`extra: { route }`, which the plugin hands back with the tap.

- **Only the nearest future reminder per rule is scheduled.** iOS silently
  drops pending local notifications past **64 per app**, and one daily rule
  with a long lead would spend a large fraction of that on its own.
- Scheduling marks the key as delivered the moment the OS accepts it. The sweep
  that runs on the reminder day would otherwise see the same key as now-due and
  raise an immediate copy beside the one already pending.
- The notification id is a 31-bit hash of the dedup key, so re-scheduling the
  same reminder replaces it rather than adding a second. (31 bits because the
  id must fit a Java `int` on Android.)
- Each sweep retires pending notifications it did not produce — a rule that was
  deleted, paused or re-dated. That pass runs **whether or not the permission
  still stands**: cancelling needs none, and a reminder left pending by a
  permission revoked in iOS Settings would fire on the re-grant long after the
  rule behind it was edited away.
- Switching reminders off and signing out run the same pass with nothing
  produced, so everything pending goes — including a recap nudge that was
  riding in it. That is why the reminders switch sweeps immediately after
  storing the opt-out: the sweep re-books whatever the remaining preferences
  still ask for, and cancels outright when neither is left on.
- `capacitor.config.ts` sets `LocalNotifications.presentationOptions` to
  `['banner', 'sound']`. Without it iOS suppresses any notification arriving
  while the app is in the foreground, which is exactly when an open-app sweep
  raises one.

Everything the plugin does is wrapped: a plugin absent from the binary, or an
OS that refuses the call, must never surface as a failure. Reminders are a
convenience.

## Known gaps

- **Two devices remind twice.** The deliberate trade — a duplicate is a smaller
  failure than a silence. See ADR 0092.
- **The web half is silent when the tab is closed.** The share-target worker
  raises the notification, but nothing wakes it: a scheduled web reminder has
  nowhere to be scheduled, so a closed tab raises nothing and the ahead-of-time
  reminders are dropped rather than booked.
- **The early tap's path was not shown in a browser.** Journey 131 found the
  service already armed 4.5 seconds after a load, so the worker message that
  reaches a tab before the idle task arms it is held by `app.config.spec.ts`
  alone ("opens the route a worker message named before the idle task armed
  the service").
- **A refused or empty pending read leaves that morning's request in its old
  words.** The language is recorded all the same, so no later sweep tries it
  again; it fires as booked.
- **A web reminder already shown stays in the words it was shown in.** The
  web books nothing ahead, so it has nothing to book again.
- **A switch of language made on another device arrives at the next start.**
  The account document is read once, at sign-in.
- **The re-booked reminder in another language was not read on a device**
  (#560). The re-booking is held by the service's spec and by an emulator
  case that books from stored rules, both against the plugin's stand-in.
  The native build on a
  simulator read the booking the evening before, the 09:00 banner and its
  tap landing on the bill's row, but its morning began after 09:00, so the
  language was never switched before the moment
  ([e2e.md](e2e.md#device-journeys), D4). No case pins that a granted
  re-booking sweep reads the pending list exactly once, and no run put a
  summer-time change of clock on the cases' dates.
- **A notification raised before routes were carried opens `/`.** On the web
  the worker posts `/` to an open tab, which navigates there; on iOS such a
  tap carries no route and is ignored.
- **The iOS half ships with a native build** (#446). The installed app runs
  the web bundle it was built with, so the routes in `extra`, the tap listener
  and the recap nudge's gate reach an iPhone only with a new native build.
  A native build on a simulator read a bill's booked route and a tap landing
  on its row (D4); the recap nudge's gate is proven by unit specs only.
- **A budget reminder needs a page to have loaded budgets.** In practice the
  dashboard always has; a Settings-only session would raise none.
- **Nothing checks the pending count against the 64 cap.** Scheduling only the
  nearest occurrence per rule bounds the pending set by the number of rules,
  which is a workaround rather than a measurement.
- **A cancel whose key-drop cannot be written stays one-way.** Private-mode
  Safari and a full quota throw on the write. The cancel itself still happens —
  it is what the user asked for, and it is done before the log is touched — but
  the entry survives, so turning reminders back on will not re-book that one.
  Failing the opt-out instead would be the worse trade.
- **A reminder is not retried.** If the device was off at 09:00, iOS delivers
  when it can; if the web page was closed, the immediate reminder is simply
  never raised and its key is never marked, so the next sweep will try again.
- **Switching reminders off briefly retires a live recap nudge.** The opt-out
  cancels everything pending and the sweep straight after re-books it, but the
  two are separate steps: a failure between them leaves the nudge unbooked
  until the next sweep runs.
- **The recap nudge is only ever booked by a sweep**, so an account that does
  not open the app for a fortnight gets no Monday notification about either
  week. The same limit as every other reminder here, and the reason
  [weekly-recap.md](weekly-recap.md) lists it as a gap of the recap too.
- **A week that gains news elsewhere waits for the next sweep.** An expense
  this device adds or updates books the nudge at once, but one added on
  another device, or saved here while the gate is reading, books nothing
  until the next sweep runs, and a closed app runs nothing. If no sweep runs
  before Monday at nine, there is no nudge. An income row in the week before
  still starts a pass, though only spending there makes news: a mutation does
  not say which kind of row it saved. The nudge an expense books was not read
  on a device.
- **A week that loses its news keeps its nudge for the session.** A yes is
  remembered per account and week, so deleting the only expense of the
  fortnight leaves the booked nudge in place until a later session asks
  again. Offline the gate cannot tell at all: the read rejects, and the nudge
  is booked.

## What push would add

FCM (web) and APNs (iOS) would buy the one thing local notifications cannot: a
reminder that reaches a device which has not been opened. It is a much larger
change than a transport swap — token registration and lifecycle, tokens stored
per device on the user document, a scheduler in the functions workspace, and a
backend that reads a user's budgets and rules unprompted on a timer. It would
also make a shared sent log worth having, since the server would then be the
one thing that knows what was delivered.

None of that is written. If it is ever taken on, the dedup keys above are the
part that carries over unchanged.
