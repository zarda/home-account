import { Injectable, computed, inject, signal } from '@angular/core';
import { effectiveUndoWindowMs } from '../../models';
import { AuthService } from './auth.service';

/**
 * How long the next delete's Undo waits, for PendingDeleteService, which
 * reads it as each delete is asked for.
 *
 * The length is the account's (effectiveUndoWindowMs), with one thing laid
 * over it: a length picked in Settings whose save has not answered yet. The
 * profile's signal takes a preference only once its write is acknowledged,
 * which offline is not before the reconnect, so a reader who picked two
 * minutes and went back to delete a row was still given ten seconds (ADR
 * 0203, Known gaps). The pick is held here from the moment it is made and
 * dropped when its save answers: a save that landed has put the length in
 * the profile by then, and a refused one leaves the account's length, which
 * is what the select goes back to (ADR 0305).
 *
 * The select in Settings reads the same length, so the select and the
 * window agree while a save is out. The profile is not moved before its write,
 * so what a refused save puts a control back to, and what the preferences
 * sync applies, are the stored values as before (ADRs 0293 and 0300).
 */
@Injectable({ providedIn: 'root' })
export class UndoWindowService {
  private readonly auth = inject(AuthService);

  /** The length picked and not yet answered for, and the account it was picked on. */
  private readonly picked = signal<{ owner: string | null; seconds: number } | null>(null);

  private picks = 0;

  /**
   * The window in milliseconds, 0 when it is turned off: the length picked
   * while its save is out, on the account it was picked on, and the
   * account's own otherwise. A signal, so the select in Settings shows the
   * length a delete is given, on a panel opened again while a save is still
   * out as on the one the pick was made on.
   */
  readonly windowMs = computed(() => {
    const account = this.auth.currentUser();
    const picked = this.picked();
    if (picked && picked.owner === (account?.id ?? null)) {
      return effectiveUndoWindowMs({ undoWindowSeconds: picked.seconds });
    }
    return effectiveUndoWindowMs(account?.preferences);
  });

  /**
   * Holds `seconds` as the window from now, and answers what to call once
   * the save of that pick has answered, landed or refused, which drops it.
   * A pick made since is left standing: it is that pick's save which drops
   * it.
   */
  hold(seconds: number): () => void {
    const pick = ++this.picks;
    this.picked.set({ owner: this.auth.currentUser()?.id ?? null, seconds });
    return () => {
      if (this.picks === pick) this.picked.set(null);
    };
  }
}
