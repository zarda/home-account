import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { openDB } from 'idb';
import {
  SHARE_CLAIM_WINDOW_MS,
  SHARE_STASH_DB,
  SHARE_STASH_SESSION_STORE,
  SHARE_STASH_STORE,
  ShareStashStore,
  StashedShare
} from './share-stash.store';
import { AuthService } from './auth.service';

describe('ShareStashStore', () => {
  let store: ShareStashStore;
  let userId: ReturnType<typeof signal<string | null>>;

  beforeEach(async () => {
    userId = signal<string | null>('user-a');
    TestBed.configureTestingModule({
      providers: [ShareStashStore, { provide: AuthService, useValue: { userId } }]
    });
    store = TestBed.inject(ShareStashStore);
    await store.clearAll();
  });

  /** Flushes the session-publishing effect. */
  async function settle(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
  }

  /**
   * Seeds the way the service worker writes: raw rows keyed by id, into the
   * browser's real IndexedDB, since a mocked one would prove nothing about the
   * schema the two share. Opened versionless so the seed rides whatever
   * version the app created.
   *
   * No case deletes the database: deleteDB blocks on any connection a suite
   * still holds open, so each case starts from `clearAll()` instead, and the
   * upgrade from version 1 is never replayed.
   */
  async function seed(id: string, overrides: Partial<StashedShare> = {}): Promise<void> {
    const db = await openDB(SHARE_STASH_DB);
    await db.put(SHARE_STASH_STORE, {
      id,
      name: `${id}.png`,
      type: 'image/png',
      blob: new Blob(['x'], { type: 'image/png' }),
      receivedAt: Date.now(),
      userId: 'user-a',
      ...overrides
    } satisfies StashedShare);
    db.close();
  }

  async function rawIds(): Promise<string[]> {
    const db = await openDB(SHARE_STASH_DB);
    const rows = (await db.getAll(SHARE_STASH_STORE)) as StashedShare[];
    db.close();
    return rows.map(row => row.id).sort();
  }

  it('reads back what was stashed', async () => {
    await seed('s1');
    await seed('s2');

    expect(await store.count()).toBe(2);
    const rows = await store.readAll();
    expect(rows.map(r => r.id).sort()).toEqual(['s1', 's2']);
    expect(rows[0].blob instanceof Blob).toBeTrue();
  });

  it('clearAll empties the stash', async () => {
    await seed('s1');

    await store.clearAll();

    expect(await store.count()).toBe(0);
    expect(await store.readAll()).toEqual([]);
  });

  describe('account isolation', () => {
    it('hides one account\'s stashed shares from another', async () => {
      await seed('a1', { userId: 'user-a' });
      userId.set('user-b');

      expect(await store.count()).toBe(0);
      expect(await store.readAll()).toEqual([]);
    });

    it('gives them back when the owning account returns', async () => {
      await seed('a1', { userId: 'user-a' });
      userId.set('user-b');
      expect(await store.count()).toBe(0);

      userId.set('user-a');

      expect((await store.readAll()).map(r => r.id)).toEqual(['a1']);
    });

    it('consume removes exactly the rows it returned and leaves foreign rows', async () => {
      await seed('mine', { userId: 'user-a' });
      await seed('theirs', { userId: 'user-b' });

      const consumed = await store.consume();

      expect(consumed.map(r => r.id)).toEqual(['mine']);
      expect(await rawIds()).toEqual(['theirs']);
    });

    it('counts only the visible rows', async () => {
      await seed('mine', { userId: 'user-a' });
      await seed('theirs', { userId: 'user-b' });

      expect(await store.count()).toBe(1);
    });
  });

  describe('the claim window', () => {
    it('lets the next session claim a fresh ownerless share', async () => {
      await seed('fresh', { userId: undefined });

      const consumed = await store.consume();

      expect(consumed.map(r => r.id)).toEqual(['fresh']);
    });

    it('deletes an ownerless share past the window instead of surfacing it', async () => {
      await seed('stale', {
        userId: undefined,
        receivedAt: Date.now() - SHARE_CLAIM_WINDOW_MS - 1000
      });

      expect(await store.readAll()).toEqual([]);
      expect(await rawIds()).toEqual([]);
    });

    for (const [read, name] of [
      [() => store.count(), 'a count'],
      [() => store.readAll(), 'a read'],
      [() => store.consume(), 'a drain']
    ] as [() => Promise<unknown>, string][]) {
      it(`tallies the expired shares ${name} deletes, handed over once`, async () => {
        const receivedAt = Date.now() - SHARE_CLAIM_WINDOW_MS - 1000;
        await seed('stale-1', { userId: undefined, receivedAt });
        await seed('stale-2', { userId: undefined, receivedAt });
        await seed('fresh', { userId: undefined });
        await seed('theirs', { userId: 'user-b', receivedAt });

        await read();

        expect(store.takeExpired()).toBe(2);
        expect(store.takeExpired()).withContext('taken once').toBe(0);
        await read();
        expect(store.takeExpired()).withContext('a deleted row is not met again').toBe(0);
      });
    }

    for (const [name, read] of [
      ['a count', async () => [await store.count()].filter(count => count > 0)],
      ['a drain', () => store.consume()]
    ] as [string, () => Promise<unknown[]>][]) {
      it(`leaves everything where it is for ${name} whose account changes before the stash opens, and tells the next one nothing`, async () => {
        await seed('stale', { userId: undefined, receivedAt: Date.now() - SHARE_CLAIM_WINDOW_MS - 1000 });
        await seed('theirs', { userId: 'user-b' });

        const reading = read();
        userId.set('user-b');

        expect(await reading).toEqual([]);
        expect(store.takeExpired()).toBe(0);
        expect((await rawIds()).sort()).toEqual(['stale', 'theirs']);
      });
    }

    it('keeps no tally past clearAll', async () => {
      await seed('stale', { userId: undefined, receivedAt: Date.now() - SHARE_CLAIM_WINDOW_MS - 1000 });
      await store.count();

      await store.clearAll();

      expect(store.takeExpired()).toBe(0);
    });

    it('never expires a share that has an owner', async () => {
      await seed('old-but-owned', {
        userId: 'user-a',
        receivedAt: Date.now() - SHARE_CLAIM_WINDOW_MS * 10
      });

      expect((await store.readAll()).map(r => r.id)).toEqual(['old-but-owned']);
    });
  });

  describe('the claim window, held while a review holds the share', () => {
    const MINUTE = 60 * 1000;
    let start: number;
    let now: jasmine.Spy;

    beforeEach(() => {
      start = Date.now();
      now = spyOn(Date, 'now').and.returnValue(start);
    });

    /** Moves the clock to `minutes` after the case began. */
    const at = (minutes: number) => now.and.returnValue(start + minutes * MINUTE);

    it('keeps and gives up a share that was inside the window when the hold began, however long the review takes', async () => {
      await seed('waiting', { userId: undefined, receivedAt: start - 20 * MINUTE });
      store.holdClaimWindow();
      at(120);

      expect(await store.count()).withContext('counted').toBe(1);
      expect((await store.readAll()).map(r => r.id)).withContext('read').toEqual(['waiting']);
      expect(await rawIds()).withContext('neither read deletes it').toEqual(['waiting']);
      expect((await store.consume()).map(r => r.id)).withContext('taken').toEqual(['waiting']);
      expect(await rawIds()).toEqual([]);
      expect(store.takeExpired()).withContext('a held share is not an expired one').toBe(0);
    });

    it('brings no share back that was past the window when the hold began', async () => {
      await seed('stale', { userId: undefined, receivedAt: start - 31 * MINUTE });
      store.holdClaimWindow();

      expect(await store.count()).toBe(0);
      expect(await rawIds()).toEqual([]);
    });

    it('stays where it first stopped when a second share is deferred', async () => {
      await seed('first', { userId: undefined, receivedAt: start - 20 * MINUTE });
      store.holdClaimWindow();
      at(60);
      await seed('second', { userId: undefined, receivedAt: start + 60 * MINUTE });
      store.holdClaimWindow();
      at(120);

      expect((await store.consume()).map(r => r.id).sort()).toEqual(['first', 'second']);
    });

    it('runs again once released', async () => {
      await seed('waiting', { userId: undefined, receivedAt: start - 20 * MINUTE });
      store.holdClaimWindow();
      at(120);
      store.releaseClaimWindow();

      expect(await store.consume()).toEqual([]);
      expect(await rawIds()).toEqual([]);
    });

    it('runs again for another account, and is not held again when the first returns', async () => {
      await seed('waiting', { userId: undefined, receivedAt: start - 20 * MINUTE });
      store.holdClaimWindow();
      at(120);
      const held = store.claimClock();
      userId.set('user-b');

      expect(held).withContext('the clock while the account that held it is signed in').toBe(start);
      expect(store.claimClock()).withContext('the clock for another account').toBe(start + 120 * MINUTE);

      userId.set('user-a');

      expect(store.claimClock()).withContext('the clock once the first is back').toBe(start + 120 * MINUTE);
      expect(await store.count()).toBe(0);
    });

    it('is let go by the change of account itself, with nothing read in between', async () => {
      store.holdClaimWindow();
      at(120);
      userId.set('user-b');
      await settle();
      userId.set('user-a');
      await settle();

      expect(store.claimClock()).toBe(start + 120 * MINUTE);
    });

    it('is not held for a signed-out session', () => {
      userId.set(null);
      store.holdClaimWindow();
      at(120);

      expect(store.claimClock()).toBe(start + 120 * MINUTE);
    });
  });

  describe('the session row', () => {
    it('publishes the signed-in account for the worker to stamp', async () => {
      userId.set('user-a');
      await settle();

      const db = await openDB(SHARE_STASH_DB);
      const row = await db.get(SHARE_STASH_SESSION_STORE, 'current');
      db.close();
      expect(row).toEqual({ id: 'current', userId: 'user-a' });
    });

    it('removes the session row at sign-out', async () => {
      userId.set('user-a');
      await settle();
      userId.set(null);
      await settle();

      const db = await openDB(SHARE_STASH_DB);
      const row = await db.get(SHARE_STASH_SESSION_STORE, 'current');
      db.close();
      expect(row).toBeUndefined();
    });
  });

  describe('schema', () => {
    it('opens with the pending and session stores', async () => {
      const db = await openDB(SHARE_STASH_DB);
      const names = Array.from(db.objectStoreNames).sort();
      db.close();
      expect(names).toEqual([SHARE_STASH_STORE, SHARE_STASH_SESSION_STORE].sort());
    });
  });
});
