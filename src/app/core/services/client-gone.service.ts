import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { PAGE_RELOAD } from './page-reload';

/**
 * Whether this page's Firestore client has shut down, and the one thing
 * that helps once it has (#638). `FirestoreService` marks it as it learns of
 * the shutdown; a failed state reads it to offer a reload where a retry
 * could only fail again. It stands apart from `FirestoreService` so that
 * reading it builds no Firestore client.
 *
 * It also knows whether the page on screen holds a failed state that offers
 * the way out itself (`offersWayOut`), so that the shell's stale line, which
 * speaks for a page that still shows its rows, does not say it a second time.
 */
@Injectable({ providedIn: 'root' })
export class ClientGoneService {
  private reloadPage = inject(PAGE_RELOAD);
  private known = signal(false);
  private offers = signal(0);

  /** True once the client has shut down. It never turns false again: only a reload brings a new client. */
  readonly gone = this.known.asReadonly();

  /** False on a device: the app has no page to reload there, and the reader is told to open the app again. */
  readonly canReload = this.reloadPage !== null;

  /**
   * True while a failed state on the page carries the way out of a shutdown:
   * *Reload page*, or on a device the words that say to open the app again.
   * It is true before the client goes as well, since such a state turns its
   * *Retry* into that way out at the moment of the shutdown.
   */
  readonly wayOutOffered = computed(() => this.offers() > 0);

  /**
   * Counts the caller among the failed states that carry the way out for as
   * long as `shown` answers true and the caller stands. Called in the
   * caller's injection context, whose going takes it off the count.
   */
  offersWayOut(shown: () => boolean): void {
    effect(onCleanup => {
      if (!shown()) return;
      untracked(() => this.offers.update(count => count + 1));
      onCleanup(() => untracked(() => this.offers.update(count => count - 1)));
    });
  }

  /** Records that the client has shut down. */
  mark(): void {
    this.known.set(true);
  }

  /**
   * Throws the shutdown's refusal once the client is known gone. It opens
   * every call that would otherwise reach the SDK, which on a client whose
   * storage was cleared can leave it unanswered for good.
   */
  assertRunning(): void {
    if (untracked(this.known)) throw new ClientShutDownError();
  }

  /** Reloads the page, which starts a new client. Does nothing on a device. */
  reload(): void {
    this.reloadPage?.();
  }
}
