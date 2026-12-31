import { Injectable, inject, signal, computed, effect, untracked, OnDestroy } from '@angular/core';
import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { PwaService } from './pwa.service';
import { AuthService } from './auth.service';
import { AIStrategyService } from './ai-strategy.service';
import { ClientGoneService } from './client-gone.service';
import { QueueSyncNoticeService, QueueSyncOutcome } from './queue-sync-notice.service';
import { newSeed, opaqueRowId } from '../utils/opaque-id.utils';

/**
 * The two stores the queue keeps on the device: the images waiting to be
 * read, and the log of what each sync did.
 */
interface OfflineQueueDB extends DBSchema {
  'pending-images': {
    key: string;
    value: QueuedImage;
    indexes: { 'by-created': number };
  };
  'sync-log': {
    key: string;
    value: SyncLogEntry;
    indexes: { 'by-timestamp': number };
  };
}

export type QueueStatus = 'pending' | 'processing' | 'completed' | 'failed';

/** Thrown when something tries to queue an item with nobody signed in. */
export const QUEUE_NOT_SIGNED_IN = 'QUEUE_NOT_SIGNED_IN';

/**
 * Thrown when a write arrives after another tab took the database for a
 * newer version. Distinct from the handle simply not being open yet: before
 * the first open there is nothing on the device to act on, while here the
 * rows are still there and untouched by whatever was asked for.
 */
export const QUEUE_CLOSED_FOR_UPGRADE = 'QUEUE_CLOSED_FOR_UPGRADE';

export interface QueuedImage {
  id: string;
  /**
   * The account that captured this image. The queue is one device-global
   * IndexedDB, so without an owner an item drained on reconnect landed in
   * whichever account happened to be signed in at that moment.
   */
  userId: string;
  fileName: string;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
  createdAt: number;
  status: QueueStatus;
  retryCount: number;
  lastError?: string;
  /**
   * 32 lower-case hex characters of randomness, drawn when the image is
   * queued, from which the ledger ids of its rows are derived. Absent on an
   * entry the previous build queued, whose rows keep that build's ids.
   */
  rowSeed?: string;
  /**
   * How many of this receipt's rows are in the ledger, as the last try that
   * wrote it down knew: the drain passes the count with a `failed` mark, or
   * with a hand-back after rows landed, and it only ever grows. Absent until a
   * try lands a row and on an entry an earlier build queued, which read as
   * none. A later try that never reaches the ledger, because its read threw
   * or found nothing, has no other way to know that part of the receipt is in.
   */
  landed?: number;
}

export interface SyncLogEntry {
  id: string;
  /** The account the logged item belonged to. */
  userId: string;
  timestamp: number;
  action: 'sync_started' | 'sync_completed' | 'sync_failed' | 'item_processed' | 'item_failed';
  itemId?: string;
  details?: string;
}

export interface QueueStats {
  pendingImages: number;
  failedItems: number;
  lastSyncTime: number | null;
}

export const DB_NAME = 'homeaccount-offline-queue';
/**
 * v2 added `userId` to every queued record. Rows written by v1 carry no owner
 * and cannot be safely attributed to anyone, so the upgrade drops them: the
 * queue only fills while offline with no engine available, so in practice
 * there is rarely anything to drop, and guessing an owner is the bug itself.
 *
 * v3 removes the `pending-transactions` store. Nothing in the shipped app ever
 * wrote to it, so it is empty on every device that has one, and deleting an
 * object store is only legal inside a `versionchange` transaction — which is
 * what makes the bump necessary rather than optional. It fires
 * `blocking`/`blocked` at other open tabs, both of which are handled below.
 */
const DB_VERSION = 3;
/** How many tries a queued image gets; no sync hands over one that has used them. */
export const MAX_RETRY_COUNT = 3;

/**
 * The ledger id of the row at `index` among those read off a queued image.
 * The seed and the position are both stable across a reclaim, so a replay of
 * the same image aims at the documents the first pass wrote instead of at
 * fresh ones. This is the only place that says how a row of that image is
 * named, so the drain writes, skips and plans attachments by one id.
 *
 * A seeded entry's rows are named by a digest of its seed and the position:
 * a shared row's household copy carries the row's id, while the queue id
 * minted in `queueImage` below holds the moment the photo was queued and is
 * shared by every row read off it (#466). An entry the previous build
 * queued has no seed, and keeps that build's `${id}-${index}`, so a drain
 * it left half done resumes at the documents already written. The field's
 * absence decides, not the id's shape. `rowSeed` is a required key, so a
 * caller holding only the queue id cannot fall into that branch by leaving
 * it out.
 */
