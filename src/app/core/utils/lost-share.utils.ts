import { ParamMap } from '@angular/router';

import { swallowed } from './swallowed.utils';

/**
 * Where a lost share is noted when its arrival is turned away. In session
 * storage, so the note lasts through a sign-in that reloads the page and ends
 * with the tab.
 */
export const LOST_SHARE_STORAGE_KEY = 'homeaccount_share_lost';

/** Whether an address is the share worker's word that it could not keep the files it was handed. */
export function isLostShareArrival(params: ParamMap): boolean {
  return params.get('source') === 'share' && params.get('error') === '1';
}

/**
 * Notes that a share was lost, not the address that said so: only whose it
 * was, the account signed in as it arrived, or nobody's where none was, which
 * the next to sign in may be told of.
 */
export function noteLostShare(userId: string | null): void {
  try {
    sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, userId ?? '');
  } catch (error) {
    swallowed(error, 'a browser that keeps nothing leaves the lost share unsaid, as it was before the note');
  }
}

/** Whether a lost share is noted and still to be said. */
export function lostShareNoted(): boolean {
  try {
    return sessionStorage.getItem(LOST_SHARE_STORAGE_KEY) !== null;
  } catch (error) {
    swallowed(error, 'storage that cannot be read was never written, so nothing is noted');
    return false;
  }
}

/**
 * Drops a note that is another account's than `userId`. A switch of account in
 * another tab reloads this one (ADR 0163), and the note lasts through that
 * reload, where nothing else tells the page that its account changed.
 */
export function dropForeignLostShareNote(userId: string): void {
  try {
    const owner = sessionStorage.getItem(LOST_SHARE_STORAGE_KEY);
    if (owner && owner !== userId) sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
  } catch (error) {
    swallowed(error, 'storage that cannot be read holds no note to drop');
  }
}

/** Forgets the note: the lost share has been said, or the account is gone. */
export function clearLostShareNote(): void {
  try {
    sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
  } catch (error) {
    swallowed(error, 'storage that refuses a removal refused the note as well');
  }
}
