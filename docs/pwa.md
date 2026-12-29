# The PWA layer

`PwaService` (`core/services/pwa.service.ts`, root) is the app's one view of
the browser around it: whether the connection actually carries traffic,
whether the app is running installed, whether the device is iOS, and the
browser's install prompt. It reads nothing the service worker posts and asks
the worker for nothing. This document owns the service. The worker itself,
and the share target it exists for, are in [share-import.md](share-import.md);
what reminders raise through it is in [reminders.md](reminders.md).

Why the surface is only what something calls is in
[ADR 0112](ADR/0112-pwaservice-keeps-only-the-surface-something-calls.md).
Why the install prompt is held, never suppressed, and offered from About is
in
[ADR 0168](ADR/0168-the-palette-lists-the-shortcuts-and-the-header-opens-it-and-about-offers-to-install-the-app.md),
which amends it. Why there is no background sync, and no Angular service
worker, is in
[ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md),
which amends it again.

## The surface

| Member | What it answers | Read by |
|---|---|---|
| `isOnline` | Whether the connection carries traffic, not only whether the device has a network interface | Every caller that queues, defers or refuses work offline: the offline queue, the camera capture, the import and AI services, the households, the exchange-rate retry and more; the shell's offline line and a form's pending save, which only say it ([below](#the-shells-offline-line)) |
| `refreshOnlineStatus()` | Probes now, and resolves to the answer | The service itself, on `online`, on a return to the tab and on its own retry; a caller about to do something expensive may await it first |
| `isStandalone` | Whether the app is running installed | The camera capture, About |
| `isIOS` | Whether the device is an iPhone, iPod or iPad, iPadOS included | The camera capture, About |
| `canPromptInstall` | Whether the browser has handed over an install prompt not yet spent | About |
| `promptInstall()` | Raises that prompt, once | About |

A member joins this table when something calls it, and leaves when nothing
does (ADR 0112). The `createSpyObj('PwaService', …)` stubs in the specs name
only these.

## Reachability

`navigator.onLine` only says the device has a network interface. Behind a
hotel portal, or on a connection throttled to nothing, it stays true, so
`isOnline` confirms it with a probe.

- **The probe** is a `HEAD` request for `favicon.ico?_probe={timestamp}`,
  with `cache: 'no-store'` and `redirect: 'manual'`, given 4 seconds. Any
  real answer counts as reachable, whatever its status; an opaque redirect
  (a portal sending the browser to its sign-in page), a refusal or the
  timeout counts as unreachable. No service worker answers a `HEAD` from a
  cache, and the timestamp gets past the transparent proxies hotel networks
  run, which ignore `no-store`.
- **Going online is believed at once and then confirmed.** The `online`
  event sets `isOnline` true and starts a probe, so a probe that cannot
  work in some environment can never hold the app offline past the next
  reconnect.
- **The probe can only demote.** When `navigator.onLine` is false there is
  nothing to verify, and no probe runs.
- **Returning to the tab re-probes** (`visibilitychange` to visible), since a
  portal starts or stops swallowing traffic while the app is in the
  background and no event says so.
- **One probe at a time.** Callers asking together share one request.
- **While the probe alone says offline**, it retries on a backoff from 5 to
  60 seconds, and stops once anything says online. No timer runs while the
  connection is healthy.

## The shell's offline line

While `isOnline()` is false the shell says so once, above every page it
frames (#588,
[ADR 0215](ADR/0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md)).
`OfflineLineComponent` (`shared/layout/offline-line`) is the first element
of the shell's scroller, `.main-container`, straight before the routed
page, in the docked and the overlay layout alike:

- Its paragraph, `p.offline-line`, carries `role="status"` and is **always
  in the page**. Online it is empty and takes no room. Offline it holds a
  `cloud_off` icon with `aria-hidden` and `shell.offline`: *You're offline.
  What's shown may be out of date, and changes are saved when the
  connection returns.* A screen reader announces what arrives in a region
  it already knows, and can miss a region that arrives with its words in
  it, so the words come and go inside the region.
- The host carries `offline-line-shown` only while offline. The line's
  look hangs on that class, and so does the shell's padding above it, so an
  empty line adds no gap under the header.
- It shares the routed page's column: the same inline padding, width cap
  and centring ([layout.md](layout.md)).

**The sentence follows the route (#641).** `shell.offline` ends by
promising that changes are saved when the connection returns, which is
not so where a page's changes need a connection. A route that carries
`offlineWrites: false` in its data, or stands under one that does, is
shown `shell.offlineNoSave` instead: *You're offline. What's shown may be
out of date.* `/household` is the one route marked, in `app.routes.ts`.
The component reads the whole chain of routes down to the page shown, not
the last route's data, since the router hands a parent's data down only
from a route with no path or no component and `/household/:hid` stands
under one that has both. The words follow a navigation made while
offline, inside the same region
([ADR 0254](ADR/0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md)).

A page adds no offline line of its own. Two say something the shell's
sentence does not, each in a status region of its own, and keep it:
`/household` (`household.offline`, *Household changes need a
connection.*, and nothing else) and `/ai`, whose line under the provider
cards (`aiPage.offlineWarning`) says a scanned image will be queued, and,
while *Auto-sync when online* is off, that it waits for **Sync Now**
(`import.waitsForSyncNow`).
`/ai`'s *Offline* badge is gone; its status line still reads *Offline*
when nothing can read a receipt.

### The stale line stands after it

`StaleLineComponent` (`shared/layout/stale-line`) is the scroller's second
element, between the offline line and the routed page, with the same look
and the same column. Each line's box draws a 1px edge in
`--color-warning-text`, the colour of its words, with a pixel less padding
each way so the box is the size it was. The fill alone reads 1.02:1 against
the page in light and is not painted in forced colours, where a border
still is; the edge holds 3:1 against the fill and against the page in all
four palettes ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)). It speaks when a live read that had answered has
stopped, *Some of what's shown may be out of date.*, with **Refresh**. It
reads `isOnline()` too and is **empty while offline**: the offline line
already says what is shown may be out of date, and a refresh could not
answer. It is back with the connection if the read is still stopped.

Being offline raises no mark. Every answer a listener gives offline is the
device's own copy, and only a read that failed is marked. Nor does the
device's own copy clear one: a **Refresh** pressed while the server is out
of reach is given the cached rows, keeps the line, and ends as *Couldn't
refresh.* after fifteen seconds; the line leaves when the server answers
([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md))
([page-states.md](page-states.md#stale),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md)).

### A save that waits

Offline, Firestore queues a write and leaves its promise pending until the
server answers, so a form that awaits its write stays open and submitting.
`pendingSave()` (`core/utils/pending-save.ts`) reads `isOnline()` for the
three forms that do, the budget form, the transaction form and the
feedback dialog: the submit button stays enabled and focused, carries
`aria-busy` and reads *Saving… waiting for a connection*
(`common.savingWaiting`; the feedback dialog's own is *Sending… waiting for
a connection*), the words are announced once, *Cancel* reads *Close*, and
closing shows a notice that the save will land when the connection returns.
The transaction form says *waiting* only once its row's write has been
handed to Firestore. [page-states.md](page-states.md#a-save-that-waits) is
the reference for a form that adopts it.

## Running installed

`isStandalone` is decided once, when the service is built:

1. **The native app** is installed by definition. Its WKWebView fails every
   check below, so it is named first.
2. **`(display-mode: standalone)`** matches an installed web app launched in
   a window of its own, as the manifest's `display` asks.
3. **`navigator.standalone === true`** is iOS Safari's own flag for a Home
   Screen app.
4. **A referrer containing `android-app://`** is an Android app hosting the
   site.

`appinstalled` is the one moment it changes without a reload: the browser
says the app was just installed, and `isStandalone` turns true.

## iOS

`isIOS` is true when the user agent names an iPhone, iPod or iPad, or names
a Macintosh while `navigator.maxTouchPoints > 1`. The second arm is iPadOS
Safari, which asks for the desktop site and so reads as a Mac. No Mac
reports touch points.

The camera capture shows its Home Screen hint for `isIOS() &&
!isStandalone()`, and About lists the Home Screen steps for `isIOS()`
(below).

## The install prompt

Chromium browsers fire `beforeinstallprompt` when the app meets their
install criteria. The manifest is `public/manifest.json` (`display:
standalone`, `start_url: /`).

- **The event is held, never `preventDefault()`ed.** `preventDefault` would
  hide the browser's own install UI on every visit, and the app offers the
  prompt in one place only. In the native app the listener is not attached.
- **`canPromptInstall`** is true while an event is held.
- **`promptInstall()`** lets the event go before it prompts, because an event
  prompts once and the browser sends a new one when it is willing to ask
  again. It calls `prompt()` before any await, because `prompt()` needs the
  click's user activation. It never rejects: a refused prompt is logged with
  `console.warn` and the event is still spent.
- **`appinstalled`** clears the held event along with marking the app
  standalone.

### The About card

`AboutComponent.installOffer` picks one state, in this order:

| When | The card |
|---|---|
| The native app, or `isStandalone()` | None |
| `canPromptInstall()` | *Install the app*, `about.install.promptDescription`, and an **Install** button that raises the held prompt |
| `isIOS()` | *Install the app*, `about.install.iosDescription`, and three steps in order: Share (in Safari's toolbar or under the ⋯ menu), Add to Home Screen, Add. No button |
| Otherwise | None: Firefox, desktop Safari, and a Chromium browser that has not handed one over |

The native app is named as well as `isStandalone()`, though the service
already reports it standalone, because a store build must never carry a web
install offer. The card sits between the welcome card and the feedback card
and is styled by the welcome card's classes; its list keeps its numbers,
which Tailwind's preflight would otherwise strip.

**Install** moves focus to the feedback card's button and then raises the
prompt. `promptInstall()` spends the event in the click's own task, so the
card, and the button with focus, leave on the next render; moving focus
first keeps a keyboard user where Tab would have taken them, and does not
spend the user activation `prompt()` needs.

## No background sync, and no messages from the worker

The service registers no `message` listener on `navigator.serviceWorker`.
The worker's one message, `notification-route`, belongs to
`NotificationTapService` ([reminders.md](reminders.md#where-a-tap-lands)).

There is no background sync. The share-target worker has no `sync` handler
([share-import.md](share-import.md)), so the `sync-offline-queue` tag the
service used to register was never answered, and the `SYNC_OFFLINE_QUEUE`
message it used to re-dispatch as a window event was never posted. Both
went (ADR 0170). The offline queue drains on the browser's `online` event
while *Auto-sync when online* is on, as that switch is turned on with
receipts waiting, and on **Sync Now** on the AI settings page
([receipt-import.md](receipt-import.md#offline-capture-and-the-queue),
[ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).
The drain an `online` event starts raises one error notice where it met
receipts already out of tries or broke off, whatever page is open, and none
where it only handed receipts to the reader
([ADR 0306](ADR/0306-a-queue-that-half-landed-says-so-a-reconnect-says-what-is-out-of-tries-and-a-hand-back-that-throws-spends-no-try.md)).

## Verifying it

- `pwa.service.spec.ts`: the online state and the reachability probe,
  standalone and the native app, the worker's channel ("registers no message
  listener on the service worker container", "has no background-sync
  registration"), the install prompt ("captures beforeinstallprompt without
  preventDefault, so the browser keeps its own install UI", "prompts once,
  then has nothing left to offer", "never offers it on native"), and iPadOS
  ("counts a Mac user agent with touch points as iOS: an iPad", with a Mac
  without them as the pin).
- `about.component.spec.ts`, describe `install card`, renders the real
  template: each state, the card leaving once the prompt is spent, the focus
  hand-off, and an axe pass over both visible states in both schemes.
- In the browser, the card was driven with a dispatched
  `beforeinstallprompt` carrying a stubbed `prompt()`: one prompt, the card
  gone, focus on the feedback button.
- The offline line: `offline-line.component.spec.ts` (the region empty
  online, filled and emptied in en, ja and tc, the words wrapping in a
  280px host at text size 1.3, and, under *on a page that saves nothing
  while offline (#641)*, the shorter sentence on a marked route and its
  child, the full one elsewhere, and the words changing with a navigation
  made while offline), `main-layout.component.spec.ts`'s *the offline
  line* (its place in both layouts and its column), and
  `app.smoke.spec.ts`, which reads the empty status region as the first
  element of the scroller on every route it walks, and the stale line's
  empty region after it. `page-states.smoke.spec.ts` reads `shell.offline`
  on `/budgets` and `shell.offlineNoSave` on `/household`, moving between
  them while offline. The stale line offline:
  `stale-line.component.spec.ts`, *is empty while offline, where the
  offline line speaks, and back once online if the mark still stands* and
  *stays empty when a mark arrives offline*; and over the real shell,
  `failed-reads.smoke.spec.ts`, whose cache-only *Refresh* case sends the
  window's `offline` event under a marked budgets read and reads the stale
  line empty beside `shell.offline`, then back with the `online` event.
  Both boxes in forced colours: `shell-lines.forced-colors.spec.ts`. The pending save:
  `pending-save.spec.ts`, the three forms' *a save that waits for a
  connection* describes, and `page-states.smoke.spec.ts`, which saves a
  budget with the SDK's network disabled. Journey 144 in
  [e2e.md](e2e.md) reads both in a browser.

## Known gaps

- **Whether Chrome raises its dialog for a held event was not seen.** The
  browser the run used is embedded and has no install UI, so only the wiring
  was proved.
- **Firefox and desktop Safari get no card.** Neither hands over a prompt,
  and neither is iOS.
- **The iOS steps name Safari.** Another browser on iOS also reports an
  iPhone or iPad and gets the same steps.
- **The iOS branch is proven by unit specs only.** The browser run cannot
  present an iOS user agent with touch points.
- **A prompt fired before the service exists is missed.** The listener is
  attached when the service is first built, during app initialisation.
  Chrome fires `beforeinstallprompt` after the page loads, so this is
  unlikely.
- **Nothing probes at startup.** `isOnline` starts as `navigator.onLine`, and
  the first probe runs on an `online` event or a return to the tab, so a
  launch behind a portal reads online until then.
- **In the native app the probe only confirms.** It fetches a path relative
  to the page, which the app's bundled web server answers whatever the radio
  is doing, so there `isOnline` follows `navigator.onLine`.
- **The household page's own notes draw no edge.** Its offline line and
  its other notes keep the fill alone, so they no longer look quite as the
  shell's two lines do.
- **The edge was read in the four palettes, not in forced colours.** The
  cases read the computed border and its contrast; no run under
  `forced-colors: active` drew either line.
- **The offline line reads `isOnline`, not Firestore.** A connection the
  probe reaches and Firestore cannot use shows no line, and a write can
  still be waiting after `isOnline` has turned true again.
- **Only `/household` is marked as saving nothing offline.** An action
  elsewhere that is refused offline still stands under the shell's full
  sentence (ADR 0254).
- **A connection the probe finds again drains nothing.** `isOnline` turns
  true with no `online` event, and the offline queue listens for the event,
  so queued receipts wait for the next one, for **Sync Now**, whatever
  the switch says, or for the switch being turned on
  ([ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).
- **What a screen reader says as the line arrives was not heard.** The
  region and its contents are read in the DOM.