export async function queueRowTxId(
  item: { id: string; rowSeed: string | undefined },
  index: number,
): Promise<string> {
  return item.rowSeed ? opaqueRowId('scan', item.rowSeed, index) : `${item.id}-${index}`;
}

/**
 * The File a queued record was made from, rebuilt from the bytes it holds.
 * It takes a record already read rather than an id, so the drain reads the
 * entry once and checks the owner on it before the photo is built or handed on.
 */
export function queuedImageFile(record: Pick<QueuedImage, 'data' | 'fileName' | 'mimeType'>): File {
  return new File([record.data], record.fileName, { type: record.mimeType });
}

@Injectable({ providedIn: 'root' })
export class OfflineQueueService implements OnDestroy {
  private pwaService = inject(PwaService);
  private authService = inject(AuthService);
  private aiStrategy = inject(AIStrategyService);
  private syncNotice = inject(QueueSyncNoticeService);
  private client = inject(ClientGoneService);

  private db: IDBPDatabase<OfflineQueueDB> | null = null;
  private syncInProgress = false;
  private onlineHandler: (() => void) | null = null;

  /**
   * Lowered by `closeForUpgrade` when another tab takes the database for a
   * newer version, which this tab cannot reopen.
   */
  private _isReady = signal<boolean>(false);
  private _waitingCount = signal<number>(0);
  private _readingCount = signal<number>(0);
  private _failedCount = signal<number>(0);
  private _isSyncing = signal<boolean>(false);
  private _lastSyncTime = signal<number | null>(null);
  private _syncProgress = signal<number>(0);
  private _closedForUpgrade = signal<boolean>(false);

  /**
   * True once the database is open and the launch's sweep has handed
   * interrupted rows back, so a sync fired off it cannot race past a row still
   * marked `processing`.
   */
  isReady = computed(() => this._isReady());
  /** What a drain looks at: the entries waiting and the entries that failed. */
  pendingCount = computed(() => this._waitingCount() + this._failedCount());
  waitingCount = this._waitingCount.asReadonly();
  /** The entries handed to the reader and not yet answered for. */
  readingCount = this._readingCount.asReadonly();
  failedCount = this._failedCount.asReadonly();
  isSyncing = computed(() => this._isSyncing());
  lastSyncTime = computed(() => this._lastSyncTime());
  syncProgress = computed(() => this._syncProgress());
  hasPendingItems = computed(() => this.pendingCount() > 0);
  /** Set once `blocking` closes the handle; nothing in this tab reopens it. */
  closedForUpgrade = computed(() => this._closedForUpgrade());

  constructor() {
    this.initializeDB();
    this.setupListeners();
    effect(() => {
      this.authService.userId();
      untracked(() => {
        this.updatePendingCount().catch(error => {
          console.error('[OfflineQueue] Failed to recount pending items:', error);
        });
      });
    });
  }

  ngOnDestroy(): void {
    this.cleanup();
  }

  /** The signed-in account, or null. Every read is scoped to it. */
  private currentUserId(): string | null {
    return this.authService.userId();
  }

  /**
   * The signed-in account, refusing to queue without one. Better to fail the
   * capture loudly than to write a row nobody owns, which is unreachable
   * afterwards and cannot be attributed later.
   */
  private requireUserId(): string {
    const userId = this.currentUserId();
    if (!userId) {
      throw new Error(QUEUE_NOT_SIGNED_IN);
    }
    return userId;
  }

  /** Items belonging to the signed-in account; empty when signed out. */
  private ownedBy<T extends { userId: string }>(items: T[]): T[] {
    const userId = this.currentUserId();
    if (!userId) return [];
    return items.filter(item => item.userId === userId);
  }

