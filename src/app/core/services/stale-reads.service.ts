import { DestroyRef, Injectable, inject, signal, untracked } from '@angular/core';
import { Observable, Subscription, defer } from 'rxjs';
import { listenerStopped, readFailed } from '../utils/firebase-error.utils';

/** One value of a held read, and where it came from. */
export interface HeldAnswer<T> {
  /** What the read answered. */
  value: T;
  /** True when the server gave the value, false when this device's own copy did. */
  fromServer: boolean;
  /**
   * True when `value` is what the answer before it carried and only where it
   * came from changed. Such an answer is not delivered again.
   */
  repeated?: boolean;
}

/** One held read, as `refresh` sees it. */
interface HeldRead {
  /** Opens the read's listener again, in place of the one that stopped. */
  reopen: () => void;
  /** Closes the listener a refresh opened, once the wait for it ran out. */
  abandon: () => void;
}

/** A page's read that can stand failed: stopped before it answered, with the page saying so beside a *Retry*. */
export interface FailedRead {
  /** Whether the read stands failed now. */
  stands: () => boolean;
  /**
   * Opens the read again. `retried` is true where the press was this read's
   * own *Retry*, whose landing hands focus on, and false where another
   * control reopened it, which moves no focus.
   */
  reopen: (retried: boolean) => void;
}

/**
 * How long, in milliseconds, a `refresh` waits for the reads it opened. A
 * listener opened on a client whose storage was cleared neither answers nor
 * fails (see `FirestoreService.clientGone`), and without a bound the refresh
 * would stay out for good.
 */
export const REFRESH_BOUND_MS = 15000;

/**
 * Live reads that stopped after they had answered (#642). A page that
 * already shows its rows keeps them when its listener later fails, and until
 * now nothing said that they had stopped updating. A service wraps its live
 * read in `hold`; the shell reads `stale` to say once that what is shown may
 * be out of date, and its Refresh calls `reopenStopped`.
 *
 * A read that stopped before it answered is the page's to say, with a
 * *Retry*. The page registers it (`registerFailed`), apart from the marks, so
 * that either control opens both kinds again (#675).
 *
 * It knows nothing of Firestore: a read is whatever `open` answers, each
 * value saying for itself whether the server gave it (`HeldAnswer`), and a
 * failure is judged by `readFailed` alone. Every signal is written outside
 * any reactive context, since a listener may answer or fail inside its own
 * `subscribe`, which a caller may reach from a computation.
 */
