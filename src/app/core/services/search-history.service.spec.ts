import { TestBed } from '@angular/core/testing';
import { NgZone, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { Observable, Subscriber, of } from 'rxjs';
import {
  MAX_RECENT_SEARCHES,
  SearchHistoryService
} from './search-history.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './testing/console-quiet';
import { SavedSearch } from '../../models';

const PATH = 'users/user123/savedSearches';

describe('SearchHistoryService', () => {
  let service: SearchHistoryService;
  let mockFirestoreService: jasmine.SpyObj<FirestoreService>;
  let userIdSpy: jasmine.Spy;

  // Entries come back from the query ordered lastUsedAt desc; hoursAgo keeps
  // fixtures in that order.
  const entry = (
    id: string,
    query: string,
    overrides: Partial<SavedSearch> = {},
    hoursAgo = 0
  ): SavedSearch => ({
    id,
    userId: 'user123',
    query,
    pinned: false,
    lastUsedAt: Timestamp.fromMillis(Date.UTC(2026, 5, 30, 12) - hoursAgo * 3_600_000),
    ...overrides
  });

  function seed(searches: SavedSearch[]): void {
    mockFirestoreService.subscribeToCollection.and.returnValue(of(searches));
    service.loadSearches().subscribe();
  }

  beforeEach(() => {
    mockFirestoreService = jasmine.createSpyObj('FirestoreService', [
      'subscribeToCollection',
      'addDocument',
      'updateDocument',
      'deleteDocument',
      'getCollection',
      'setDocument',
      'getTimestamp'
    ]);

    userIdSpy = jasmine.createSpy('userId').and.returnValue('user123');
    const mockAuthService = jasmine.createSpyObj('AuthService', [], {
      userId: userIdSpy
    });

    mockFirestoreService.subscribeToCollection.and.returnValue(of([]));
    mockFirestoreService.addDocument.and.returnValue(Promise.resolve('new-search-id'));
    mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.deleteDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.setDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.getTimestamp.and.returnValue(Timestamp.fromMillis(1_800_000_000_000));

    TestBed.configureTestingModule({
      providers: [
        SearchHistoryService,
        { provide: FirestoreService, useValue: mockFirestoreService },
        { provide: AuthService, useValue: mockAuthService }
      ]
    });

    service = TestBed.inject(SearchHistoryService);
  });

  describe('sign-out reset', () => {
    it('clears the search history on the signed-out edge', () => {
      // Fresh injector with a signal-backed auth stub: the reset effect
      // tracks userId() reactively, which a jasmine spy cannot express.
      // History is per user and must not surface on a shared device.
      TestBed.resetTestingModule();
      const userId = signal<string | null>('user-1');
      TestBed.configureTestingModule({
        providers: [
          SearchHistoryService,
          { provide: FirestoreService, useValue: {} },
          { provide: AuthService, useValue: { userId } },
        ],
      });
      const fresh = TestBed.inject(SearchHistoryService);
      (fresh as unknown as { allSearches: ReturnType<typeof signal<SavedSearch[]>> })
        .allSearches.set([{ id: 's1', query: 'coffee' } as SavedSearch]);
      TestBed.tick();
      expect(fresh.recentSearches().length).toBe(1);

      userId.set(null);
      TestBed.tick();

      expect(fresh.recentSearches()).toEqual([]);
      expect(fresh.savedSearches()).toEqual([]);
    });
  });

  describe('loadSearches', () => {
    it('splits pinned and recent entries', () => {
      seed([
        entry('s1', 'coffee', { pinned: true, label: 'Coffee runs' }),
        entry('s2', 'gym', {}, 1),
        entry('s3', 'rent', {}, 2)
      ]);

      expect(service.savedSearches().map(s => s.id)).toEqual(['s1']);
      expect(service.recentSearches().map(s => s.id)).toEqual(['s2', 's3']);
    });

    it('caps recents at MAX_RECENT_SEARCHES', () => {
      const many = Array.from({ length: MAX_RECENT_SEARCHES + 3 }, (_, i) =>
        entry(`r${i}`, `query ${i}`, {}, i)
      );
      seed(many);

      expect(service.recentSearches().length).toBe(MAX_RECENT_SEARCHES);
      expect(service.recentSearches()[0].id).toBe('r0');
    });

    it('orders the query by lastUsedAt descending', () => {
      seed([]);
      const options = mockFirestoreService.subscribeToCollection.calls.mostRecent().args[1];
      expect(options?.orderBy).toEqual([{ field: 'lastUsedAt', direction: 'desc' }]);
    });

    it('clears stale entries when loading without a signed-in user', () => {
      seed([entry('s1', 'coffee'), entry('s2', 'gym', { pinned: true })]);
      expect(service.recentSearches().length).toBe(1);

      userIdSpy.and.returnValue(null);
      service.loadSearches().subscribe();

      expect(service.recentSearches()).toEqual([]);
      expect(service.savedSearches()).toEqual([]);
    });
  });

  describe('a listener that stops', () => {
    const STOPPED_LINE = '[SearchHistory] The saved searches read stopped; the page keeps what it last showed:';
    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });
    const settle = () => new Promise(resolve => setTimeout(resolve));

    let warnings: jasmine.Spy;
    let errors: jasmine.Spy;
    let zoneErrors: unknown[];
    let unsubscribeZone: () => void;

    beforeEach(() => {
      warnings = quietConsole('warn', ['[SearchHistory]']);
      errors = quietConsole('error', ['[SearchHistory]']);
      zoneErrors = [];
      const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      unsubscribeZone = () => subscription.unsubscribe();
    });

    afterEach(() => {
      unsubscribeZone();
      expectEveryHeldLineRead(warnings);
      expectEveryHeldLineRead(errors);
    });

    /**
     * A listener as AngularFire hands one to the service: it emits `rows` as
     * it opens, and `fail` delivers an error inside the Angular zone, where
     * ɵzoneWrap runs every callback, recording that it ran there.
     */
    function listener(rows: SavedSearch[]) {
      const inAngularZone: boolean[] = [];
      let opened: Subscriber<SavedSearch[]> | undefined;
      const stream = new Observable<SavedSearch[]>(subscriber => {
        opened = subscriber;
        subscriber.next(rows);
      });
      const fail = (error: unknown): void => {
        const subscriber = opened;
        if (!subscriber) throw new Error('the listener was never opened');
        TestBed.inject(NgZone).run(() => {
          inAngularZone.push(NgZone.isInAngularZone());
          subscriber.error(error);
        });
      };
      return { stream, fail, inAngularZone };
    }

    for (const code of ['unavailable', 'aborted', 'permission-denied']) {
      it(`a listener that fails completes quietly: ${code}`, async () => {
        const live = listener([
          entry('s1', 'coffee', { pinned: true, label: 'Coffee runs' }),
          entry('s2', 'gym', {}, 1),
        ]);
        mockFirestoreService.subscribeToCollection.and.returnValue(live.stream);
        const heard = {
          next: jasmine.createSpy('next'),
          error: jasmine.createSpy('error'),
          complete: jasmine.createSpy('complete'),
        };
        service.loadSearches().subscribe(heard);
        const saved = service.savedSearches();
        const recent = service.recentSearches();

        const error = failure(code);
        live.fail(error);
        await settle();

        expect(live.inAngularZone).withContext('the failure ran in the Angular zone').toEqual([true]);
        expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
        expect(heard.complete).withContext('the stream completed').toHaveBeenCalledTimes(1);
        expect(zoneErrors).withContext('NgZone.onError').toEqual([]);
        expect(service.savedSearches()).withContext('the saved searches shown').toBe(saved);
        expect(service.recentSearches()).withContext('the recent searches shown').toBe(recent);
        expect(recent.map(s => s.id)).withContext('the recent searches read').toEqual(['s2']);
        expect(consoleLines(warnings, '[SearchHistory]'))
          .withContext(code === 'unavailable' ? 'one warning, with the error' : 'not a word')
          .toEqual(code === 'unavailable' ? [[STOPPED_LINE, error]] : []);
        expect(consoleLines(errors, '[SearchHistory]')).withContext('console.error').toEqual([]);
      });
    }

    it('a fault in its own projection still reaches the subscriber, as a defect and not a stopped read', async () => {
      const fault = new TypeError('the searches signal refused the write');
      const published = (service as unknown as { allSearches: { set(value: SavedSearch[]): void } }).allSearches;
      spyOn(published, 'set').and.throwError(fault);
      const live = listener([entry('s1', 'coffee')]);
      mockFirestoreService.subscribeToCollection.and.returnValue(live.stream);
      const heard = {
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      };

      service.loadSearches().subscribe(heard);
      await settle();

      expect(heard.error).withContext('the write that threw').toHaveBeenCalledOnceWith(fault);
      expect(heard.complete).withContext('the stream completed').not.toHaveBeenCalled();
      expect(consoleLines(warnings, '[SearchHistory]')).withContext('a stopped-read warning').toEqual([]);
    });

    it('opens a fresh listener when called again after one stopped', async () => {
      const ear = () => ({
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      });
      const first = listener([entry('s1', 'coffee')]);
      const second = listener([entry('s2', 'gym'), entry('s1', 'coffee', {}, 1)]);
      mockFirestoreService.subscribeToCollection.and.returnValues(first.stream, second.stream);
      const before = ear();
      service.loadSearches().subscribe(before);
      first.fail(failure('aborted'));
      await settle();
      expect(before.complete).withContext('the first stream completed').toHaveBeenCalledTimes(1);

      const again = ear();
      service.loadSearches().subscribe(again);

      expect(mockFirestoreService.subscribeToCollection).withContext('listeners opened').toHaveBeenCalledTimes(2);
      expect(again.next).withContext('the second call emitted').toHaveBeenCalledTimes(1);
      expect(again.complete).withContext('the second stream completed').not.toHaveBeenCalled();
      expect(service.recentSearches().map(s => s.id))
        .withContext('the new listener published its list')
        .toEqual(['s2', 's1']);
    });
  });

  describe('recordRecent', () => {
    it('adds a new unpinned entry for an unseen query', async () => {
      seed([]);
      await service.recordRecent('  starbucks  ');

      expect(mockFirestoreService.addDocument).toHaveBeenCalledWith(
        PATH,
        jasmine.objectContaining({
          userId: 'user123',
          query: 'starbucks',
          pinned: false
        })
      );
    });

    it('only touches lastUsedAt for an existing query, case-insensitively', async () => {
      seed([entry('s1', 'Starbucks')]);
      await service.recordRecent('starbucks');

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        `${PATH}/s1`,
        jasmine.objectContaining({ lastUsedAt: jasmine.anything() })
      );
    });

    it('ignores queries shorter than two characters', async () => {
      seed([]);
      await service.recordRecent('a');
      await service.recordRecent('  x ');

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).not.toHaveBeenCalled();
    });

    it('prunes the oldest unpinned entries past the cap', async () => {
      const full = Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) =>
        entry(`r${i}`, `query ${i}`, {}, i)
      );
      seed([entry('pinned1', 'rent', { pinned: true }), ...full]);

      await service.recordRecent('a brand new query');

      expect(mockFirestoreService.addDocument).toHaveBeenCalled();
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(
        `${PATH}/r${MAX_RECENT_SEARCHES - 1}`
      );
    });

    it('does not over-prune when the live snapshot already delivered the new doc', async () => {
      // In production a persistent subscription is active, and the local
      // write's latency-compensated snapshot lands before addDocument's
      // promise resolves — so the signal already contains the new entry.
      const full = Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) =>
        entry(`r${i}`, `query ${i}`, {}, i)
      );
      seed(full);
      mockFirestoreService.addDocument.and.callFake((path: string, data: object) => {
        seed([
          entry('new-search-id', (data as { query: string }).query, {}, -1),
          ...full
        ]);
        return Promise.resolve('new-search-id');
      });

      await service.recordRecent('a brand new query');

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(
        `${PATH}/r${MAX_RECENT_SEARCHES - 1}`
      );
    });

    it('does nothing when unauthenticated', async () => {
      userIdSpy.and.returnValue(null);
      await service.recordRecent('starbucks');

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
    });
  });

  describe('saveSearch', () => {
    it('pins an existing recent entry with the label', async () => {
      seed([entry('s1', 'starbucks')]);
      const id = await service.saveSearch('starbucks', 'Coffee runs');

      expect(id).toBe('s1');
      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        `${PATH}/s1`,
        jasmine.objectContaining({ pinned: true, label: 'Coffee runs' })
      );
    });

    it('creates a pinned entry for a new query', async () => {
      seed([]);
      const id = await service.saveSearch('utilities', 'Bills');

      expect(id).toBe('new-search-id');
      expect(mockFirestoreService.addDocument).toHaveBeenCalledWith(
        PATH,
        jasmine.objectContaining({
          query: 'utilities',
          label: 'Bills',
          pinned: true
        })
      );
    });
  });

  describe('touch / deleteSearch', () => {
    it('touch refreshes lastUsedAt', async () => {
      seed([entry('s1', 'gym')]);
      await service.touch('s1');

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        `${PATH}/s1`,
        jasmine.objectContaining({ lastUsedAt: jasmine.anything() })
      );
    });

    it('deleteSearch removes the document', async () => {
      seed([entry('s1', 'gym')]);
      await service.deleteSearch('s1');

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(`${PATH}/s1`);
    });
  });

  describe('deleteAll', () => {
    it('deletes every document and resets the in-memory state', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 's1' }, { id: 's2' }]);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.deleteDocument.calls.allArgs()).toEqual([
        [`${PATH}/s1`],
        [`${PATH}/s2`]
      ]);
      expect(service.recentSearches()).toEqual([]);
      expect(service.savedSearches()).toEqual([]);
    });

    it('enumerates the collection rather than the signal', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 's1' }, { id: 's2' }]);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(PATH);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(2);
    });
  });

  describe('restore', () => {
    // What a backup actually hands a restore: JSON.stringify leaves a stored
    // Timestamp as { seconds, nanoseconds }, and the read that produced the
    // file injected the document id as a field.
    const fromBackup = (overrides: Record<string, unknown> = {}): SavedSearch => ({
      id: 's1',
      userId: 'the-account-the-file-came-from',
      query: 'coffee',
      label: 'Coffee runs',
      pinned: true,
      lastUsedAt: { seconds: 1_700_000_000, nanoseconds: 0 },
      createdAt: { seconds: 1_600_000_000, nanoseconds: 0 },
      ...overrides,
    } as unknown as SavedSearch);

    const written = (): Record<string, unknown> =>
      mockFirestoreService.setDocument.calls.mostRecent().args[1] as Record<string, unknown>;

    it('writes the record at its own id without restamping', async () => {
      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument.calls.mostRecent().args[0]).toBe(`${PATH}/s1`);
      expect((written()['lastUsedAt'] as Timestamp).toMillis()).toBe(1_700_000_000_000);
      expect((written()['createdAt'] as Timestamp).toMillis()).toBe(1_600_000_000_000);
      expect(written()['query']).toBe('coffee');
      expect(written()['label']).toBe('Coffee runs');
      expect(written()['pinned']).toBeTrue();
    });

    it('strips the id the read injected', async () => {
      // firestore.service maps { id: doc.id, ...doc.data() } on every read, so
      // the file carries a field the document never stored.
      await service.restore(fromBackup());

      expect('id' in written()).toBeFalse();
    });

    it('stamps the current account, not the one the file came from', async () => {
      await service.restore(fromBackup());

      expect(written()['userId']).toBe('user123');
    });

    it('bypasses the recorded-query floor and the recent-search prune', async () => {
      seed(Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) => entry(`r${i}`, `query ${i}`, {}, i)));

      await service.restore(fromBackup({ id: 's9', query: 'x', pinned: false }));

      expect(mockFirestoreService.setDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.deleteDocument).not.toHaveBeenCalled();
    });

    it('is a no-op the second time', async () => {
      await service.restore(fromBackup());
      const first = mockFirestoreService.setDocument.calls.mostRecent().args;
      await service.restore(fromBackup());
      const second = mockFirestoreService.setDocument.calls.mostRecent().args;

      expect(second).toEqual(first);
    });

    it('does nothing while signed out', async () => {
      userIdSpy.and.returnValue(null);

      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument).not.toHaveBeenCalled();
    });
  });
});