  private async initializeDB(): Promise<void> {
    try {
      this.db = await openDB<OfflineQueueDB>(DB_NAME, DB_VERSION, {
        upgrade(db, oldVersion, _newVersion, transaction) {
          if (!db.objectStoreNames.contains('pending-images')) {
            const imageStore = db.createObjectStore('pending-images', { keyPath: 'id' });
            imageStore.createIndex('by-created', 'createdAt');
          }

          if (!db.objectStoreNames.contains('sync-log')) {
            const logStore = db.createObjectStore('sync-log', { keyPath: 'id' });
            logStore.createIndex('by-timestamp', 'timestamp');
          }

          if (oldVersion > 0 && oldVersion < 2) {
            console.warn('[OfflineQueue] Dropping queued items written before per-account ownership');
            transaction.objectStore('pending-images').clear();
            transaction.objectStore('sync-log').clear();
          }

          /**
           * Cast, because the schema type no longer admits the store: the code
           * that removes it is the only place its name may still be spelled.
           */
          const legacyStore = 'pending-transactions' as unknown as 'pending-images';
          if (db.objectStoreNames.contains(legacyStore)) {
            db.deleteObjectStore(legacyStore);
          }
        },
        blocked: () => {
          console.warn('[OfflineQueue] Upgrade blocked by another open tab');
        },
        blocking: () => this.closeForUpgrade(),
      });

      await this.reclaimInterruptedWork();

      this._isReady.set(true);
      await this.updatePendingCount();
    } catch (error) {
      console.error('[OfflineQueue] Failed to initialize database:', error);
    }
  }

  /**
   * Another tab wants a newer version. Close, or it waits forever and that
   * tab's queue never initializes. This tab cannot reopen at the old
   * version, so the writes whose answer is acted on say what became of
   * them: `queueImage` and `clearAll` throw and `updateImageStatus` answers
   * false. `removeImage`, `clearCompleted` and `clearFailed` still return
   * silently — nothing reads their outcome yet — and `closedForUpgrade` is
   * what the screen reads to explain any of it.
   */
  private closeForUpgrade(): void {
    console.warn('[OfflineQueue] Closing so a newer version can open');
    this.db?.close();
    this.db = null;
    this._isReady.set(false);
    this._closedForUpgrade.set(true);
  }

  /**
   * Return anything still marked `processing` to `pending`.
   *
   * `syncQueue` marks an item `processing` and then only dispatches a DOM
   * event — it cannot await the processor's work, which is `void`-ed. A tab
   * closed mid-receipt, an app swiped away, or an iOS WebView killed in the
   * background therefore strands the row, and `processing` is invisible to
   * every getter, counter, retry and clear: the receipt is silently lost while
   * its bytes stay in IndexedDB. Nothing can legitimately be in flight at the
   * moment the database is opened, so anything wearing that status is wreckage.
   *
   * Three deliberate choices:
   *
   * - **No `DB_VERSION` bump of its own.** This rewrites a field value, not a
   *   schema, and a bump fires `blocking`/`blocked` at every other open tab.
   * - **Not scoped by owner**, unlike everything else here. At open time there
   *   is usually nobody signed in yet, and `ownedBy()` would leave another
   *   account's row wedged forever. Ownership is still enforced on every
   *   listing, at dispatch, and by the processor on the record it reads, before
   *   anything is written.
   * - **Charged a retry.** Without one, a row whose processing reliably kills
   *   the tab strands and re-strands on every launch, burning an AI call each
   *   time. With one it retires to `failed` after MAX_RETRY_COUNT — visible,
   *   retryable and clearable, rather than a black hole.
   *
   * A row reclaimed here can be re-processed after its work already landed;
   * that window is narrower than losing the receipt outright, and the same
   * race already exists between two tabs coming online together, since
   * `syncInProgress` is per-instance.
   *
   * A sweep that fails is logged rather than thrown, so the queue still opens:
   * leaving `_isReady` false would strand every row, not just the wreckage.
   */
  private async reclaimInterruptedWork(): Promise<void> {
    if (!this.db) return;

    try {
      const tx = this.db.transaction('pending-images', 'readwrite');
      let reclaimed = 0;

      let cursor = await tx.store.openCursor();
      while (cursor) {
        const record = cursor.value;
        if (record.status === 'processing') {
          await cursor.update({
            ...record,
            status: 'pending',
            lastError: 'Reclaimed after an interrupted sync',
            retryCount: (record.retryCount ?? 0) + 1,
          });
          reclaimed += 1;
        }
        cursor = await cursor.continue();
      }

      await tx.done;
      if (reclaimed > 0) {
        console.warn(`[OfflineQueue] Reclaimed ${reclaimed} item(s) interrupted mid-sync`);
      }
    } catch (error) {
      console.error('[OfflineQueue] Failed to reclaim interrupted items:', error);
    }
  }