@Injectable({ providedIn: 'root' })
export class StaleReadsService {
  private marks = new Set<HeldRead>();
  private awaited = new Set<HeldRead>();
  private failed = new Set<FailedRead>();
  private anyStale = signal(false);
  private out = signal(false);
  private failedAgain = signal(false);
  private bound: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dropBound());
  }

  /** True while any held read stands stopped behind the rows it last gave. */
  readonly stale = this.anyStale.asReadonly();

  /**
   * True from a `refresh` that opened something until each read it opened
   * has been answered by the server, failed or been let go, or until `REFRESH_BOUND_MS` ran out
   * on the ones still waited for.
   */
  readonly refreshing = this.out.asReadonly();

  /**
   * True once a read that `refresh` opened failed again before it answered,
   * or was given up on when the bound ran out.
   * It falls as the next refresh starts and when no read is marked any more.
   */
  readonly refreshFailed = this.failedAgain.asReadonly();

  /**
   * A live read that outlives a late failure. Subscribing opens `open()`,
   * and each value it answers flows through, whether the server gave it or
   * this device's own copy did. An answer marked `repeated` delivers nothing.
   *
   * Until the first answer the read is not held at all: an error or a
   * completion reaches the subscriber as it is, with no warning from here,
   * so a caller's failed state and its own `listenerStopped` work as before.
   *
   * After an answer, from the server or not, a failure (`readFailed`) is
   * warned of once through `listenerStopped(owner, read)`, marks the read
   * stale and ends nothing: the subscriber hears neither an error nor a
   * completion and keeps what it has, until `refresh` opens the read again
   * and its answers follow on the same subscription. A refusal or an abort
   * still reaches the subscriber as an error and leaves no mark, and so does
   * a completion as a completion.
   *
   * Only an answer from the server clears the mark. One from this device's
   * own copy is no newer than the rows the page holds, so the mark stays
   * over it; and since nothing but a failure raises a mark, a device that is
   * offline, where every answer is its own copy, raises none by that.
   *
   * Unsubscribing closes whichever listener is open and clears the read's
   * mark.
   */
  hold<T>(owner: string, read: string, open: () => Observable<HeldAnswer<T>>): Observable<T> {
    return new Observable<T>(subscriber => {
      const warn = listenerStopped(owner, read);
      let answered = false;
      let listener = Subscription.EMPTY;

      const connect = (): void => {
        const opened = new Subscription();
        listener = opened;
        opened.add(
          defer(open).subscribe({
            next: answer => {
              if (subscriber.closed) return;
              answered = true;
              if (answer.fromServer) {
                this.marks.delete(held);
                this.awaited.delete(held);
                this.publish();
              }
              if (!answer.repeated) subscriber.next(answer.value);
            },
            error: (error: unknown) => {
              if (subscriber.closed) return;
              if (!answered || !readFailed(error)) {
                subscriber.error(error);
                return;
              }
              const markedAlready = this.marks.has(held);
              this.awaited.delete(held);
              this.marks.add(held);
              if (markedAlready) untracked(() => this.failedAgain.set(true));
              else warn(error);
              this.publish();
            },
            complete: () => {
              if (!subscriber.closed) subscriber.complete();
            },
          })
        );
      };
      const held: HeldRead = { reopen: connect, abandon: () => listener.unsubscribe() };

      connect();
      return () => {
        listener.unsubscribe();
        this.marks.delete(held);
        this.awaited.delete(held);
        this.publish();
      };
    });
  }

  /**
   * Opens every marked read again, once each. A read's mark clears on its
   * own first answer from the server; one that fails again keeps its mark and
   * raises `refreshFailed`, without a second warning for a stop already
   * warned of.
   * While a refresh is out a further call opens nothing, and with no read
   * marked there is nothing to open.
   *
   * The wait is bounded: `REFRESH_BOUND_MS` after it starts, every read
   * still waited for, one the server has not answered whatever the device's
   * own copy gave, has the listener this refresh opened closed and keeps its
   * mark, `refreshFailed` rises and `refreshing` falls, so a later call
   * can open those reads again. A refresh that settles sooner drops the
   * bound.
   */
  refresh(): void {
    if (this.awaited.size > 0 || this.marks.size === 0) return;
    const reopened = [...this.marks];
    for (const held of reopened) this.awaited.add(held);
    untracked(() => this.failedAgain.set(false));
    this.bound = setTimeout(() => this.giveUp(), REFRESH_BOUND_MS);
    this.publish();
    for (const held of reopened) {
      if (this.awaited.has(held)) held.reopen();
    }
  }

  /**
   * Keeps `read` among the reads `reopenStopped` opens again whenever it
   * stands failed, until the caller goes, and hands it back for the caller's
   * own *Retry* to name. Called in the caller's injection context. It raises
   * no mark: `stale` says that rows on the page are old, and a read that
   * failed before it answered has brought none.
   */
  registerFailed(read: FailedRead): FailedRead {
    inject(DestroyRef).onDestroy(() => this.failed.delete(read));
    this.failed.add(read);
    return read;
  }

  /**
   * Opens again every read that stopped, whichever way: each registered one
   * that stands failed, and each marked one, as `refresh` does. The shell's
   * *Refresh* and a page's *Retry* both call it, so that one press is enough
   * where a page has a read of each kind.
   *
   * `pressed` is the read whose own *Retry* was pressed. It is opened first,
   * and alone told so. Another that it opened along with itself no longer
   * stands failed by its turn and is left, and one that fails again as it is
   * reopened is not opened a second time.
   */
  reopenStopped(pressed?: FailedRead): void {
    const others = [...this.failed].filter(read => read !== pressed);
    untracked(() => {
      pressed?.reopen(true);
      for (const read of others) {
        if (read.stands()) read.reopen(false);
      }
    });
    this.refresh();
  }

  /** Ends a refresh whose bound ran out: the reads still waited for keep their marks. */
  private giveUp(): void {
    this.bound = undefined;
    const hung = [...this.awaited];
    this.awaited.clear();
    for (const held of hung) held.abandon();
    if (hung.length > 0) untracked(() => this.failedAgain.set(true));
    this.publish();
  }

  private dropBound(): void {
    if (this.bound === undefined) return;
    clearTimeout(this.bound);
    this.bound = undefined;
  }

  /** Brings the signals in line with the marked and awaited reads, and drops the bound of a refresh that has settled. */
  private publish(): void {
    if (this.awaited.size === 0) this.dropBound();
    untracked(() => {
      this.anyStale.set(this.marks.size > 0);
      this.out.set(this.awaited.size > 0);
      if (this.marks.size === 0) this.failedAgain.set(false);
    });
  }
}
