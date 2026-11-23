/**
 * The receipt reconcile triggers' body, with every storage call injected, so a
 * unit test drives each branch over fakes. The Admin SDK deps are
 * ./receipt-reconcile-admin-deps, and index.ts only wires them in.
 *
 * A transaction's receipt images live at users/{uid}/receipts/{txId} for slot
 * 0 and users/{uid}/receipts/{txId}_{n} for slot n, as the app's
 * StorageService names them (./receipt-client-mirrors.test holds the two
 * together). The app deletes a slot's object before it empties the slot, and a
 * transaction's objects after the transaction; both sweeps are best-effort and
 * ask only for the slots the row named when read, so an object can outlive
 * every slot that named it and still count against the quota. These are the
 * backstop: an update deletes the object of each slot that write emptied, and
 * a delete deletes every object named for the transaction.
 *
 * Only an object written before the event goes. Another device may append into
 * a slot this write emptied, and its upload comes after the write it read; a
 * row may be written again under the same id; both stay. A delete names the
 * generation it read, so an object written again between the read and the
 * delete stays too. An update also keeps the object of a slot the row names
 * again when it reads the row. A redelivered or late event therefore deletes
 * nothing written after the event or written again since its read: each
 * delivery asks storage what is there now, and an object already gone is no
 * error. What none of this sees is an append that read the row before a
 * removal emptied its slot, uploaded before that removal committed, and
 * commits after the update reads the row: its object goes, and the row then
 * names an image that is gone. Nothing here writes Firestore, so no run sets
 * off another.
 */

import { receiptPrefixFor } from './receipt-quota';

export interface ReconcileLog {
  info(message: string, context: Record<string, unknown>): void;
  warn(message: string, context: Record<string, unknown>): void;
  error(message: string, error: unknown, context: Record<string, unknown>): void;
}

/** One object in the bucket, as storage describes it now. */
export interface StoredObject {
  /** The object's full name, users/{uid}/receipts/{name}. */
  readonly name: string;
  /** When this generation was written, in milliseconds since the epoch; NaN when storage did not say. */
  readonly created: number;
  /** This generation, which a delete names so that it cannot take a newer write of the same name. */
  readonly generation: string;
}

export interface ReceiptReconcileDeps {
  /** The object stored under `name` now; null when there is none. */
  object(name: string): Promise<StoredObject | null>;
  /** Every object whose name starts with `prefix`. */
  list(prefix: string): Promise<StoredObject[]>;
  /**
   * The fields of users/{uid}/transactions/{txId} as Firestore holds them now;
   * undefined when the document is gone. A read, never a write.
   */
  current(uid: string, txId: string): Promise<Record<string, unknown> | undefined>;
  /**
   * Deletes the generation of the object it is handed. False when nothing was
   * deleted: the object is gone, or holds a newer generation now.
   */
  remove(object: StoredObject): Promise<boolean>;
  log: ReconcileLog;
}

/** The wildcards of users/{uid}/transactions/{txId}. */
export interface TransactionParams {
  readonly uid: string;
  readonly txId: string;
}

/** A document's snapshot as an event carries it. */
export interface EventSnapshot {
  data(): Record<string, unknown> | undefined;
}

/**
 * What the update trigger reads from a Firestore document-updated event.
 * Structural rather than the SDK's event type, so a unit test builds one
 * without the Functions runtime; index.ts hands the SDK's event straight in.
 */
export interface TransactionUpdatedEvent {
  readonly params: TransactionParams;
  /** When the update was made, as the event states it (RFC 3339). */
  readonly time: string;
  /** The document before and after the update; an event without them touches nothing. */
  readonly data?: { readonly before: EventSnapshot; readonly after: EventSnapshot } | undefined;
}

/**
 * What the delete trigger reads from a Firestore document-deleted event: the
 * path and the time, never the deleted document, whose slots another device
 * may have refilled after the read that decided the delete.
 */
export interface TransactionDeletedEvent {
  readonly params: TransactionParams;
  /** When the delete was made, as the event states it (RFC 3339). */
  readonly time: string;
}

export interface ReconcileResult {
  /**
   * swept: every object no slot names that is older than the event is gone (a
   * redelivery sweeps nothing and says so too); skipped: the event could not
   * be read, so storage was asked nothing; failed: a permanent failure, logged.
   */
  outcome: 'swept' | 'skipped' | 'failed';
  /** Objects deleted by this delivery. */
  deleted: number;
}

/**
 * The HTTP statuses a later delivery can outlast: a timeout, a rate limit and
 * the server's own failures. Any other status (a refusal, a bad request)
 * answers a retry the same way for the whole retry window.
 */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([408, 429, 500, 502, 503, 504]);

/** The socket failures the storage client gives up on after its own retries. */
const TRANSIENT_SOCKET_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
]);

/** Whether a later delivery of the event may succeed where this one failed. */
export function isTransientStorageError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  if (typeof code === 'number') return TRANSIENT_STATUSES.has(code);
  return typeof code === 'string' && TRANSIENT_SOCKET_CODES.has(code);
}

/** The name of a transaction's slot under its owner's prefix: the bare id for slot 0, `{id}_{n}` for slot n. */
export function receiptObjectName(transactionId: string, slot: number): string {
  return slot === 0 ? transactionId : `${transactionId}_${slot}`;
}