  /**
   * A connection that comes back drains the queue only while Auto-sync is on.
   * The switch is read at the event, off the signal the settings page writes
   * rather than the stored blob, so the two agree even where storage refused
   * the write. With it off the receipts wait for Sync Now, which calls
   * `syncQueue()` itself and drains whatever the switch says.
   */
  private setupListeners(): void {
    this.onlineHandler = () => {
      if (this.aiStrategy.preferences().autoSync && this.pwaService.isOnline() && this.hasPendingItems()) {
        void this.syncOnReconnect();
      }
    };
    window.addEventListener('online', this.onlineHandler);
  }

  /**
   * The sync a returning connection starts, and the notice for what it found:
   * how many receipts are out of tries and whether it broke off, through
   * `QueueSyncNoticeService.afterReconnect`. Nothing but the sync's own answer
   * is awaited, so the notice is up as soon as the receipts are handed over and
   * before any of them can be read. Where the account changed while the sync
   * ran nothing is said: the counts were made for the account that left.
   * `syncQueue()` itself raises nothing, since a caller that asks by hand
   * reports for itself.
   */
  private async syncOnReconnect(): Promise<void> {
    const account = this.currentUserId();
    const outcome = await this.syncQueue();
    if (account !== this.currentUserId()) return;
    this.syncNotice.afterReconnect(outcome, MAX_RETRY_COUNT);
  }

  /**
   * Closes the database and forgets the handle, as `closeForUpgrade` does, so a
   * recount after it reads 0 instead of asking a closed handle.
   */
  private cleanup(): void {
    if (this.onlineHandler) {
      window.removeEventListener('online', this.onlineHandler);
    }
    this.db?.close();
    this.db = null;
  }

