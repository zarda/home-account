import { Injectable, inject, signal } from '@angular/core';
import { PAGE_RELOAD } from './page-reload';

/**
 * Whether this page's Firestore client has shut down, and the one thing
 * that helps once it has (#638). `FirestoreService` marks it as it learns of
 * the shutdown; a failed state reads it to offer a reload where a retry
 * could only fail again. It stands apart from `FirestoreService` so that
 * reading it builds no Firestore client.
 */
@Injectable({ providedIn: 'root' })
export class ClientGoneService {
  private reloadPage = inject(PAGE_RELOAD);
  private known = signal(false);

  /** True once the client has shut down. It never turns false again: only a reload brings a new client. */
  readonly gone = this.known.asReadonly();

  /** False on a device: the app has no page to reload there, and the reader is told to open the app again. */
  readonly canReload = this.reloadPage !== null;

  /** Records that the client has shut down. */
  mark(): void {
    this.known.set(true);
  }

  /** Reloads the page, which starts a new client. Does nothing on a device. */
  reload(): void {
    this.reloadPage?.();
  }
}