/** The full name of a transaction's slot in the bucket. */
export function receiptObjectPath(uid: string, transactionId: string, slot: number): string {
  return `${receiptPrefixFor(uid)}${receiptObjectName(transactionId, slot)}`;
}

/**
 * The slot a name under the owner's prefix holds for the transaction, or null
 * when the name is not exactly one the app writes for it: the id, or the id,
 * an underscore and a slot from 1 written without a leading zero. Another id
 * that starts with this one (a queued scan's `-1` beside its `-12`) is listed
 * by the same prefix and is left out here.
 */
export function slotOfObject(transactionId: string, objectName: string): number | null {
  if (objectName === transactionId) return 0;
  if (!objectName.startsWith(`${transactionId}_`)) return null;
  const slot = objectName.slice(transactionId.length + 1);
  return /^[1-9]\d*$/.test(slot) ? Number(slot) : null;
}

/**
 * Which slots of a stored row name an image: `receiptUrls` where the row has
 * it, otherwise a legacy row's single `receiptUrl` as slot 0. Where the array
 * is, `receiptUrl` is only its pointer to the first image and is not read. An
 * empty string is a tombstone.
 */
export function namedSlots(fields: Record<string, unknown> | undefined): boolean[] {
  if (!fields) return [];
  const slots: unknown[] = Array.isArray(fields['receiptUrls']) ? fields['receiptUrls'] : [fields['receiptUrl']];
  return slots.map(url => typeof url === 'string' && url !== '');
}

/** The slots the row named before a write that it no longer names after: a tombstone, a shortened array, or the fields gone. */
export function emptiedSlots(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown> | undefined
): number[] {
  const named = namedSlots(after);
  return namedSlots(before).flatMap((was, slot) => (was && !named[slot] ? [slot] : []));
}

function contextOf(trigger: 'update' | 'delete', params: TransactionParams): Record<string, unknown> {
  return { trigger, uid: params.uid, transactionId: params.txId };
}

/**
 * An update of users/{uid}/transactions/{txId}: the object of each slot the
 * write emptied, when it was written before the update and the row does not
 * name that slot again now. An update that empties no slot asks storage
 * nothing.
 *
 * The row is read once, and only when an emptied slot's object is still
 * there. An append that read the row before a removal emptied the slot
 * uploads before that removal commits and commits after it, naming the slot
 * again; its object is older than this update, and the read is what keeps it.
 * A row gone since leaves the sweep to the update alone. What the read cannot
 * see is such an append committing after it: its object goes, and the row
 * then names an image that is gone. A read that fails deletes nothing.
 */
export async function handleTransactionUpdated(
  deps: ReceiptReconcileDeps,
  event: TransactionUpdatedEvent
): Promise<ReconcileResult> {
  const context = contextOf('update', event.params);
  const at = Date.parse(event.time);
  if (!event.data || Number.isNaN(at)) {
    deps.log.warn('receipt sweep skipped: the event carries no snapshots or no time', context);
    return { outcome: 'skipped', deleted: 0 };
  }
  const slots = emptiedSlots(event.data.before.data(), event.data.after.data());
  const { uid, txId } = event.params;
  return sweep(deps, context, at, async () => {
    const found: Array<{ slot: number; object: StoredObject }> = [];
    for (const slot of slots) {
      const object = await deps.object(receiptObjectPath(uid, txId, slot));
      if (object) found.push({ slot, object });
    }
    if (found.length === 0) return [];
    const namedNow = namedSlots(await deps.current(uid, txId));
    return found.filter(({ slot }) => !namedNow[slot]).map(({ object }) => object);
  });
}

/**
 * A delete of users/{uid}/transactions/{txId}: every object named exactly for
 * the transaction, whatever its slots held when read, when it was written
 * before the delete.
 */
export async function handleTransactionDeleted(
  deps: ReceiptReconcileDeps,
  event: TransactionDeletedEvent
): Promise<ReconcileResult> {
  const context = contextOf('delete', event.params);
  const at = Date.parse(event.time);
  if (Number.isNaN(at)) {
    deps.log.warn('receipt sweep skipped: the event carries no time', context);
    return { outcome: 'skipped', deleted: 0 };
  }
  const prefix = receiptPrefixFor(event.params.uid);
  return sweep(deps, context, at, async () =>
    (await deps.list(`${prefix}${event.params.txId}`)).filter(
      object => slotOfObject(event.params.txId, object.name.slice(prefix.length)) !== null
    )
  );
}

/**
 * Deletes each object found that was written before `at`. A transient failure
 * is rethrown, so the event is delivered again and the sweep starts over from
 * what is left; any other is logged with its error and the event let go.
 */
async function sweep(
  deps: ReceiptReconcileDeps,
  context: Record<string, unknown>,
  at: number,
  find: () => Promise<StoredObject[]>
): Promise<ReconcileResult> {
  let deleted = 0;
  try {
    for (const object of await find()) {
      if (object.created < at && (await deps.remove(object))) deleted += 1;
    }
  } catch (error) {
    if (isTransientStorageError(error)) {
      deps.log.warn('receipt sweep interrupted; it runs again on the next delivery', {
        ...context,
        deleted,
        code: (error as { code: unknown }).code,
      });
      throw error;
    }
    deps.log.error('receipt sweep failed', error, { ...context, deleted });
    return { outcome: 'failed', deleted };
  }
  if (deleted > 0) deps.log.info('receipt sweep deleted objects no slot names', { ...context, deleted });
  return { outcome: 'swept', deleted };
}
