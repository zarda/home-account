import { Injectable, signal, untracked } from '@angular/core';
import { Observable, Subscription, defer } from 'rxjs';
import { listenerStopped, readFailed } from '../utils/firebase-error.utils';

/** One held read, as `refresh` sees it. */
interface HeldRead {
  /** Opens the read's listener again, in place of the one that stopped. */
  reopen: () => void;
}

/**
 * Live reads that stopped after they had answered (#642). A page that
 * already shows its rows keeps them when its listener later fails, and until
 * now nothing said that they had stopped updating. A service wraps its live
 * read in `hold`; the shell reads `stale` to say once that what is shown may
 * be out of date, and its Refresh calls `refresh`.
 *
 * It knows nothing of Firestore: a read is whatever `open` answers, and a
 * failure is judged by `readFailed` alone. Every signal is written outside
 * any reactive context, since a listener may answer or fail inside its own
 * `subscribe`, which a caller may reach from a computation.
 */
@Injectable({ providedIn: 'root' })
export class StaleReadsService {
  private marks = new Set<HeldRead>();
  private awaited = new Set<HeldRead>();
  private anyStale = signal(false);
  private out = signal(false);
  private failedAgain = signal(false);

  /** True while any held read stands stopped behind the rows it last gave. */
  readonly stale = this.anyStale.asReadonly();

  /** True from a `refresh` that opened something until each read it opened has answered, failed or been let go. */
  readonly refreshing = this.out.asReadonly();

  /**
   * True once a read that `refresh` opened failed again before it answered.
   * It falls as the next refresh starts and when no read is marked any more.
   */
  readonly refreshFailed = this.failedAgain.asReadonly();

  /**
   * A live read that outlives a late failure. Subscribing opens `open()`,
   * and what it answers flows through.
   *
   * Until the first answer the read is not held at all: an error or a
   * completion reaches the subscriber as it is, with no warning from here,
   * so a caller's failed state and its own `listenerStopped` work as before.
   *
   * After an answer, a failure (`readFailed`) is warned of once through
   * `listenerStopped(owner, read)`, marks the read stale and ends nothing:
   * the subscriber hears neither an error nor a completion and keeps what it
   * has, until `refresh` opens the read again and its answers follow on the
   * same subscription. A refusal or an abort still reaches the subscriber as
   * an error and leaves no mark, and so does a completion as a completion.
   *
   * Unsubscribing closes whichever listener is open and clears the read's
   * mark.
   */
  hold<T>(owner: string, read: string, open: () => Observable<T>): Observable<T> {
    return new Observable<T>(subscriber => {
      const warn = listenerStopped(owner, read);
      let answered = false;
      let listener = Subscription.EMPTY;

      const connect = (): void => {
        let answeredHere = false;
        const opened = new Subscription();
        listener = opened;
        opened.add(
          defer(open).subscribe({
            next: value => {
              if (subscriber.closed) return;
              answered = true;
              answeredHere = true;
              this.marks.delete(held);
              this.awaited.delete(held);
              this.publish();
              subscriber.next(value);
            },
            error: (error: unknown) => {
              if (subscriber.closed) return;
              if (!answered || !readFailed(error)) {
                subscriber.error(error);
                return;
              }
              this.awaited.delete(held);
              this.marks.add(held);
              if (answeredHere) warn(error);
              else untracked(() => this.failedAgain.set(true));
              this.publish();
            },
            complete: () => {
              if (!subscriber.closed) subscriber.complete();
            },
          })
        );
      };
      const held: HeldRead = { reopen: connect };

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
   * own first answer; one that fails again keeps its mark and raises
   * `refreshFailed`, without a second warning for a stop already warned of.
   * While a refresh is out a further call opens nothing, and with no read
   * marked there is nothing to open.
   */
  refresh(): void {
    if (this.awaited.size > 0 || this.marks.size === 0) return;
    const reopened = [...this.marks];
    for (const held of reopened) this.awaited.add(held);
    untracked(() => this.failedAgain.set(false));
    this.publish();
    for (const held of reopened) {
      if (this.awaited.has(held)) held.reopen();
    }
  }

  /** Brings the signals in line with the marked and awaited reads. */
  private publish(): void {
    untracked(() => {
      this.anyStale.set(this.marks.size > 0);
      this.out.set(this.awaited.size > 0);
      if (this.marks.size === 0) this.failedAgain.set(false);
    });
  }
}
