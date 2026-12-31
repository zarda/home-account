import { DestroyRef, ElementRef, Injectable, Injector, afterEveryRender, inject, signal, untracked } from '@angular/core';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { PAGE_RELOAD } from './page-reload';

/** A failed state that can carry the way out, and the element it is drawn in. */
interface WayOut {
  host: HTMLElement;
  shown: () => boolean;
}

/**
 * Whether `host` is drawn: in the document, with a box, and not hidden by
 * itself or by what holds it. An element scrolled out of view is drawn.
 */
function isDrawn(host: HTMLElement): boolean {
  return host.getClientRects().length > 0 && getComputedStyle(host).visibility === 'visible';
}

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
  private injector = inject(Injector);
  private reloadPage = inject(PAGE_RELOAD);
  private known = signal(false);
  private waysOut = new Set<WayOut>();
  private offered = signal(false);
  private looking = false;

  /** True once the client has shut down. It never turns false again: only a reload brings a new client. */
  readonly gone = this.known.asReadonly();

  /** False on a device: the app has no page to reload there, and the reader is told to open the app again. */
  readonly canReload = this.reloadPage !== null;

  /**
   * True while a failed state the reader can see carries the way out of a
   * shutdown: *Reload page*, or on a device the words that say to open the
   * app again. It is true before the client goes as well, since such a state
   * turns its *Retry* into that way out at the moment of the shutdown.
   *
   * What is drawn is read from the page after each render, not from a
   * component's life: a tab's body is built at once and stays alive out of
   * the document while another tab is open, and a failed state in it helps
   * nobody. A page with tabs, or with a panel that closes, says nothing of
   * them here.
   */
  readonly wayOutOffered = this.offered.asReadonly();

  /**
   * Counts the caller among the failed states that carry the way out while
   * `shown` answers true and the caller's element is drawn. Called in the
   * injection context of the component whose element that is, whose going
   * takes it off the count. The first caller starts the look after each
   * render, so a page with nothing that can fail pays for none.
   */
  offersWayOut(shown: () => boolean): void {
    const wayOut: WayOut = { host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, shown };
    this.waysOut.add(wayOut);
    this.lookAfterEachRender();
    inject(DestroyRef).onDestroy(() => this.waysOut.delete(wayOut));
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

  private lookAfterEachRender(): void {
    if (this.looking) return;
    this.looking = true;
    afterEveryRender({ read: () => this.lookForWayOut() }, { injector: this.injector });
  }

  private lookForWayOut(): void {
    untracked(() => this.offered.set([...this.waysOut].some(({ host, shown }) => shown() && isDrawn(host))));
  }
}