  /**
   * Queue an image for later processing.
   */
  async queueImage(file: File): Promise<string> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }
    const userId = this.requireUserId();

    const id = `img_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const arrayBuffer = await file.arrayBuffer();

    const queuedImage: QueuedImage = {
      id,
      userId,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
      data: arrayBuffer,
      createdAt: Date.now(),
      status: 'pending',
      retryCount: 0,
      rowSeed: newSeed(),
    };

    await this.db.put('pending-images', queuedImage);
    await this.updatePendingCount();
    await this.logSync('item_processed', id, 'Image queued for processing');

    return id;
  }

  /**
   * Queue multiple images.
   */
  async queueImages(files: File[]): Promise<string[]> {
    const ids: string[] = [];
    for (const file of files) {
      const id = await this.queueImage(file);
      ids.push(id);
    }
    return ids;
  }

  /**
   * Get all pending images.
   */
  async getPendingImages(): Promise<QueuedImage[]> {
    if (!this.db) return [];

    const all = await this.db.getAllFromIndex('pending-images', 'by-created');
    return this.ownedBy(all)
      .filter(img => img.status === 'pending' || img.status === 'failed');
  }

  /**
   * Get a queued image by ID regardless of owner.
   *
   * This is the drain's one read of an entry: the processor takes the owner,
   * the photo (`queuedImageFile`) and the row seed off the record it
   * returns. It is owner-blind on purpose. "Another account's, leave it for
   * them" and "gone" are different outcomes, and only the unfiltered record
   * tells them apart, so the processor checks the owner on that record
   * before it builds the photo, hands it on or writes anything.
   */
  async peekQueuedImage(id: string): Promise<QueuedImage | undefined> {
    if (!this.db) return undefined;
    return this.db.get('pending-images', id);
  }

  /**
   * Update image status.
   *
   * Returns false when the write was dropped — the database is closed, or
   * the record is already gone (a queue drained mid-write is the normal way
   * that happens) — a caller told the status has changed, and silently doing
   * nothing about it looks identical to success.
   *
   * A write handed a reason charges the entry a try, whatever the reason
   * holds: an empty one is charged like any other and stored as `Unknown
   * error`, so a failure whose error carried no message cannot be handed over
   * past `MAX_RETRY_COUNT`. Only a write with no reason at all charges none.
   *
   * `landed`, when given, is how many of the receipt's rows the caller knows
   * to be in the ledger; the entry keeps the larger of it and what it held.
   *
   * The answer is about the write alone. The recount of the badge that
   * follows it is caught and logged here: once the `put` has landed the
   * status did change, and a throw from the recount would tell the caller it
   * had not.
   */
  async updateImageStatus(id: string, status: QueueStatus, error?: string, landed?: number): Promise<boolean> {
    if (!this.db) {
      console.warn('[OfflineQueue] Status write dropped: the database is closed', id, status);
      return false;
    }

    const image = await this.db.get('pending-images', id);
    if (!image) {
      console.warn('[OfflineQueue] Status write dropped: no record found for', id, status);
      return false;
    }

    image.status = status;
    if (error !== undefined) {
      image.lastError = error || 'Unknown error';
      image.retryCount += 1;
    }
    if (landed !== undefined && landed > (image.landed ?? 0)) image.landed = landed;
    await this.db.put('pending-images', image);
    await this.updatePendingCount().catch(recountError => {
      console.error('[OfflineQueue] Failed to recount pending items:', recountError);
    });
    return true;
  }

  /**
   * Remove a processed image from queue.
   */
  async removeImage(id: string): Promise<void> {
    if (!this.db) return;
    await this.db.delete('pending-images', id);
    await this.updatePendingCount();
  }

  /**
   * Sync all pending items when online, whether Auto-sync is on or off.
   *
   * `sent` counts the entries marked `processing` and handed to the reader,
   * none of which has been read yet; `failed` counts those found already out
   * of tries. The hand-over is the last thing the method does, after its last
   * queue write and with no `await` between it and the return, so a caller's
   * sentence about the sync is up before any receipt can answer and replace
   * it. An entry marked before the sync broke off is handed over too, since
   * nothing else would read it before the next launch.
   *
   * `partly` is how many of the `failed` entries hold a `landed` count above
   * zero, so have rows in the ledger; it is left out when there are none.
   *
   * `brokeOff` is true when a queue read or write threw and ended the sync
   * before every entry was gone through; the counts hold what it had done by
   * then. The call never rejects, so this is the only way a caller learns of it.
   *
   * `clientGone` is true when the page's Firestore client has shut down: no
   * row can be written until a reload, so no further entry is marked, and
   * `sent` is 0. An entry marked before the shutdown is handed over all the
   * same, since the processor gives it back unread with no try spent.
   */
  async syncQueue(): Promise<QueueSyncOutcome> {
    if (this.syncInProgress || !this.pwaService.isOnline() || !this.currentUserId()) {
      return { sent: 0, failed: 0, brokeOff: false };
    }
    if (this.client.gone()) return { sent: 0, failed: 0, brokeOff: false, clientGone: true };

    this.syncInProgress = true;
    this._isSyncing.set(true);
    this._syncProgress.set(0);

    await this.logSync('sync_started');

    const handOver: string[] = [];
    let failed = 0;
    let partly = 0;
    let brokeOff = false;

    try {
      const pendingImages = await this.getPendingImages();
      const total = pendingImages.length;

      if (total === 0) {
        this._lastSyncTime.set(Date.now());
        await this.logSync('sync_completed', undefined, 'No pending items');
        return { sent: 0, failed: 0, brokeOff: false };
      }

      let processed = 0;

      for (const image of pendingImages) {
        if (this.client.gone()) break;
        if (image.retryCount >= MAX_RETRY_COUNT) {
          await this.updateImageStatus(image.id, 'failed', 'Max retries exceeded');
          failed++;
          if ((image.landed ?? 0) > 0) partly++;
          await this.logSync('item_failed', image.id, 'Max retries exceeded');
        } else {
          await this.updateImageStatus(image.id, 'processing');
          handOver.push(image.id);
          await this.logSync('item_processed', image.id, 'Image dispatched for processing');
        }

        processed++;
        this._syncProgress.set(Math.round((processed / total) * 100));
      }

      if (!this.client.gone()) this._lastSyncTime.set(Date.now());
      await this.logSync('sync_completed', undefined, `Sent: ${handOver.length}, Failed: ${failed}`);
    } catch (error) {
      brokeOff = true;
      console.error('[OfflineQueue] Sync failed:', error);
      await this.logSync('sync_failed', undefined, 
        error instanceof Error ? error.message : 'Unknown error');
    } finally {
      this.syncInProgress = false;
      this._isSyncing.set(false);
      this._syncProgress.set(0);
      await this.updatePendingCount().catch(error => {
        console.error('[OfflineQueue] Failed to recount pending items:', error);
      });
    }

    for (const id of handOver) {
      window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    }
    const clientGone = this.client.gone();
    return {
      sent: clientGone ? 0 : handOver.length,
      failed,
      brokeOff,
      ...(partly > 0 ? { partly } : {}),
      ...(clientGone ? { clientGone } : {}),
    };
  }

  /**
   * Get queue statistics.
   */
  async getStats(): Promise<QueueStats> {
    if (!this.db) {
      return {
        pendingImages: 0,
        failedItems: 0,
        lastSyncTime: null,
      };
    }

    const images = this.ownedBy(await this.db.getAll('pending-images'));

    return {
      pendingImages: images.filter(i => i.status === 'pending').length,
      failedItems: images.filter(i => i.status === 'failed').length,
      lastSyncTime: this._lastSyncTime(),
    };
  }

  /**
   * Clear all completed items.
   */
  async clearCompleted(): Promise<void> {
    if (!this.db) return;

    const images = this.ownedBy(await this.db.getAll('pending-images'));

    for (const img of images) {
      if (img.status === 'completed') {
        await this.db.delete('pending-images', img.id);
      }
    }

    await this.updatePendingCount();
  }

  /**
   * Clear all failed items.
   */
  async clearFailed(): Promise<void> {
    if (!this.db) return;

    const images = this.ownedBy(await this.db.getAll('pending-images'));

    for (const img of images) {
      if (img.status === 'failed') {
        await this.db.delete('pending-images', img.id);
      }
    }

    await this.updatePendingCount();
  }

  /**
   * Clear entire queue (use with caution).
   *
   * A queue closed for a newer version throws instead of returning: account
   * deletion records this step from its resolution alone, and the settings
   * page announces the queue emptied, while the images are still on the
   * device. Before the first open there is nothing to clear and nothing to
   * report, so that case still returns.
   */
  async clearAll(): Promise<void> {
    if (!this.db) {
      if (this._closedForUpgrade()) throw new Error(QUEUE_CLOSED_FOR_UPGRADE);
      return;
    }

    for (const img of this.ownedBy(await this.db.getAll('pending-images'))) {
      await this.db.delete('pending-images', img.id);
    }
    for (const entry of this.ownedBy(await this.db.getAll('sync-log'))) {
      await this.db.delete('sync-log', entry.id);
    }

    await this.updatePendingCount();
  }

  /**
   * Get sync log entries.
   */
  async getSyncLog(limit = 50): Promise<SyncLogEntry[]> {
    if (!this.db) return [];

    const all = this.ownedBy(await this.db.getAllFromIndex('sync-log', 'by-timestamp'));
    return all.slice(-limit).reverse();
  }

  /**
   * Clear sync log entries at least `olderThanDays` old. The comparison is
   * inclusive: an entry stamped in the same millisecond as the cutoff counts
   * as old, so clearOldLogs(0) reliably empties the log even when the write
   * and the cutoff land on the same clock tick.
   */
  async clearOldLogs(olderThanDays = 7): Promise<void> {
    if (!this.db) return;

    const cutoff = Date.now() - (olderThanDays * 24 * 60 * 60 * 1000);
    const all = await this.db.getAll('sync-log');

    for (const entry of all) {
      if (entry.timestamp <= cutoff) {
        await this.db.delete('sync-log', entry.id);
      }
    }
  }

  /**
   * Recounts the signed-in account's entries by status, all three counts off
   * one read, so no entry is counted twice or missed between two of them.
   */
  private async updatePendingCount(): Promise<void> {
    const images = this.db ? this.ownedBy(await this.db.getAll('pending-images')) : [];
    const counted = (status: QueueStatus) => images.filter(i => i.status === status).length;

    this._waitingCount.set(counted('pending'));
    this._readingCount.set(counted('processing'));
    this._failedCount.set(counted('failed'));
  }

  /**
   * Log sync activity. A write that fails drops the entry: the log is a
   * record of the work, and must neither hold a sync's busy flags up nor
   * reject a sync the reconnect handler calls bare.
   */
  private async logSync(
    action: SyncLogEntry['action'],
    itemId?: string,
    details?: string
  ): Promise<void> {
    const userId = this.currentUserId();
    if (!this.db || !userId) return;

    const entry: SyncLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      userId,
      timestamp: Date.now(),
      action,
      itemId,
      details,
    };

    try {
      await this.db.put('sync-log', entry);
    } catch (error) {
      console.error('[OfflineQueue] Failed to write the sync log:', error);
    }
  }

  /**
   * Estimate storage usage.
   */
  async getStorageUsage(): Promise<{ used: number; quota: number }> {
    if ('storage' in navigator && 'estimate' in navigator.storage) {
      const estimate = await navigator.storage.estimate();
      return {
        used: estimate.usage || 0,
        quota: estimate.quota || 0,
      };
    }
    return { used: 0, quota: 0 };
  }
}
