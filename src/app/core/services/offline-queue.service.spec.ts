import { TestBed } from '@angular/core/testing';
import { WritableSignal, computed, signal } from '@angular/core';
import { openDB } from 'idb';
import {
  DB_NAME,
  MAX_RETRY_COUNT,
  OfflineQueueService,
  QUEUE_CLOSED_FOR_UPGRADE,
  QUEUE_NOT_SIGNED_IN,
  queuedImageFile,
  queueRowTxId,
} from './offline-queue.service';
import { PwaService } from './pwa.service';
import { AuthService } from './auth.service';
import { AIStrategyService } from './ai-strategy.service';
import { ClientGoneService } from './client-gone.service';
import { QueueSyncNoticeService } from './queue-sync-notice.service';

async function waitFor(pred: () => boolean, timeout = 3000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeout) throw new Error('timed out waiting for condition');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function imageFile(name = 'r.jpg'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' });
}

/** Every account this suite signs in as; all of them get cleared between tests. */
const TEST_ACCOUNTS = ['user-a', 'user-b'] as const;

describe('OfflineQueueService', () => {
  let service: OfflineQueueService;
  let pwa: jasmine.SpyObj<PwaService>;
  let userId: WritableSignal<string | null>;
  /** The Auto-sync switch, as the strategy service's preferences carry it. */
  let autoSync: WritableSignal<boolean>;
  let strategy: Pick<AIStrategyService, 'preferences'>;
  /** Stands in for the notices a sync raises; the queue's cases read what it was handed. */
  let syncNotice: jasmine.SpyObj<QueueSyncNoticeService>;
  /**
   * Armed before the service is injected: anything the constructor or the
   * database's open logged would land before `isReady()` answers, so a spy
   * attached after the inject would miss it.
   */
  let consoleLogSpy: jasmine.Spy;

  beforeEach(async () => {
    pwa = jasmine.createSpyObj('PwaService', ['isOnline']);
    pwa.isOnline.and.returnValue(true);

    userId = signal<string | null>('user-a');
    autoSync = signal(true);
    strategy = { preferences: computed(() => ({ autoSync: autoSync() })) };
    syncNotice = jasmine.createSpyObj<QueueSyncNoticeService>('QueueSyncNoticeService', ['afterReconnect', 'afterSyncNow']);

    TestBed.configureTestingModule({
      providers: [
        OfflineQueueService,
        { provide: PwaService, useValue: pwa },
        { provide: AuthService, useValue: { userId } },
        { provide: AIStrategyService, useValue: strategy },
        { provide: QueueSyncNoticeService, useValue: syncNotice },
      ],
    });
    consoleLogSpy = spyOn(console, 'log');
    service = TestBed.inject(OfflineQueueService);
    await waitFor(() => service.isReady());

    for (const uid of TEST_ACCOUNTS) {
      userId.set(uid);
      await service.clearAll();
    }
    userId.set(TEST_ACCOUNTS[0]);
  });

  afterEach(() => {
    service.ngOnDestroy();
  });

  /** Close this connection and open a fresh service over the same database. */
  async function relaunch(): Promise<OfflineQueueService> {
    service.ngOnDestroy();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        OfflineQueueService,
        { provide: PwaService, useValue: pwa },
        { provide: AuthService, useValue: { userId } },
        { provide: AIStrategyService, useValue: strategy },
        { provide: QueueSyncNoticeService, useValue: syncNotice },
      ],
    });
    const reopened = TestBed.inject(OfflineQueueService);
    await waitFor(() => reopened.isReady());
    return reopened;
  }

  it('initializes the database', () => {
    expect(service.isReady()).toBeTrue();
    expect(service.pendingCount()).toBe(0);
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  describe('queueing', () => {
    it('queues an image and tracks it as pending', async () => {
      const id = await service.queueImage(imageFile());
      expect(id).toMatch(/^img_/);
      expect(service.pendingCount()).toBe(1);
      expect(service.hasPendingItems()).toBeTrue();
      const pending = await service.getPendingImages();
      expect(pending.length).toBe(1);
    });

    it('queues without registering anything with the service worker', async () => {
      await expectAsync(service.queueImage(imageFile())).toBeResolved();
      expect(service.pendingCount()).toBe(1);
    });

    it('draws a random row seed for each image it queues', async () => {
      const first = await service.queueImage(imageFile('a.jpg'));
      const second = await service.queueImage(imageFile('b.jpg'));
      const seeds = [
        (await service.peekQueuedImage(first))?.rowSeed,
        (await service.peekQueuedImage(second))?.rowSeed,
      ];

      expect(first).toMatch(/^img_/);
      for (const seed of seeds) {
        expect(seed).toMatch(/^[0-9a-f]{32}$/);
      }
      expect(seeds[0]).not.toBe(seeds[1]);
    });

    it('queues multiple images', async () => {
      const ids = await service.queueImages([imageFile('a.jpg'), imageFile('b.jpg')]);
      expect(ids.length).toBe(2);
      expect(service.pendingCount()).toBe(2);
    });

    it('throws when queueing without an initialized database', async () => {
      (service as unknown as { db: null }).db = null;
      await expectAsync(service.queueImage(imageFile())).toBeRejectedWithError('Database not initialized');
    });
  });

  describe('retrieval and conversion', () => {
    it('reads a queued image back as a File', async () => {
      const id = await service.queueImage(imageFile('receipt.jpg'));
      const queued = await service.peekQueuedImage(id);
      expect(queued?.fileName).toBe('receipt.jpg');

      const file = queuedImageFile(queued!);
      expect(file.name).toBe('receipt.jpg');
      expect(file.type).toBe('image/jpeg');
      expect(file.size).toBe(3);
      expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([1, 2, 3]);
    });

    it('returns undefined for a missing image', async () => {
      expect(await service.peekQueuedImage('nope')).toBeUndefined();
    });
  });

  describe('status updates', () => {
    it('updates image status and increments retry count on error', async () => {
      const id = await service.queueImage(imageFile());
      expect(await service.updateImageStatus(id, 'failed', 'boom')).toBeTrue();
      const img = await service.peekQueuedImage(id);
      expect(img?.status).toBe('failed');
      expect(img?.retryCount).toBe(1);
      expect(img?.lastError).toBe('boom');
    });

    it('charges a try for a failure whose reason is empty, and stores a named one', async () => {
      const id = await service.queueImage(imageFile());

      await service.updateImageStatus(id, 'failed', '');

      const [stored] = await service.getPendingImages();
      expect(stored.retryCount).toBe(1);
      expect(stored.lastError).toBe('Unknown error');
    });

    it('charges no try for a status written with no reason at all', async () => {
      const id = await service.queueImage(imageFile());

      await service.updateImageStatus(id, 'processing');
      await service.updateImageStatus(id, 'pending');

      const [stored] = await service.getPendingImages();
      expect(stored.retryCount).toBe(0);
      expect(stored.lastError).toBeUndefined();
    });

    it('keeps the count of landed rows it is handed with a mark, and never lets a later mark lower it', async () => {
      const id = await service.queueImage(imageFile());
      expect((await service.peekQueuedImage(id))?.landed).toBeUndefined();

      await service.updateImageStatus(id, 'failed', 'boom', 2);
      expect((await service.peekQueuedImage(id))?.landed).toBe(2);

      await service.updateImageStatus(id, 'failed', 'boom');
      await service.updateImageStatus(id, 'pending', undefined, 1);
      const stored = await service.peekQueuedImage(id);
      expect(stored?.landed).toBe(2);
      expect(stored?.retryCount).toBe(2);
    });

    it('answers true for a mark that landed when the recount after it throws, and logs the recount', async () => {
      const id = await service.queueImage(imageFile());
      const logged = spyOn(console, 'error');
      const counter = service as unknown as { updatePendingCount(): Promise<void> };
      spyOn(counter, 'updatePendingCount').and.rejectWith(new Error('refused'));

      await expectAsync(service.updateImageStatus(id, 'failed', 'boom')).toBeResolvedTo(true);

      expect((await service.peekQueuedImage(id))?.status).toBe('failed');
      expect(logged).toHaveBeenCalledOnceWith('[OfflineQueue] Failed to recount pending items:', jasmine.any(Error));
    });

    it('reports a status update for a record that is gone', async () => {
      const consoleWarnSpy = spyOn(console, 'warn');
      expect(await service.updateImageStatus('missing', 'completed')).toBeFalse();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        jasmine.stringContaining('[OfflineQueue]'), 'missing', 'completed',
      );
    });
  });

  describe('removal and clearing', () => {
    it('removes an image', async () => {
      const imgId = await service.queueImage(imageFile());
      await service.removeImage(imgId);
      expect(service.pendingCount()).toBe(0);
    });

    it('clears completed, failed and all items', async () => {
      const a = await service.queueImage(imageFile('a.jpg'));
      const b = await service.queueImage(imageFile('b.jpg'));
      await service.updateImageStatus(a, 'completed');
      await service.updateImageStatus(b, 'failed', 'e');
      await service.clearCompleted();
      expect((await service.getStats()).failedItems).toBe(1);
      await service.clearFailed();
      expect((await service.getStats()).failedItems).toBe(0);
      await service.queueImage(imageFile('c.jpg'));
      await service.clearAll();
      expect(service.pendingCount()).toBe(0);
      expect(consoleLogSpy).not.toHaveBeenCalledWith(jasmine.stringContaining('[OfflineQueue] Cleared all items'));
    });

    it('narrates nothing while queueing, syncing and clearing', async () => {
      await service.syncQueue();
      const id = await service.queueImage(imageFile('narration.jpg'));
      await service.updateImageStatus(id, 'completed');
      await service.clearCompleted();
      await service.clearFailed();

      expect(consoleLogSpy).not.toHaveBeenCalled();
    });
  });

  describe('syncQueue', () => {
    it('does nothing while offline', async () => {
      pwa.isOnline.and.returnValue(false);
      const result = await service.syncQueue();
      expect(result).toEqual({ sent: 0, failed: 0, brokeOff: false });
    });

    it('reports completion with no pending items', async () => {
      const result = await service.syncQueue();
      expect(result).toEqual({ sent: 0, failed: 0, brokeOff: false });
      expect(service.lastSyncTime()).not.toBeNull();
    });

    it('dispatches a processing event for each pending image', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('b.jpg'));
      const imageEvents: Event[] = [];
      const imageListener = (e: Event) => imageEvents.push(e);
      window.addEventListener('process-queued-image', imageListener);

      const result = await service.syncQueue();

      window.removeEventListener('process-queued-image', imageListener);
      expect(result.sent).toBe(2);
      expect(imageEvents.length).toBe(2);
      expect(service.isSyncing()).toBeFalse();
    });

    it('drains when the connection comes back', async () => {
      const id = await service.queueImage(imageFile());
      const drained: string[] = [];
      const listener = (e: Event) => drained.push((e as CustomEvent<{ id: string }>).detail.id);
      window.addEventListener('process-queued-image', listener);
      try {
        window.dispatchEvent(new Event('online'));
        await waitFor(() => drained.includes(id));
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(drained.filter((queued) => queued === id)).toEqual([id]);
    });

    describe('and the Auto-sync switch', () => {
      /** The ids handed out for processing while `act` runs. */
      async function drainedWhile(act: () => Promise<unknown> | void): Promise<string[]> {
        const drained: string[] = [];
        const listener = (e: Event) => drained.push((e as CustomEvent<{ id: string }>).detail.id);
        window.addEventListener('process-queued-image', listener);
        try {
          await act();
        } finally {
          window.removeEventListener('process-queued-image', listener);
        }
        return drained;
      }

      /** The connection coming back, and the drain it started, if any, run to its end. */
      async function reconnect(): Promise<void> {
        window.dispatchEvent(new Event('online'));
        await waitFor(() => !service.isSyncing());
      }

      it('drains nothing when the connection comes back while Auto-sync is off, and the receipts stay pending', async () => {
        await service.queueImage(imageFile('a.jpg'));
        await service.queueImage(imageFile('b.jpg'));
        autoSync.set(false);

        expect(await drainedWhile(reconnect)).toEqual([]);

        const waiting = await service.getPendingImages();
        expect(waiting.map(image => image.status)).toEqual(['pending', 'pending']);
        expect(service.pendingCount()).toBe(2);
      });

      it('reads the switch as the connection comes back, not as the queue is made', async () => {
        const id = await service.queueImage(imageFile());

        autoSync.set(false);
        expect(await drainedWhile(reconnect)).withContext('switched off since').toEqual([]);

        autoSync.set(true);
        expect(await drainedWhile(reconnect)).withContext('switched on again').toEqual([id]);
      });

      it('drains when it is asked to by hand while Auto-sync is off', async () => {
        const id = await service.queueImage(imageFile());
        autoSync.set(false);

        expect(await drainedWhile(() => service.syncQueue())).toEqual([id]);
      });
    });

    it('drains nothing on a sync-offline-queue window event', () => {
      const syncQueue = spyOn(service, 'syncQueue').and.callThrough();

      window.dispatchEvent(new CustomEvent('sync-offline-queue'));

      expect(syncQueue).not.toHaveBeenCalled();
    });

    it('fails images that exceeded the retry limit', async () => {
      const id = await service.queueImage(imageFile());
      for (let i = 0; i < 3; i++) await service.updateImageStatus(id, 'failed', 'e');
      const result = await service.syncQueue();
      expect(result.failed).toBeGreaterThanOrEqual(1);
    });

    it('answers sent for each receipt handed over and failed for each already out of tries', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('b.jpg'));
      const spent = await service.queueImage(imageFile('c.jpg'));
      for (let i = 0; i < 3; i++) await service.updateImageStatus(spent, 'failed', 'e');

      expect(await service.syncQueue()).toEqual({ sent: 2, failed: 1, brokeOff: false });
    });

    it('answers partly for each receipt out of tries that has rows in the ledger, and leaves it out with none', async () => {
      const bare = await service.queueImage(imageFile('a.jpg'));
      const half = await service.queueImage(imageFile('b.jpg'));
      for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(bare, 'failed', 'e');
      for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(half, 'failed', 'e', 2);

      const outcome = await service.syncQueue();

      expect(outcome).toEqual({ sent: 0, failed: 2, brokeOff: false, partly: 1 });
      await service.removeImage(half);
      expect('partly' in await service.syncQueue()).toBeFalse();
    });

    it('hands receipts over only after its last queue write, so no receipt answers before the sync does', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('b.jpg'));
      const order: string[] = [];
      const put = IDBObjectStore.prototype.put;
      spyOn(IDBObjectStore.prototype, 'put').and.callFake(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        order.push('write');
        return put.call(this, value, key);
      });
      const listener = () => order.push('hand-over');
      window.addEventListener('process-queued-image', listener);
      try {
        await service.syncQueue();
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(order.filter(step => step === 'write').length).toBeGreaterThan(0);
      expect(order.slice(-2)).toEqual(['hand-over', 'hand-over']);
      expect(order.slice(0, -2)).not.toContain('hand-over');
    });

    it('answers before a read of the queue begun at the hand-over can, so nothing that reads the queue stands between the hand-over and the return', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('b.jpg'));
      const order: string[] = [];
      const listener = (e: Event) => {
        order.push('hand-over');
        void service.peekQueuedImage((e as CustomEvent<{ id: string }>).detail.id).then(() => order.push('read'));
      };
      window.addEventListener('process-queued-image', listener);
      try {
        await service.syncQueue();
        order.push('answered');
        await waitFor(() => order.filter(step => step === 'read').length === 2);
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(order).toEqual(['hand-over', 'hand-over', 'answered', 'read', 'read']);
    });

    describe('on a reconnect', () => {
      async function reconnect(): Promise<void> {
        window.dispatchEvent(new Event('online'));
        await waitFor(() => service.isSyncing());
        await waitFor(() => !service.isSyncing());
        await new Promise((r) => setTimeout(r, 25));
      }

      it('hands what the sync answered to the reconnect notice, with the queue\'s count of tries', async () => {
        await service.queueImage(imageFile('a.jpg'));
        const spent = await service.queueImage(imageFile('b.jpg'));
        for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(spent, 'failed', 'e');

        await reconnect();

        expect(syncNotice.afterReconnect.calls.allArgs()).toEqual([
          [{ sent: 1, failed: 1, brokeOff: false }, MAX_RETRY_COUNT],
        ]);
        expect(syncNotice.afterSyncNow).not.toHaveBeenCalled();
      });

      it('hands on a sync that broke off', async () => {
        await service.queueImage(imageFile());
        spyOn(console, 'error');
        spyOn(service, 'getPendingImages').and.rejectWith(new Error('IDB down'));

        await reconnect();

        expect(syncNotice.afterReconnect.calls.allArgs()).toEqual([
          [{ sent: 0, failed: 0, brokeOff: true }, MAX_RETRY_COUNT],
        ]);
      });

      it('raises the notice before a read of the queue begun at the hand-over can answer', async () => {
        const spent = await service.queueImage(imageFile('a.jpg'));
        for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(spent, 'failed', 'e');
        await service.queueImage(imageFile('b.jpg'));
        const order: string[] = [];
        syncNotice.afterReconnect.and.callFake(() => { order.push('notice'); });
        const listener = (e: Event) => {
          order.push('hand-over');
          void service.peekQueuedImage((e as CustomEvent<{ id: string }>).detail.id).then(() => order.push('read'));
        };
        window.addEventListener('process-queued-image', listener);
        try {
          window.dispatchEvent(new Event('online'));
          await waitFor(() => order.includes('read'));
        } finally {
          window.removeEventListener('process-queued-image', listener);
        }

        expect(order).toEqual(['hand-over', 'notice', 'read']);
      });

      it('says nothing when the account changed while the sync ran: the counts were another account\'s', async () => {
        const spent = await service.queueImage(imageFile());
        for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(spent, 'failed', 'e');
        const read = service.getPendingImages.bind(service);
        spyOn(service, 'getPendingImages').and.callFake(async () => {
          const images = await read();
          userId.set('user-b');
          return images;
        });

        await reconnect();

        expect(syncNotice.afterReconnect).not.toHaveBeenCalled();
      });

      it('raises nothing itself for a sync asked for by hand, which its caller reports', async () => {
        const spent = await service.queueImage(imageFile());
        for (let i = 0; i < MAX_RETRY_COUNT; i++) await service.updateImageStatus(spent, 'failed', 'e');

        expect(await service.syncQueue()).toEqual({ sent: 0, failed: 1, brokeOff: false });
        await new Promise((r) => setTimeout(r, 25));

        expect(syncNotice.afterReconnect).not.toHaveBeenCalled();
        expect(syncNotice.afterSyncNow).not.toHaveBeenCalled();
      });
    });

    it('still hands over the receipts it had marked when a later one cannot be written', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('b.jpg'));
      spyOn(console, 'error');
      const update = service.updateImageStatus.bind(service);
      const marked: string[] = [];
      spyOn(service, 'updateImageStatus').and.callFake((id, status, error) => {
        if (marked.length > 0) return Promise.reject(new Error('refused'));
        marked.push(id);
        return update(id, status, error);
      });
      const handed: string[] = [];
      const listener = (e: Event) => handed.push((e as CustomEvent<{ id: string }>).detail.id);
      window.addEventListener('process-queued-image', listener);
      try {
        expect(await service.syncQueue()).toEqual({ sent: 1, failed: 0, brokeOff: true });
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(handed).toEqual(marked);
    });

    it('still hands over when the closing recount is refused, so no receipt is left marked and unread', async () => {
      const id = await service.queueImage(imageFile());
      spyOn(console, 'error');
      const counter = service as unknown as { updatePendingCount(): Promise<void> };
      const recount = counter.updatePendingCount.bind(service);
      let recounts = 0;
      spyOn(counter, 'updatePendingCount').and.callFake(() =>
        ++recounts === 1 ? recount() : Promise.reject(new Error('refused')));
      const handed: string[] = [];
      const listener = (e: Event) => handed.push((e as CustomEvent<{ id: string }>).detail.id);
      window.addEventListener('process-queued-image', listener);
      try {
        expect(await service.syncQueue()).toEqual({ sent: 1, failed: 0, brokeOff: false });
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(handed).toEqual([id]);
    });

    it('answers that it broke off, with nothing sent, when the queue cannot be read, and never rejects', async () => {
      await service.queueImage(imageFile());
      spyOn(console, 'error');
      spyOn(service, 'getPendingImages').and.rejectWith(new Error('refused'));

      await expectAsync(service.syncQueue()).toBeResolvedTo({ sent: 0, failed: 0, brokeOff: true });
      expect(service.isSyncing()).toBeFalse();
    });

    it('answers that it broke off and hands over what it had marked, counted beside the ones out of tries', async () => {
      const spent = await service.queueImage(imageFile('a.jpg'));
      for (let i = 0; i < 3; i++) await service.updateImageStatus(spent, 'failed', 'e');
      await new Promise((resolve) => setTimeout(resolve, 5));
      const marked = await service.queueImage(imageFile('b.jpg'));
      await new Promise((resolve) => setTimeout(resolve, 5));
      await service.queueImage(imageFile('c.jpg'));
      spyOn(console, 'error');
      const update = service.updateImageStatus.bind(service);
      let writes = 0;
      spyOn(service, 'updateImageStatus').and.callFake((id, status, error) =>
        ++writes > 2 ? Promise.reject(new Error('refused')) : update(id, status, error));
      const handed: string[] = [];
      const listener = (e: Event) => handed.push((e as CustomEvent<{ id: string }>).detail.id);
      window.addEventListener('process-queued-image', listener);
      try {
        await expectAsync(service.syncQueue()).toBeResolvedTo({ sent: 1, failed: 1, brokeOff: true });
      } finally {
        window.removeEventListener('process-queued-image', listener);
      }

      expect(handed).toEqual([marked]);
    });

    describe('on a page whose Firestore client has shut down', () => {
      it('marks and hands over nothing, spends no try, and says so to its caller', async () => {
        const id = await service.queueImage(imageFile());
        TestBed.inject(ClientGoneService).mark();
        const update = spyOn(service, 'updateImageStatus').and.callThrough();
        const dispatch = spyOn(window, 'dispatchEvent').and.callThrough();

        expect(await service.syncQueue()).toEqual({ sent: 0, failed: 0, brokeOff: false, clientGone: true });

        expect(update).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
        const entry = await service.peekQueuedImage(id);
        expect(entry?.status).toBe('pending');
        expect(entry?.retryCount).toBe(0);
      });

      it('says so with nothing queued, and records no sync', async () => {
        const synced = service.lastSyncTime();
        TestBed.inject(ClientGoneService).mark();

        expect(await service.syncQueue()).toEqual({ sent: 0, failed: 0, brokeOff: false, clientGone: true });

        expect(service.lastSyncTime()).withContext('the last sync time').toBe(synced);
      });

      it('marks no further receipt when the client goes partway, hands over the one it had marked so it is given back, and counts none as sent', async () => {
        const marked = await service.queueImage(imageFile('a.jpg'));
        await new Promise((resolve) => setTimeout(resolve, 5));
        const left = await service.queueImage(imageFile('b.jpg'));
        const update = service.updateImageStatus.bind(service);
        spyOn(service, 'updateImageStatus').and.callFake(async (id, status, error) => {
          const recorded = await update(id, status, error);
          TestBed.inject(ClientGoneService).mark();
          return recorded;
        });
        const synced = service.lastSyncTime();
        const handed: string[] = [];
        const listener = (e: Event) => handed.push((e as CustomEvent<{ id: string }>).detail.id);
        window.addEventListener('process-queued-image', listener);
        try {
          expect(await service.syncQueue()).toEqual({ sent: 0, failed: 0, brokeOff: false, clientGone: true });
        } finally {
          window.removeEventListener('process-queued-image', listener);
        }

        expect(service.lastSyncTime()).withContext('the last sync time').toBe(synced);
        expect(handed).toEqual([marked]);
        expect((await service.peekQueuedImage(left))?.status).toBe('pending');
      });
    });

    it('does not say a sync that ran clean broke off', async () => {
      await service.queueImage(imageFile());

      expect(await service.syncQueue()).toEqual({ sent: 1, failed: 0, brokeOff: false });
    });

    it('answers its counts, lowers its busy flags and lets the next sync run when the log write is refused', async () => {
      await service.queueImage(imageFile('a.jpg'));
      const put = IDBObjectStore.prototype.put;
      spyOn(IDBObjectStore.prototype, 'put').and.callFake(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        if (this.name === 'sync-log') throw new DOMException('refused', 'QuotaExceededError');
        return put.call(this, value, key);
      });
      const consoleErrorSpy = spyOn(console, 'error');

      await expectAsync(service.syncQueue()).toBeResolvedTo({ sent: 1, failed: 0, brokeOff: false });
      expect(service.isSyncing()).toBeFalse();
      expect(service.syncProgress()).toBe(0);

      await service.queueImage(imageFile('b.jpg'));
      await expectAsync(service.syncQueue()).toBeResolvedTo({ sent: 1, failed: 0, brokeOff: false });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[OfflineQueue] Failed to write the sync log:', jasmine.anything(),
      );
    });
  });

  describe('stats and logs', () => {
    it('reports queue statistics', async () => {
      await service.queueImage(imageFile());
      const stats = await service.getStats();
      expect(stats.pendingImages).toBe(1);
      expect(stats.failedItems).toBe(0);
    });

    it('records and trims the sync log', async () => {
      await service.queueImage(imageFile());
      const log = await service.getSyncLog();
      expect(log.length).toBeGreaterThan(0);
      await service.clearOldLogs(0);
      expect((await service.getSyncLog()).length).toBe(0);
    });

    it('trims entries logged in the same millisecond as the cutoff', async () => {
      spyOn(Date, 'now').and.returnValue(1_800_000_000_000);
      await service.queueImage(imageFile());
      await service.clearOldLogs(0);
      expect((await service.getSyncLog()).length).toBe(0);
    });

    it('reports storage usage', async () => {
      const usage = await service.getStorageUsage();
      expect(usage.used).toBeGreaterThanOrEqual(0);
      expect(usage.quota).toBeGreaterThanOrEqual(0);
    });
  });

  describe('without a database', () => {
    let consoleWarnSpy: jasmine.Spy;

    beforeEach(() => {
      (service as unknown as { db: null }).db = null;
      consoleWarnSpy = spyOn(console, 'warn');
    });

    it('degrades gracefully on reads and clears', async () => {
      expect(await service.getPendingImages()).toEqual([]);
      expect(await service.peekQueuedImage('x')).toBeUndefined();
      expect(await service.getSyncLog()).toEqual([]);
      await service.removeImage('x');
      await service.clearCompleted();
      await service.clearFailed();
      await service.clearAll();
      await service.clearOldLogs();
      await service.updateImageStatus('x', 'failed');
      const stats = await service.getStats();
      expect(stats.pendingImages).toBe(0);
      expect(service.pendingCount()).toBe(0);
      expect(consoleLogSpy).not.toHaveBeenCalledWith(jasmine.stringContaining('[OfflineQueue] Cleared all items'));
    });

    it('reports a dropped status update and warns with the id', async () => {
      expect(await service.updateImageStatus('x', 'failed')).toBeFalse();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        jasmine.stringContaining('[OfflineQueue]'), 'x', 'failed',
      );
    });
  });

  describe('closing for a newer version', () => {
    beforeEach(() => {
      spyOn(console, 'warn');
    });

    it('marks itself closed and drops the open handle', () => {
      expect((service as unknown as { db: unknown }).db).not.toBeNull();
      (service as unknown as { closeForUpgrade(): void }).closeForUpgrade();
      expect(service.closedForUpgrade()).toBeTrue();
      expect(service.isReady()).toBeFalse();
      expect((service as unknown as { db: unknown }).db).toBeNull();
    });

    it('refuses to clear rather than calling a queue it never touched empty', async () => {
      await service.queueImage(imageFile());
      (service as unknown as { closeForUpgrade(): void }).closeForUpgrade();

      await expectAsync(service.clearAll()).toBeRejectedWithError(QUEUE_CLOSED_FOR_UPGRADE);
    });
  });

  describe('account isolation', () => {
    it('hides one account\'s queued images from another', async () => {
      await service.queueImage(imageFile());
      expect((await service.getPendingImages()).length).toBe(1);

      userId.set('user-b');

      expect(await service.getPendingImages()).toEqual([]);
      expect((await service.getStats()).pendingImages).toBe(0);
    });

    it('gives them back when the owning account returns', async () => {
      const id = await service.queueImage(imageFile());

      userId.set('user-b');
      expect(await service.getPendingImages()).toEqual([]);

      userId.set('user-a');
      const pending = await service.getPendingImages();
      expect(pending.map(i => i.id)).toEqual([id]);
    });

    it('peek is owner-blind; the processor checks the owner', async () => {
      const id = await service.queueImage(imageFile());

      userId.set('user-b');

      expect((await service.peekQueuedImage(id))?.userId).toBe('user-a');
    });

    it('refuses to queue while signed out rather than writing an ownerless row', async () => {
      userId.set(null);

      await expectAsync(service.queueImage(imageFile()))
        .toBeRejectedWithError(QUEUE_NOT_SIGNED_IN);
    });

    it('does not sync or dispatch while signed out', async () => {
      await service.queueImage(imageFile());
      const dispatched = spyOn(window, 'dispatchEvent').and.callThrough();

      userId.set(null);
      const result = await service.syncQueue();

      expect(result).toEqual({ sent: 0, failed: 0, brokeOff: false });
      expect(dispatched).not.toHaveBeenCalled();
    });

    it('dispatches only the signed-in account\'s items', async () => {
      await service.queueImage(imageFile('a.jpg'));
      userId.set('user-b');
      await service.queueImage(imageFile('b.jpg'));

      const events: string[] = [];
      spyOn(window, 'dispatchEvent').and.callFake((event: Event) => {
        const detail = (event as CustomEvent<{ id: string }>).detail;
        if (event.type === 'process-queued-image') events.push(detail.id);
        return true;
      });

      await service.syncQueue();

      const bPending = await service.getPendingImages();
      expect(events.length).toBe(1);
      expect(bPending.length).toBe(0);
      expect(events[0]).toMatch(/^img_/);
    });

    it('clears only the signed-in account\'s queue', async () => {
      await service.queueImage(imageFile('a.jpg'));
      userId.set('user-b');
      await service.queueImage(imageFile('b.jpg'));

      await service.clearAll();
      expect(await service.getPendingImages()).toEqual([]);
      expect(consoleLogSpy).not.toHaveBeenCalledWith(jasmine.stringContaining('[OfflineQueue] Cleared all items'));

      userId.set('user-a');
      expect((await service.getPendingImages()).length).toBe(1);
    });

    it('counts only the signed-in account\'s pending items', async () => {
      await service.queueImage(imageFile('a.jpg'));
      await service.queueImage(imageFile('a2.jpg'));
      expect(service.pendingCount()).toBe(2);

      userId.set('user-b');
      await service.queueImage(imageFile('b.jpg'));

      expect(service.pendingCount()).toBe(1);
    });
  });

  describe('reclaiming work interrupted mid-sync', () => {
    it('hides an item that is in flight, which is why losing one is silent', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      expect(await service.getPendingImages()).toEqual([]);
      expect(service.pendingCount()).toBe(0);
      expect((await service.getStats()).pendingImages).toBe(0);
      await service.clearCompleted();
      await service.clearFailed();
      expect((await service.peekQueuedImage(id))?.status).toBe('processing');
    });

    it('reclaims a stranded image on the next launch', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      service = await relaunch();

      expect((await service.getPendingImages()).map((i) => i.id)).toEqual([id]);
      expect(service.pendingCount()).toBe(1);
    });

    it('counts the reclaimed item the moment the queue reports ready', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      service = await relaunch();

      expect(service.pendingCount()).toBe(1);
    });

    it('charges the reclaim a retry, so a row that kills the tab cannot loop forever', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      service = await relaunch();

      const [reclaimed] = await service.getPendingImages();
      expect(reclaimed.retryCount).toBe(1);
    });

    it('reclaims another account\'s stranded row too, rather than wedging it', async () => {
      userId.set('user-b');
      const id = await service.queueImage(imageFile('b.jpg'));
      await service.updateImageStatus(id, 'processing');

      userId.set(null);
      service = await relaunch();

      userId.set('user-b');
      expect((await service.getPendingImages()).map((i) => i.id)).toEqual([id]);
    });
  });

  describe('the count, as the account becomes known', () => {
    /**
     * Signs in as `account`; the recount is an IndexedDB read, so it lands a few
     * tasks later. A wait that runs out is let go, so the expectation after it
     * says what the count read.
     */
    async function signIn(account: string | null, expected: number): Promise<void> {
      userId.set(account);
      TestBed.tick();
      await waitFor(() => service.pendingCount() === expected, 1000).catch(() => undefined);
      expect(service.pendingCount()).withContext(`signed in as ${account}`).toBe(expected);
    }

    it('counts a failed scan when the account signs in after the database opened', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'failed', 'AI_CLOUD_UNAVAILABLE');

      userId.set(null);
      service = await relaunch();
      expect(service.pendingCount()).toBe(0);

      await signIn('user-a', 1);
    });

    it('counts the next account\'s scans on a switch, and none once signed out', async () => {
      await service.queueImage(imageFile('a.jpg'));
      userId.set('user-b');
      await service.queueImage(imageFile('b1.jpg'));
      await service.queueImage(imageFile('b2.jpg'));
      expect(service.pendingCount()).toBe(2);

      await signIn('user-a', 1);
      await signIn('user-b', 2);
      await signIn(null, 0);
    });

    it('logs a read that rejects on an account change instead of leaving it unhandled', async () => {
      const consoleErrorSpy = spyOn(console, 'error');
      const readFailure = new Error('read failed');
      const holder = service as unknown as { db: unknown };
      const open = holder.db;
      holder.db = { getAll: () => Promise.reject(readFailure), close: () => undefined };

      userId.set('user-b');
      TestBed.tick();
      await waitFor(() => consoleErrorSpy.calls.count() > 0, 1000).catch(() => undefined);
      await new Promise(r => setTimeout(r, 50));
      holder.db = open;

      expect(consoleErrorSpy).toHaveBeenCalledOnceWith(
        '[OfflineQueue] Failed to recount pending items:',
        readFailure,
      );
    });

    it('reads 0 without an error when the account changes after the service was destroyed', async () => {
      const consoleErrorSpy = spyOn(console, 'error');
      await service.queueImage(imageFile('a.jpg'));
      expect(service.pendingCount()).toBe(1);

      service.ngOnDestroy();
      expect((service as unknown as { db: unknown }).db).toBeNull();

      userId.set('user-b');
      TestBed.tick();
      await new Promise(r => setTimeout(r, 50));

      expect(service.pendingCount()).toBe(0);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });

  describe('waiting, being read and failed, counted apart', () => {
    function counts(): { waiting: number; reading: number; failed: number; pending: number } {
      return {
        waiting: service.waitingCount(),
        reading: service.readingCount(),
        failed: service.failedCount(),
        pending: service.pendingCount(),
      };
    }

    async function signIn(account: string | null, expected: number): Promise<void> {
      userId.set(account);
      TestBed.tick();
      await waitFor(
        () => service.waitingCount() + service.readingCount() + service.failedCount() === expected, 1000,
      ).catch(() => undefined);
    }

    it('follows an entry through a queue, a hand-over, a failure and a landing', async () => {
      const first = await service.queueImage(imageFile('a.jpg'));
      const second = await service.queueImage(imageFile('b.jpg'));
      expect(counts()).toEqual({ waiting: 2, reading: 0, failed: 0, pending: 2 });

      await service.syncQueue();
      expect(counts()).toEqual({ waiting: 0, reading: 2, failed: 0, pending: 0 });

      await service.updateImageStatus(first, 'failed', 'boom');
      expect(counts()).toEqual({ waiting: 0, reading: 1, failed: 1, pending: 1 });

      await service.updateImageStatus(second, 'completed');
      await service.removeImage(second);
      expect(counts()).toEqual({ waiting: 0, reading: 0, failed: 1, pending: 1 });

      await service.queueImage(imageFile('c.jpg'));
      expect(counts()).toEqual({ waiting: 1, reading: 0, failed: 1, pending: 2 });
    });

    it('counts all three for the account that signs in after the database opened', async () => {
      const unread = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(unread, 'failed', 'boom');
      await service.queueImage(imageFile('b.jpg'));

      userId.set(null);
      service = await relaunch();
      expect(counts()).toEqual({ waiting: 0, reading: 0, failed: 0, pending: 0 });

      await signIn('user-a', 2);
      expect(counts()).toEqual({ waiting: 1, reading: 0, failed: 1, pending: 2 });
    });

    it('counts a receipt being read for its own account only', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      await signIn('user-b', 0);
      expect(service.readingCount()).toBe(0);

      await signIn('user-a', 1);
      expect(service.readingCount()).toBe(1);
    });

    it('clears a receipt being read with the rest of the queue (pin)', async () => {
      const id = await service.queueImage(imageFile('a.jpg'));
      await service.updateImageStatus(id, 'processing');

      await service.clearAll();

      expect(await service.peekQueuedImage(id)).toBeUndefined();
      expect(counts()).toEqual({ waiting: 0, reading: 0, failed: 0, pending: 0 });
    });
  });

  describe('schema', () => {
    it('carries no queued-transaction store', async () => {
      const open = await openDB(DB_NAME);
      const stores = Array.from(open.objectStoreNames);
      open.close();

      expect(stores)
        .withContext('the shape the app opens, not the v2 to v3 migration: seeding a v2 database needs deleteDB, which blocks on any connection this suite holds open')
        .not.toContain('pending-transactions');
      expect(stores).toContain('pending-images');
      expect(stores).toContain('sync-log');
    });
  });
});

describe('queueRowTxId', () => {
  it('names a seeded entry\'s rows by digest and an unseeded entry\'s the previous build\'s way', async () => {
    const seeded = { id: 'img_1760000000000_k3x9q2a', rowSeed: '0123456789abcdef0123456789abcdef' };

    expect(await queueRowTxId(seeded, 0)).toBe('071013a6631227ed7c099b245af187c8');
    expect(await queueRowTxId({ ...seeded, rowSeed: undefined }, 2)).toBe('img_1760000000000_k3x9q2a-2');
    // @ts-expect-error rowSeed is a required key, so an entry cannot reach the unseeded branch by omission
    await queueRowTxId({ id: seeded.id }, 0);
  });
});
