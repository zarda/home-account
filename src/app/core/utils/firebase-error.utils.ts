/**
 * The `code` a Firestore or Functions error carries (`permission-denied`,
 * `functions/not-found`, ...), or undefined for anything else. Read
 * structurally: a listener's error arrives typed `unknown`.
 */
export function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * A rules refusal. A listener also receives one when access it held is
 * withdrawn, so it can mean "no longer shared" rather than "broken".
 */
export const isRefused = (error: unknown): boolean => errorCode(error) === 'permission-denied';

/**
 * What `FirestoreService` and `AuthService` refuse a call with on a client
 * known to have shut down (`ClientGoneService.gone`). It carries the SDK's
 * own code for a terminated client, which a missing index shares, so a
 * caller that has to tell the two apart asks `isClientShutDown`.
 */
export class ClientShutDownError extends Error {
  readonly code = 'failed-precondition';

  constructor() {
    super('The Firestore client has shut down; reload the page to go on.');
    this.name = 'ClientShutDownError';
  }
}

/** Whether an error is that refusal, or was raised over it (`cause`). */
export function isClientShutDown(error: unknown): boolean {
  for (let each = error; each instanceof Error; each = each.cause) {
    if (each instanceof ClientShutDownError) return true;
  }
  return false;
}

/**
 * Whether an error that ended a read is a failure a page should own up to
 * (#564): true unless it is a refusal or an abort. A refusal is what an open
 * listener hears when the account signs out under it, and an abort is
 * Firestore shutting down; over both a page stays as it last stood. Anything
 * else, a code such as `unavailable` or no code at all, left the page
 * without what it asked for.
 */
export const readFailed = (error: unknown): boolean => !isRefused(error) && errorCode(error) !== 'aborted';

/**
 * The error path of a live read a page keeps open (#546, #557). Without one,
 * RxJS rethrew the failure from a timer in the Angular zone, where
 * AngularFire runs every listener callback, so it reached the global
 * handler: a console error per read and the Error snackbar. Nothing is
 * touched, so whatever the read last published stays shown. An abort is
 * Firestore shutting down and a refusal is what an open listener hears when
 * the account signs out under it; both pass without a word, and anything
 * else is worth one warning, `[<owner>] The <read> read stopped; the page
 * keeps what it last showed:`, with the error.
 *
 * A service whose stream many pages hold calls it in a catchError that
 * answers EMPTY, so a read that stops before it answered, or on a refusal
 * or an abort, ends for every page as a completion and no page needs an
 * error path of its own; a later call to that read opens a new listener.
 * Since the hold (#642, `StaleReadsService.hold`) a failure after an answer
 * no longer reaches that catchError: the hold warns of it through this
 * function, marks the read stale and ends nothing. That catchError comes straight after the listener, before
 * the service's own projection: a fault in the projection is a defect, and
 * it still reaches the subscriber and the global handler. A page that holds
 * a read alone passes it as the error callback.
 */
export function listenerStopped(owner: string, read: string): (error: unknown) => void {
  return error => {
    if (!readFailed(error)) return;
    console.warn(`[${owner}] The ${read} read stopped; the page keeps what it last showed:`, error);
  };
}
