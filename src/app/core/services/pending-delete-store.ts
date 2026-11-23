/**
 * The deletes this device has confirmed and not yet seen settle, per account.
 * PendingDeleteService keeps a row here the moment its delete is confirmed
 * and forgets it once the delete is taken back, made, or has failed (its row
 * is back on screen then). A delete that met nobody signed in, or was still
 * running when its page went, stays, so that account's next signed-in start
 * on this device can finish it: a page closed, or an app swiped away, inside
 * the Undo window loses the timer and the chain that sweeps the receipts and
 * recalculates the budget, never the record.
 *
 * Each record holds what that finish needs once the row itself is gone: the
 * row's id, the receipt slots that held an image, its type and its category.
 *
 * It lives in localStorage, written before defer returns (IndexedDB is
 * asynchronous and may not land before the page goes), and is a convenience,
 * as ledger-journal.ts's journal is: a private window, cleared site data or a
 * full storage can lose it. Every access is caught; what cannot be read is
 * read as nothing kept, and a write that is refused keeps nothing, so no
 * storage can stop a delete. A record of another shape, from an older or a
 * newer build, is left out of a read and goes at the next write.
 */

import { InjectionToken } from '@angular/core';
import { Transaction, TransactionType, receiptImageSlots } from '../../models';

/** One confirmed delete the device keeps until it settles. */
export interface KeptDelete {
  readonly id: string;
  /** The slots that held a receipt image when the delete was confirmed, tombstones left out. */
  readonly slots: readonly number[];
  readonly type: TransactionType;
  readonly categoryId: string;
}

export function keptDeletesKey(uid: string): string {
  return `transactions.pendingDeletes.${uid}`;
}

/**
 * The Web Lock the page that confirmed a delete holds until it settles, so
 * no other tab, and no reconnect, finishes one whose Undo is still up.
 */
export function pendingDeleteLockName(uid: string, id: string): string {
  return `pending-delete:${uid}:${id}`;
}

/**
 * The token's own factory: the browser's Web Locks, or null where it has
 * none or will not say. The navigator is a parameter for the spec.
 */
export function lockManagerFactory(nav: Pick<Navigator, 'locks'> | undefined = globalThis.navigator): LockManager | null {
  try {
    return nav?.locks ?? null;
  } catch {
    return null;
  }
}

/** The browser's Web Locks, null where there are none; a token so a spec can hand in its own. */
export const LOCK_MANAGER = new InjectionToken<LockManager | null>('LOCK_MANAGER', {
  providedIn: 'root',
  factory: () => lockManagerFactory()
});

/** The browser's localStorage; it can throw (blocked site data), so each caller reads it inside its own try. */
function storage(): Storage | null {
  return globalThis.localStorage ?? null;
}

function readJson(key: string): unknown {
  try {
    const text = storage()?.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Writes `value`, or removes the key for null; false when the browser refused it. */
function writeJson(key: string, value: unknown): boolean {
  try {
    const store = storage();
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isSlot(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isKept(value: unknown): value is KeptDelete {
  const kept = value as Partial<Record<keyof KeptDelete, unknown>> | null;
  return !!kept && typeof kept === 'object'
    && typeof kept.id === 'string' && kept.id !== ''
    && Array.isArray(kept.slots) && kept.slots.every(isSlot)
    && (kept.type === 'expense' || kept.type === 'income')
    && typeof kept.categoryId === 'string';
}

/** The account's kept deletes, oldest first, with anything malformed left out. */
export function readKeptDeletes(uid: string): KeptDelete[] {
  const stored = readJson(keptDeletesKey(uid));
  if (!Array.isArray(stored)) return [];
  return stored.filter(isKept).map(({ id, slots, type, categoryId }) => ({ id, slots, type, categoryId }));
}

function writeKept(uid: string, kept: readonly KeptDelete[]): void {
  writeJson(keptDeletesKey(uid), kept.length === 0 ? null : kept);
}

/** Keeps a confirmed delete, in place of one kept before for the same row. */
export function keepDelete(uid: string, transaction: Transaction): void {
  const kept = readKeptDeletes(uid).filter(record => record.id !== transaction.id);
  kept.push({
    id: transaction.id,
    slots: receiptImageSlots(transaction).map(image => image.slot),
    type: transaction.type,
    categoryId: transaction.categoryId
  });
  writeKept(uid, kept);
}

/** Forgets the row's kept delete; a row not kept is ignored. */
export function forgetKeptDelete(uid: string, id: string): void {
  const kept = readKeptDeletes(uid);
  const left = kept.filter(record => record.id !== id);
  if (left.length === kept.length) return;
  writeKept(uid, left);
}

/** Every delete this device keeps for one account: for an erased account. */
export function clearKeptDeletes(uid: string): void {
  writeJson(keptDeletesKey(uid), null);
}
