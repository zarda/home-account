/**
 * The in-app paths a tap on a reminder or on the widget opens.
 *
 * Every builder returns a root-relative path, never a URL: a reminder's route
 * rides in a notification's payload and comes back from the worker or the
 * operating system as plain data, so anything that reads one passes it
 * through `safeAppRoute` before navigating.
 *
 * The worker's message that carries one is read here too, and not in the
 * service that opens it: that service is loaded lazily, and the page has to
 * know the message before it is (`armNotificationTaps` in app.config.ts).
 */

/** The dashboard, asked to bring one upcoming bill into view. */
export function billRoute(ruleId: string): string {
  return `/dashboard?bill=${encodeURIComponent(ruleId)}`;
}

/** The budgets tab, where an alert's budget is listed. */
export function budgetRoute(): string {
  return '/budgets?tab=budgets';
}

/**
 * The dashboard, asked to bring the recap for one week into view.
 *
 * Takes the week's key rather than a moment, so the route is fixed when the
 * nudge is booked and reads the same in whatever zone the tap lands.
 */
export function recapRoute(weekKey: string): string {
  return `/dashboard?recap=${encodeURIComponent(weekKey)}`;
}

/**
 * The dashboard, which a tap on the widget opens. The tap names no route
 * (`WidgetSnapshot.tapURL` in the iOS widget), so the app picks it here.
 */
export function widgetRoute(): string {
  return '/dashboard';
}

/**
 * C0 controls, DEL and C1 controls. A URL parser strips tab and newline before
 * it reads anything, so `/\t/host` opens as the protocol-relative `//host`.
 */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * The candidate when it is a path on this origin, otherwise null.
 *
 * A path is accepted only when it starts with exactly one `/` and carries no
 * backslash and no control character. `//host` is protocol-relative, a URL
 * parser reads `\` as `/` (so `/\host` is `//host` too), and the controls are
 * stripped before parsing; anything with a scheme fails the leading `/`.
 *
 * `public/share-target-sw.js` carries a copy, because a worker cannot import
 * this module. Change the two together: `share-target-sw.spec.ts` runs one
 * table of candidates through both and fails when their answers part.
 */
export function safeAppRoute(candidate: unknown): string | null {
  if (typeof candidate !== 'string') return null;
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return null;
  if (candidate.includes('\\')) return null;
  if (CONTROL_CHARACTER.test(candidate)) return null;
  return candidate;
}

/**
 * The type of the message `public/share-target-sw.js` posts to an open tab
 * when one of its notifications is tapped. The worker cannot import it, so
 * the literal is written on both sides.
 */
const NOTIFICATION_ROUTE_MESSAGE = 'notification-route';

/**
 * The route a message from the worker names when it is the one posted for a
 * tapped notification, and undefined for any other message. The route is
 * still unchecked data: `safeAppRoute` decides whether it opens.
 */
export function workerMessageRoute(data: unknown): unknown {
  if (typeof data !== 'object' || data === null) return undefined;
  const message = data as { type?: unknown; route?: unknown };
  return message.type === NOTIFICATION_ROUTE_MESSAGE ? message.route : undefined;
}
