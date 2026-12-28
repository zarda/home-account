import { TestBed } from '@angular/core/testing';
import { NgZone, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { firstValueFrom, of } from 'rxjs';
import {
  MAX_SEARCH_ANSWERS,
  SearchAnswerHistoryService,
} from './search-answer-history.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './testing/console-quiet';
import { answeredByServer, failingListener } from './testing/failing-listener';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { createTransaction, createUser } from './testing/test-data';
import {
  AggregateAnswer,
  SEARCH_ANSWER_SCHEMA_VERSION,
  SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH,
  SearchAnswerRecord,
  SearchRecord,
} from '../../models';
import { expectHeldUntilTheServerAnswers } from './testing/held-read';

silenceFirebaseWarnings();

describe('SearchAnswerHistoryService', () => {
  let service: SearchAnswerHistoryService;
  let mockFirestoreService: jasmine.SpyObj<FirestoreService>;
  let userIdSpy: jasmine.Spy;

  const PATH = 'users/user123/searchAnswers';
  const NOW = Timestamp.fromMillis(1_800_000_000_000);

  const sumAnswer = (overrides: Partial<AggregateAnswer> = {}): AggregateAnswer => ({
    operation: 'sum',
    value: 421.5,
    currency: 'USD',
    transactionCount: 17,
    scope: {
      startDate: new Date(2026, 7, 1),
      endDate: new Date(2026, 7, 31, 23, 59, 59, 999),
    },
    ...overrides,
  });

  const stored = (
    id: string,
    lastUsedMillis: number,
    overrides: Partial<Omit<SearchAnswerRecord, 'kind'>> = {},
  ): SearchAnswerRecord => ({
    id,
    userId: 'user123',
    schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
    kind: 'aggregate',
    query: `query ${id}`,
    operation: 'sum',
    limit: 3,
    scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
    baseCurrency: 'USD',
    value: 10,
    currency: 'USD',
    transactionCount: 2,
    computedAt: Timestamp.fromMillis(lastUsedMillis),
    lastUsedAt: Timestamp.fromMillis(lastUsedMillis),
    ...overrides,
  });

  const seed = async (records: SearchAnswerRecord[]): Promise<void> => {
    mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(records)));
    await firstValueFrom(service.loadAnswers());
  };

  beforeEach(() => {
    mockFirestoreService = jasmine.createSpyObj('FirestoreService', [
      'subscribeToCollectionAnswers',
      'addDocument',
      'updateDocument',
      'deleteDocument',
      'getCollection',
      'setDocument',
      'getTimestamp',
    ]);
    userIdSpy = jasmine.createSpy('userId').and.returnValue('user123');
    const currentUserSpy = jasmine.createSpy('currentUser').and.returnValue(
      createUser({ preferences: createUser().preferences }),
    );
    const mockAuthService = jasmine.createSpyObj('AuthService', [], {
      userId: userIdSpy,
      currentUser: currentUserSpy,
    });

    mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([])));
    mockFirestoreService.addDocument.and.returnValue(Promise.resolve('new-answer-id'));
    mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.deleteDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.setDocument.and.returnValue(Promise.resolve());
    mockFirestoreService.getTimestamp.and.returnValue(NOW);

    TestBed.configureTestingModule({
      providers: [
        SearchAnswerHistoryService,
        { provide: FirestoreService, useValue: mockFirestoreService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    });
    service = TestBed.inject(SearchAnswerHistoryService);
  });

  it('caps the history at fifty records', () => {
    expect(MAX_SEARCH_ANSWERS).toBe(50);
  });

  describe('loadAnswers', () => {
    it('orders by recency and feeds the answers signal', async () => {
      await seed([stored('a-1', 2_000), stored('a-2', 1_000)]);
      expect(mockFirestoreService.subscribeToCollectionAnswers).toHaveBeenCalledWith(PATH, {
        orderBy: [{ field: 'lastUsedAt', direction: 'desc' }],
      });
      expect(service.answers().map(a => a.id)).toEqual(['a-1', 'a-2']);
    });

    it('returns empty and clears when signed out', async () => {
      userIdSpy.and.returnValue(null);
      const records = await firstValueFrom(service.loadAnswers());
      expect(records).toEqual([]);
      expect(service.answers()).toEqual([]);
    });
  });

  describe('a listener that stops', () => {
    const STOPPED_LINE = '[SearchAnswerHistory] The saved answers read stopped; the page keeps what it last showed:';
    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });
    const settle = () => new Promise(resolve => setTimeout(resolve));

    let warnings: jasmine.Spy;
    let errors: jasmine.Spy;
    let zoneErrors: unknown[];
    let unsubscribeZone: () => void;

    beforeEach(() => {
      warnings = quietConsole('warn', ['[SearchAnswerHistory]']);
      errors = quietConsole('error', ['[SearchAnswerHistory]']);
      zoneErrors = [];
      const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      unsubscribeZone = () => subscription.unsubscribe();
    });

    afterEach(() => {
      unsubscribeZone();
      expectEveryHeldLineRead(warnings);
      expectEveryHeldLineRead(errors);
    });

    for (const code of ['unavailable', 'aborted', 'permission-denied']) {
      it(`a listener that fails ${code === 'unavailable' ? 'before' : 'after'} its answer completes quietly: ${code}`, async () => {
        const live = code === 'unavailable'
          ? failingListener<SearchRecord>()
          : failingListener<SearchRecord>([stored('a-1', 2_000, { pinned: true }), stored('a-2', 1_000)]);
        mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        const heard = {
          next: jasmine.createSpy('next'),
          error: jasmine.createSpy('error'),
          complete: jasmine.createSpy('complete'),
        };
        service.loadAnswers().subscribe(heard);
        const shown = service.answers();
        expect(shown.map(a => a.id))
          .withContext('the answers shown')
          .toEqual(code === 'unavailable' ? [] : ['a-1', 'a-2']);

        const error = failure(code);
        live.fail(error);
        await settle();

        expect(live.inAngularZone).withContext('the failure ran in the Angular zone').toEqual([true]);
        expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
        expect(heard.complete).withContext('the stream completed').toHaveBeenCalledTimes(1);
        expect(zoneErrors).withContext('NgZone.onError').toEqual([]);
        expect(service.answers()).withContext('the answers the page showed').toBe(shown);
        expect(consoleLines(warnings, '[SearchAnswerHistory]'))
          .withContext(code === 'unavailable' ? 'one warning, with the error' : 'not a word')
          .toEqual(code === 'unavailable' ? [[STOPPED_LINE, error]] : []);
        expect(consoleLines(errors, '[SearchAnswerHistory]')).withContext('console.error').toEqual([]);
      });
    }

    for (const [code, failed] of [['unavailable', true], ['aborted', false], ['permission-denied', false]] as const) {
      it(`says, inside the subscriber's own complete, whether the stop was a failure: ${code}`, () => {
        const live = failed
          ? failingListener<SearchRecord>()
          : failingListener<SearchRecord>([stored('a-1', 2_000)]);
        mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        const read: boolean[] = [];
        service.loadAnswers().subscribe({ complete: () => read.push(service.lastStopFailed) });
        const shown = service.answers();

        live.fail(failure(code));

        expect(read).withContext('lastStopFailed, read in complete').toEqual([failed]);
        expect(service.answers()).withContext('the rows held').toBe(shown);
        expect(consoleLines(warnings, '[SearchAnswerHistory]').length).withContext('warnings').toBe(failed ? 1 : 0);
      });
    }

    it('lets each of two callers read its own stop: the first a failure, the second an abort', () => {
      const first = failingListener<SearchRecord>();
      const second = failingListener([stored('a-1', 2_000)]);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
      const read: { first: boolean[]; second: boolean[] } = { first: [], second: [] };
      service.loadAnswers().subscribe({ complete: () => read.first.push(service.lastStopFailed) });
      service.loadAnswers().subscribe({ complete: () => read.second.push(service.lastStopFailed) });
      const shown = service.answers();

      first.fail(failure('unavailable'));
      expect(read).withContext('after the first listener failed').toEqual({ first: [true], second: [] });

      second.fail(failure('aborted'));
      expect(read).withContext('after the second listener was aborted').toEqual({ first: [true], second: [false] });
      expect(service.answers()).withContext('the rows held').toBe(shown);
      expect(consoleLines(warnings, '[SearchAnswerHistory]').length).withContext('warnings').toBe(1);
    });

    it('a fault in its own projection still reaches the subscriber, as a defect and not a stopped read', async () => {
      const live = failingListener([null as unknown as SearchAnswerRecord]);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
      const heard = {
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      };

      service.loadAnswers().subscribe(heard);
      await settle();

      expect(heard.error).withContext('the kind read off a missing record').toHaveBeenCalledOnceWith(jasmine.any(TypeError));
      expect(heard.complete).withContext('the stream completed').not.toHaveBeenCalled();
      expect(consoleLines(warnings, '[SearchAnswerHistory]')).withContext('a stopped-read warning').toEqual([]);
    });

    it('opens a fresh listener when called again after one stopped', async () => {
      const ear = () => ({
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      });
      const first = failingListener([stored('a-1', 2_000)]);
      const second = failingListener([stored('a-2', 3_000), stored('a-1', 2_000)]);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
      const before = ear();
      service.loadAnswers().subscribe(before);
      first.fail(failure('aborted'));
      await settle();
      expect(before.complete).withContext('the first stream completed').toHaveBeenCalledTimes(1);

      const again = ear();
      service.loadAnswers().subscribe(again);

      expect(mockFirestoreService.subscribeToCollectionAnswers).withContext('listeners opened').toHaveBeenCalledTimes(2);
      expect(again.next).withContext('the second call emitted').toHaveBeenCalledTimes(1);
      expect(again.complete).withContext('the second stream completed').not.toHaveBeenCalled();
      expect(service.answers().map(a => a.id))
        .withContext('the new listener published its list')
        .toEqual(['a-2', 'a-1']);
    });
  });

  describe('recordAnswer', () => {
    it('writes the full snapshot for a money answer', async () => {
      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.addDocument).toHaveBeenCalledWith(PATH, jasmine.objectContaining({
        userId: 'user123',
        schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
        query: 'how much on food',
        operation: 'sum',
        limit: 3,
        scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
        baseCurrency: 'USD',
        value: 421.5,
        currency: 'USD',
        transactionCount: 17,
        computedAt: NOW,
        lastUsedAt: NOW,
      }));
    });

    it('writes a count answer without a currency key and falls back to the profile base', async () => {
      await service.recordAnswer('how many trips', { operation: 'count', limit: 3 }, sumAnswer({
        operation: 'count',
        value: 4,
        currency: undefined,
        transactionCount: 4,
      }));

      const payload = mockFirestoreService.addDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      expect('currency' in payload).toBeFalse();
      expect(payload['baseCurrency']).toBe('USD');
    });

    it('stores the extreme row by id only', async () => {
      await service.recordAnswer('biggest expense', { operation: 'max', limit: 3 }, sumAnswer({
        operation: 'max',
        extremeTransaction: createTransaction({ id: 'tx-9' }),
      }));

      const payload = mockFirestoreService.addDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(payload['extremeTransactionId']).toBe('tx-9');
      expect('extremeTransaction' in payload).toBeFalse();
    });

    it('does nothing signed out', async () => {
      userIdSpy.and.returnValue(null);
      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer());
      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).not.toHaveBeenCalled();
    });

    it('updates the existing record when the same question covers the same scope', async () => {
      await seed([stored('a-1', 1_000, { query: '  How MUCH on Food ' })]);

      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer({ value: 500 }));

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/a-1`, jasmine.objectContaining({
        value: 500,
        transactionCount: 17,
        computedAt: NOW,
        lastUsedAt: NOW,
      }));
    });

    it('prunes the oldest record past the cap', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i));
      await seed(full);

      await service.recordAnswer('a brand new question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(`${PATH}/a-${MAX_SEARCH_ANSWERS - 1}`);
    });

    it('never counts the just-written record against the cap', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i));
      await seed([stored('new-answer-id', 2_000_000, { query: 'a brand new question' }), ...full]);

      await service.recordAnswer('a different question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(`${PATH}/a-${MAX_SEARCH_ANSWERS - 1}`);
    });

    it('writes a new record unpinned', async () => {
      await service.recordAnswer('a brand new question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.addDocument).toHaveBeenCalledWith(
        PATH,
        jasmine.objectContaining({ pinned: false }),
      );
    });

    it('prunes past a pinned record rather than through it', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS + 1 }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i, { pinned: i === MAX_SEARCH_ANSWERS }));
      await seed(full);

      await service.recordAnswer('a brand new question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(
        `${PATH}/a-${MAX_SEARCH_ANSWERS - 1}`,
      );
    });

    it('leaves the history alone when pinning has freed a slot', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i, { pinned: i === MAX_SEARCH_ANSWERS - 1 }));
      await seed(full);

      await service.recordAnswer('a brand new question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.deleteDocument).not.toHaveBeenCalled();
    });

    it('counts only unpinned records against the cap', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i, { pinned: true }));
      await seed(full);

      await service.recordAnswer('a brand new question', { operation: 'sum', limit: 3 }, sumAnswer());

      expect(mockFirestoreService.deleteDocument).not.toHaveBeenCalled();
    });
  });

  describe("a scope whose category id is longer than the rules store (#693)", () => {
    const AT_THE_BOUND = 'c'.repeat(SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH);
    const PAST_IT = `${AT_THE_BOUND}c`;

    it('holds the bound the rules hold a stored scope to, 64 characters', () => {
      expect(SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH).toBe(64);
    });

    it('stores an answer and a filter whose category id stands at the bound', async () => {
      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer({
        scope: { ...sumAnswer().scope, categoryId: AT_THE_BOUND },
      }));
      await service.recordFilter('food last month', { ...sumAnswer().scope, categoryId: AT_THE_BOUND });

      expect(mockFirestoreService.addDocument.calls.allArgs().map(([, fields]) => (fields as { scope: { categoryId: string } }).scope.categoryId))
        .toEqual([AT_THE_BOUND, AT_THE_BOUND]);
    });

    it('sends no answer and no filter whose category id is a character longer, which the rules would refuse', async () => {
      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer({
        scope: { ...sumAnswer().scope, categoryId: PAST_IT },
      }));
      await service.recordFilter('food last month', { ...sumAnswer().scope, categoryId: PAST_IT });

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
    });

    it('refreshes an answer and a filter already stored with a longer category id, an update the rules allow', async () => {
      const scope = { startDate: '2026-08-01', endDate: '2026-08-31', categoryId: PAST_IT };
      await seed([
        stored('a-1', 1_000, { query: 'how much on food', scope }),
        { ...stored('f-1', 1_000, { query: 'food last month', scope }), kind: 'filter' } as never,
      ]);

      await service.recordAnswer('how much on food', { operation: 'sum', limit: 3 }, sumAnswer({
        value: 500,
        scope: { ...sumAnswer().scope, categoryId: PAST_IT },
      }));
      await service.recordFilter('food last month', { ...sumAnswer().scope, categoryId: PAST_IT });

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument.calls.allArgs()).toEqual([
        [`${PATH}/a-1`, jasmine.objectContaining({ value: 500, computedAt: NOW, lastUsedAt: NOW })],
        [`${PATH}/f-1`, { lastUsedAt: NOW }],
      ]);
    });
  });

  describe('recordFilter', () => {
    const AUGUST = {
      startDate: new Date(2026, 7, 1),
      endDate: new Date(2026, 7, 31, 23, 59, 59, 999),
    };

    it('stores the question and its scope, and none of the aggregate fields', async () => {
      await service.recordFilter('coffee last month', { ...AUGUST, searchQuery: 'coffee' });

      const payload = mockFirestoreService.addDocument.calls.mostRecent().args[1] as Record<
        string,
        unknown
      >;
      expect(payload['kind']).toBe('filter');
      expect(payload['query']).toBe('coffee last month');
      expect(payload['scope']).toEqual({
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        searchQuery: 'coffee',
      });
      for (const key of ['operation', 'limit', 'baseCurrency', 'value', 'transactionCount']) {
        expect(key in payload).withContext(key).toBeFalse();
      }
    });

    it('only refreshes recency when the same filter is asked again', async () => {
      await seed([
        {
          ...stored('f-1', 1_000),
          kind: 'filter',
          query: 'coffee last month',
        } as never,
      ]);

      await service.recordFilter('  Coffee LAST Month ', AUGUST);

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/f-1`, {
        lastUsedAt: NOW,
      });
    });

    it('does not collide with an aggregate record of the same question', async () => {
      await seed([stored('a-1', 1_000, { query: 'coffee last month' })]);

      await service.recordFilter('coffee last month', AUGUST);

      expect(mockFirestoreService.addDocument).toHaveBeenCalled();
    });

    it('does nothing signed out', async () => {
      userIdSpy.and.returnValue(null);

      await service.recordFilter('coffee last month', AUGUST);

      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
    });

    it('takes a slot like any other record', async () => {
      const full = Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) =>
        stored(`a-${i}`, 1_000_000 - i));
      await seed(full);

      await service.recordFilter('a brand new filter', AUGUST);

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(
        `${PATH}/a-${MAX_SEARCH_ANSWERS - 1}`,
      );
    });
  });

  describe('records written before the kind existed', () => {
    it('reads as an aggregate', async () => {
      const legacy = stored('old-1', 1_000) as unknown as Record<string, unknown>;
      delete legacy['kind'];
      await seed([legacy as never]);

      expect(service.answers()[0].kind).toBe('aggregate');
    });
  });

  describe('togglePin', () => {
    it('writes only the pin', async () => {
      await service.togglePin('a-1', true);

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/a-1`, {
        pinned: true,
      });
    });

    it('releases a record back into the prune', async () => {
      await service.togglePin('a-1', false);

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/a-1`, {
        pinned: false,
      });
    });

    it('sorts pinned records above the rest, each still by recency', async () => {
      await seed([
        stored('recent', 3_000_000),
        stored('pinned-old', 1_000_000, { pinned: true }),
        stored('older', 2_000_000),
        stored('pinned-newer', 2_500_000, { pinned: true }),
      ]);

      expect(service.answers().map(r => r.id)).toEqual([
        'pinned-old',
        'pinned-newer',
        'recent',
        'older',
      ]);
    });

    it('is not disturbed by a refresh', async () => {
      await service.refreshAnswer('a-1', sumAnswer());

      const written = mockFirestoreService.updateDocument.calls.mostRecent().args[1] as Record<
        string,
        unknown
      >;
      expect('pinned' in written).toBe(false);
    });
  });

  describe('refreshAnswer', () => {
    it('replaces the figures and stamps a new computed-at', async () => {
      await service.refreshAnswer('a-1', sumAnswer({ value: 999, transactionCount: 21 }));

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/a-1`, jasmine.objectContaining({
        value: 999,
        transactionCount: 21,
        baseCurrency: 'USD',
        currency: 'USD',
        computedAt: NOW,
        lastUsedAt: NOW,
      }));
    });

    it('clears vanished optionals with sentinels rather than leaving stale values', async () => {
      await service.refreshAnswer('a-1', sumAnswer({
        operation: 'count',
        currency: undefined,
        extremeTransaction: undefined,
        groups: undefined,
      }));

      const update = mockFirestoreService.updateDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      expect('currency' in update).toBeTrue();
      expect(typeof update['currency']).not.toBe('string');
      expect('extremeTransactionId' in update).toBeTrue();
      expect(typeof update['extremeTransactionId']).not.toBe('string');
      expect('groups' in update).toBeTrue();
      expect(Array.isArray(update['groups'])).toBeFalse();
    });

    it('never touches the record identity', async () => {
      await service.refreshAnswer('a-1', sumAnswer());
      const update = mockFirestoreService.updateDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      for (const key of ['query', 'operation', 'limit', 'scope', 'schemaVersion', 'userId']) {
        expect(key in update).withContext(key).toBeFalse();
      }
    });
  });

  describe('touch / deleteAnswer', () => {
    it('touch refreshes recency only', async () => {
      await service.touch('a-1');
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(`${PATH}/a-1`, { lastUsedAt: NOW });
    });

    it('deleteAnswer removes the document', async () => {
      await service.deleteAnswer('a-1');
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(`${PATH}/a-1`);
    });
  });

  describe('sign-out', () => {
    it('clears the cached answers so they cannot flash for the next account', async () => {
      TestBed.resetTestingModule();
      const userId = signal<string | null>('user-1');
      const firestore = jasmine.createSpyObj('FirestoreService', ['subscribeToCollectionAnswers']);
      firestore.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stored('a-1', 1_000)])));
      TestBed.configureTestingModule({
        providers: [
          SearchAnswerHistoryService,
          { provide: FirestoreService, useValue: firestore },
          { provide: AuthService, useValue: { userId, currentUser: () => null } },
        ],
      });
      const fresh = TestBed.inject(SearchAnswerHistoryService);
      await firstValueFrom(fresh.loadAnswers());
      expect(fresh.answers().length).toBe(1);

      userId.set(null);
      TestBed.tick();

      expect(fresh.answers()).toEqual([]);
    });
  });

  describe('deleteAll', () => {
    it('deletes every document and resets the in-memory state', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 'a-1' }, { id: 'a-2' }]);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.deleteDocument.calls.allArgs()).toEqual([
        [`${PATH}/a-1`],
        [`${PATH}/a-2`]
      ]);
      expect(service.answers()).toEqual([]);
    });

    it('enumerates the collection rather than the signal', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 'a-1' }, { id: 'a-2' }]);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(PATH);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(2);
    });
  });

  describe('restore', () => {
    const fromBackup = (overrides: Record<string, unknown> = {}): SearchRecord => ({
      id: 'a-1',
      userId: 'the-account-the-file-came-from',
      schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
      kind: 'aggregate',
      query: 'how much on coffee in August',
      operation: 'sum',
      limit: 3,
      scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
      baseCurrency: 'USD',
      value: 42,
      transactionCount: 7,
      computedAt: { seconds: 1_700_000_000, nanoseconds: 0 },
      lastUsedAt: { seconds: 1_700_000_500, nanoseconds: 0 },
      createdAt: { seconds: 1_600_000_000, nanoseconds: 0 },
      ...overrides,
    } as unknown as SearchRecord);

    const written = (): Record<string, unknown> =>
      mockFirestoreService.setDocument.calls.mostRecent().args[1] as Record<string, unknown>;

    it('writes the record at its own id without restamping', async () => {
      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument.calls.mostRecent().args[0]).toBe(`${PATH}/a-1`);
      expect((written()['computedAt'] as Timestamp).toMillis()).toBe(1_700_000_000_000);
      expect((written()['lastUsedAt'] as Timestamp).toMillis()).toBe(1_700_000_500_000);
      expect((written()['createdAt'] as Timestamp).toMillis()).toBe(1_600_000_000_000);
      expect(written()['value']).toBe(42);
    });

    it('keeps the scope bounds as day keys', async () => {
      await service.restore(fromBackup());

      expect(written()['scope']).toEqual({ startDate: '2026-08-01', endDate: '2026-08-31' });
    });

    it('strips the id the read injected', async () => {
      await service.restore(fromBackup());

      expect('id' in written()).toBeFalse();
    });

    it('stamps the current account, not the one the file came from', async () => {
      await service.restore(fromBackup());

      expect(written()['userId']).toBe('user123');
    });

    it('bypasses the create path\'s prune and its now-stamps', async () => {
      await seed(Array.from({ length: MAX_SEARCH_ANSWERS }, (_, i) => stored(`s${i}`, 1_000 + i)));

      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument).toHaveBeenCalledTimes(1);
      expect(mockFirestoreService.addDocument).not.toHaveBeenCalled();
      expect(mockFirestoreService.deleteDocument).not.toHaveBeenCalled();
    });

    it('is a no-op the second time', async () => {
      await service.restore(fromBackup());
      const first = mockFirestoreService.setDocument.calls.mostRecent().args;
      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument.calls.mostRecent().args).toEqual(first);
    });

    it('does nothing while signed out', async () => {
      userIdSpy.and.returnValue(null);

      await service.restore(fromBackup());

      expect(mockFirestoreService.setDocument).not.toHaveBeenCalled();
    });
  });

  describe('a read held through a late stop', () => {
    it('keeps the saved answers, marks them stale and takes newer ones from a refresh', () => {
      const told = expectHeldUntilTheServerAnswers<SearchRecord, SearchRecord[]>({
        listener: mockFirestoreService.subscribeToCollectionAnswers,
        read: () => service.loadAnswers(),
        first: [stored('a', 1_000)],
        newer: [stored('b', 2_000), stored('a', 1_000)],
        owner: 'SearchAnswerHistory',
        words: 'saved answers',
        shown: () => service.answers(),
      });

      expect(told.map(records => records.map(record => record.id))).withContext('what the page was told').toEqual([['a'], ['b', 'a']]);
      expect(service.answers().map(record => record.id)).withContext('the signal after the refresh').toEqual(['b', 'a']);
    });
  });
});
