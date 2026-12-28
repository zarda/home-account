import { TestBed } from '@angular/core/testing';
import { ApplicationRef, NgZone, signal } from '@angular/core';
import { Timestamp, deleteField } from '@angular/fire/firestore';
import { firstValueFrom, of } from 'rxjs';

import { GoalService, GOAL_CONTRIBUTION_BELOW_ZERO } from './goal.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './testing/console-quiet';
import { answeredByServer, failingListener } from './testing/failing-listener';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { Goal } from '../../models';
import { expectHeldUntilTheServerAnswers } from './testing/held-read';

silenceFirebaseWarnings();

describe('GoalService', () => {
  let service: GoalService;
  let mockFirestoreService: jasmine.SpyObj<FirestoreService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let userId: ReturnType<typeof signal<string | null>>;

  const PATH = 'users/user123/goals';
  const TX_PATH = 'users/user123/transactions';

  const mockGoals = [
    {
      id: 'g1',
      userId: 'user123',
      kind: 'saving',
      name: 'Emergency fund',
      targetAmount: 3000,
      contributedAmount: 750,
      currency: 'USD',
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    } as Goal
  ];

  beforeEach(() => {
    mockFirestoreService = jasmine.createSpyObj('FirestoreService', [
      'subscribeToCollectionAnswers',
      'addDocument',
      'setDocument',
      'updateDocument',
      'deleteDocument',
      'getCollection',
      'getCollectionFromServer',
      'getDocument',
      'getDocRef',
      'runTransaction',
      'dateToTimestamp',
      'getTimestamp'
    ]);
    userId = signal<string | null>('user123');
    mockAuthService = jasmine.createSpyObj('AuthService', [], { userId });

    mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(mockGoals)));
    mockFirestoreService.addDocument.and.resolveTo('new-goal-id');
    mockFirestoreService.setDocument.and.resolveTo(undefined);
    mockFirestoreService.updateDocument.and.resolveTo(undefined);
    mockFirestoreService.deleteDocument.and.resolveTo(undefined);
    mockFirestoreService.getTimestamp.and.returnValue(Timestamp.now());
    mockFirestoreService.dateToTimestamp.and.callFake((date: Date) => Timestamp.fromDate(date));
    (mockFirestoreService.getDocRef as jasmine.Spy).and.callFake((path: string) => ({ path }));

    TestBed.configureTestingModule({
      providers: [
        GoalService,
        { provide: FirestoreService, useValue: mockFirestoreService },
        { provide: AuthService, useValue: mockAuthService }
      ]
    });

    service = TestBed.inject(GoalService);
  });

  it('getGoals publishes the collection into the signal', async () => {
    const goals = await firstValueFrom(service.getGoals());

    expect(goals).toEqual(mockGoals);
    expect(service.goals()).toEqual(mockGoals);
    expect(service.activeGoals().length).toBe(1);
  });

  describe('a listener that stops', () => {
    const STOPPED_LINE = '[Goals] The goals read stopped; the page keeps what it last showed:';
    const STOPS = ['unavailable', 'aborted', 'permission-denied'];
    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });
    const settle = () => new Promise(resolve => setTimeout(resolve));

    let warnings: jasmine.Spy;
    let errors: jasmine.Spy;
    let zoneErrors: unknown[];
    let unsubscribeZone: () => void;

    beforeEach(() => {
      warnings = quietConsole('warn', ['[Goals]']);
      errors = quietConsole('error', ['[Goals]']);
      zoneErrors = [];
      const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      unsubscribeZone = () => subscription.unsubscribe();
    });

    afterEach(() => {
      unsubscribeZone();
      expectEveryHeldLineRead(warnings);
      expectEveryHeldLineRead(errors);
    });

    /** Subscribes as a page does, and answers what the subscription heard. */
    function subscribe() {
      const heard = {
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      };
      service.getGoals().subscribe(heard);
      return heard;
    }

    for (const code of STOPS) {
      it(`a listener that fails ${code === 'unavailable' ? 'before' : 'after'} its answer completes quietly: ${code}`, async () => {
        const live = code === 'unavailable' ? failingListener<Goal>() : failingListener(mockGoals);
        mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        const heard = subscribe();
        const shown = service.goals();
        expect(shown).withContext('the goals shown').toEqual(code === 'unavailable' ? [] : mockGoals);

        const error = failure(code);
        live.fail(error);
        await settle();

        expect(live.inAngularZone).withContext('the failure ran in the Angular zone').toEqual([true]);
        expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
        expect(heard.complete).withContext('the stream completed').toHaveBeenCalledTimes(1);
        expect(zoneErrors).withContext('NgZone.onError').toEqual([]);
        expect(service.goals()).withContext('the list the pages showed').toBe(shown);
        expect(consoleLines(warnings, '[Goals]'))
          .withContext(code === 'unavailable' ? 'one warning, with the error' : 'not a word')
          .toEqual(code === 'unavailable' ? [[STOPPED_LINE, error]] : []);
        expect(consoleLines(errors, '[Goals]')).withContext('console.error').toEqual([]);
      });

      it(`isLoading falls back to false: ${code}`, async () => {
        const live = failingListener<Goal>();
        mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        subscribe();
        expect(service.isLoading()).withContext('loading before the first snapshot').toBeTrue();

        const error = failure(code);
        live.fail(error);
        await settle();

        expect(service.isLoading()).withContext('loading once the listener stopped').toBeFalse();
        expect(consoleLines(warnings, '[Goals]').length)
          .withContext('warnings')
          .toBe(code === 'unavailable' ? 1 : 0);
      });
    }

    for (const [code, failed] of [['unavailable', true], ['aborted', false], ['permission-denied', false]] as const) {
      it(`says, inside the subscriber's own complete, whether the stop was a failure: ${code}`, () => {
        const live = failed ? failingListener<Goal>() : failingListener(mockGoals);
        mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        const read: boolean[] = [];
        service.getGoals().subscribe({ complete: () => read.push(service.lastStopFailed) });
        const shown = service.goals();

        live.fail(failure(code));

        expect(read).withContext('lastStopFailed, read in complete').toEqual([failed]);
        expect(service.goals()).withContext('the rows held').toBe(shown);
        expect(consoleLines(warnings, '[Goals]').length).withContext('warnings').toBe(failed ? 1 : 0);
      });
    }

    it('lets each of two callers read its own stop: the first a failure, the second an abort', () => {
      const first = failingListener<Goal>();
      const second = failingListener(mockGoals);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
      const read: { first: boolean[]; second: boolean[] } = { first: [], second: [] };
      service.getGoals().subscribe({ complete: () => read.first.push(service.lastStopFailed) });
      service.getGoals().subscribe({ complete: () => read.second.push(service.lastStopFailed) });
      const shown = service.goals();

      first.fail(failure('unavailable'));
      expect(read).withContext('after the first listener failed').toEqual({ first: [true], second: [] });

      second.fail(failure('aborted'));
      expect(read).withContext('after the second listener was aborted').toEqual({ first: [true], second: [false] });
      expect(service.goals()).withContext('the rows held').toBe(shown);
      expect(consoleLines(warnings, '[Goals]').length).withContext('warnings').toBe(1);
    });

    it('a fault in its own projection still reaches the subscriber, as a defect and not a stopped read', async () => {
      const fault = new TypeError('the goals signal refused the write');
      spyOn(service.goals, 'set').and.throwError(fault);
      const live = failingListener(mockGoals);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);

      const heard = subscribe();
      await settle();

      expect(heard.error).withContext('the write that threw').toHaveBeenCalledOnceWith(fault);
      expect(heard.complete).withContext('the stream completed').not.toHaveBeenCalled();
      expect(consoleLines(warnings, '[Goals]')).withContext('a stopped-read warning').toEqual([]);
    });

    it('opens a fresh listener when called again after one stopped', async () => {
      const renamed = [{ ...mockGoals[0], name: 'Rainy day fund' }];
      const first = failingListener(mockGoals);
      const second = failingListener<Goal>();
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
      const before = subscribe();
      first.fail(failure('aborted'));
      await settle();
      expect(before.complete).withContext('the first stream completed').toHaveBeenCalledTimes(1);

      const again = subscribe();
      expect(mockFirestoreService.subscribeToCollectionAnswers).withContext('listeners opened').toHaveBeenCalledTimes(2);
      expect(service.isLoading()).withContext('loading again until the new listener answers').toBeTrue();
      second.emit(renamed);

      expect(again.next).withContext('the second call emitted').toHaveBeenCalledOnceWith(renamed);
      expect(again.complete).withContext('the second stream completed').not.toHaveBeenCalled();
      expect(service.goals()).withContext('the new listener published its list').toEqual(renamed);
      expect(service.isLoading()).withContext('loading once it answered').toBeFalse();
    });
  });

  describe('createGoal', () => {
    it('omits absent optional fields entirely', async () => {
      await service.createGoal({
        kind: 'saving',
        name: 'Emergency fund',
        targetAmount: 3000,
        currency: 'USD'
      });

      expect(mockFirestoreService.addDocument).toHaveBeenCalled();
      const [path, payload] = mockFirestoreService.addDocument.calls.mostRecent().args as [
        string,
        Record<string, unknown>
      ];
      expect(path).toBe(PATH);
      expect(payload['contributedAmount']).toBe(0);
      expect(payload['linkedAmount']).toBe(0);
      expect(payload['isActive']).toBeTrue();
      expect('targetDate' in payload).toBeFalse();
      expect('items' in payload).toBeFalse();
      expect('note' in payload).toBeFalse();
    });

    it('restores at a chosen id with the contributed amount intact', async () => {
      await service.createGoal(
        { kind: 'project', name: 'Japan trip', targetAmount: 2000, currency: 'USD' },
        { id: 'g9', contributedAmount: 500 }
      );

      expect(mockFirestoreService.setDocument).toHaveBeenCalled();
      const [path, payload] = mockFirestoreService.setDocument.calls.mostRecent().args as [
        string,
        Record<string, unknown>
      ];
      expect(path).toBe(`${PATH}/g9`);
      expect(payload['contributedAmount']).toBe(500);
      expect(payload['linkedAmount']).toBe(0);
    });
  });

  describe('updateGoal', () => {
    function seedGoal(overrides: Partial<Goal> = {}): void {
      mockFirestoreService.getDocument.and.resolveTo({
        ...mockGoals[0],
        contributedAmount: 0,
        linkedAmount: 0,
        currency: 'JPY',
        ...overrides
      } as Goal);
    }

    function payload(): Record<string, unknown> {
      const [, data] = mockFirestoreService.updateDocument.calls.mostRecent().args;
      return data as Record<string, unknown>;
    }

    it('changes the currency of a goal with no money against it', async () => {
      seedGoal();

      await service.updateGoal('g1', { currency: 'USD', name: 'Kyoto' });

      expect(payload()['currency']).toBe('USD');
    });

    it('refuses a currency change once linked transactions have arrived', async () => {
      seedGoal({ linkedAmount: 300000 });

      await service.updateGoal('g1', { currency: 'USD', name: 'Kyoto' });

      expect('currency' in payload()).toBeFalse();
      expect(payload()['name']).toBe('Kyoto');
    });

    it('refuses a currency change once a manual contribution has arrived', async () => {
      seedGoal({ contributedAmount: 500 });

      await service.updateGoal('g1', { currency: 'USD' });

      expect('currency' in payload()).toBeFalse();
    });

    it('still writes the currency a funded goal already has', async () => {
      seedGoal({ linkedAmount: 300000 });

      await service.updateGoal('g1', { currency: 'JPY', name: 'Kyoto' });

      expect(payload()['currency'])
        .withContext('the form sends the stored code on every submit, and only a change is dropped')
        .toBe('JPY');
    });
  });

  describe('deleteGoal', () => {
    it('clears the link off every carrying transaction before deleting', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 't1' }, { id: 't2' }]);

      await service.deleteGoal('g1');

      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(TX_PATH, {
        where: [{ field: 'goalId', op: '==', value: 'g1' }]
      });
      const updates = mockFirestoreService.updateDocument.calls.allArgs();
      expect(updates.map(([path]) => path)).toEqual([`${TX_PATH}/t1`, `${TX_PATH}/t2`]);
      for (const [, payload] of updates) {
        expect((payload as Record<string, unknown>)['goalId']).toEqual(deleteField());
        expect((payload as Record<string, unknown>)['goalAmount']).toEqual(deleteField());
      }
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(`${PATH}/g1`);
    });

    it('leaves the goal in place if the sweep fails', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 't1' }]);
      mockFirestoreService.updateDocument.and.rejectWith(new Error('offline'));

      await expectAsync(service.deleteGoal('g1')).toBeRejected();
      expect(mockFirestoreService.deleteDocument).not.toHaveBeenCalled();
    });
  });

  describe('recomputeLinkedAmount', () => {
    it('sums the stored converted figures and rounds the counter', async () => {
      mockFirestoreService.getDocument.and.resolveTo(mockGoals[0]);
      mockFirestoreService.getCollection.and.resolveTo([
        { id: 't1', goalAmount: 10.1 },
        { id: 't2', goalAmount: 5.15 },
        { id: 't3' }
      ]);

      await service.recomputeLinkedAmount('g1');

      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(TX_PATH, {
        where: [{ field: 'goalId', op: '==', value: 'g1' }]
      });
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        `${PATH}/g1`,
        jasmine.objectContaining({ linkedAmount: 15.25 })
      );
    });

    it('skips a goal the account has no document for', async () => {
      mockFirestoreService.getDocument.and.resolveTo(null);

      await service.recomputeLinkedAmount('gone');

      expect(mockFirestoreService.getCollection).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).not.toHaveBeenCalled();
    });
  });

  describe('contribute', () => {
    function stubTransaction(existing: Partial<Goal>): jasmine.Spy {
      const updateSpy = jasmine.createSpy('tx.update');
      mockFirestoreService.runTransaction.and.callFake(async updateFn => {
        const tx = {
          get: async () => ({
            exists: () => true,
            data: () => existing,
            id: 'g1'
          }),
          set: jasmine.createSpy('tx.set'),
          update: updateSpy,
          delete: jasmine.createSpy('tx.delete')
        };
        return updateFn(tx as never);
      });
      return updateSpy;
    }

    it('adds to the stored amount inside a transaction and rounds money', async () => {
      const updateSpy = stubTransaction({ contributedAmount: 10.1 });

      await service.contribute('g1', 5.15);

      expect(updateSpy).toHaveBeenCalledWith(
        jasmine.objectContaining({ path: `${PATH}/g1` }),
        jasmine.objectContaining({ contributedAmount: 15.25 })
      );
    });

    it('rejects a withdrawal past zero and writes nothing', async () => {
      const updateSpy = stubTransaction({ contributedAmount: 10 });

      await expectAsync(service.contribute('g1', -20)).toBeRejectedWithError(
        GOAL_CONTRIBUTION_BELOW_ZERO
      );
      expect(updateSpy).not.toHaveBeenCalled();
    });
  });

  describe('toggleItem', () => {
    it('flips exactly the addressed item', async () => {
      const updateSpy = jasmine.createSpy('tx.update');
      mockFirestoreService.runTransaction.and.callFake(async updateFn => {
        const tx = {
          get: async () => ({
            exists: () => true,
            data: () => ({
              items: [
                { name: 'Flights', amount: 800, done: false },
                { name: 'Hotel', amount: 1200, done: false }
              ]
            }),
            id: 'g1'
          }),
          set: jasmine.createSpy('tx.set'),
          update: updateSpy,
          delete: jasmine.createSpy('tx.delete')
        };
        return updateFn(tx as never);
      });

      await service.toggleItem('g1', 1, true);

      expect(updateSpy).toHaveBeenCalledWith(
        jasmine.objectContaining({ path: `${PATH}/g1` }),
        jasmine.objectContaining({
          items: [
            { name: 'Flights', amount: 800, done: false },
            { name: 'Hotel', amount: 1200, done: true }
          ]
        })
      );
    });
  });

  describe('deleteAll', () => {
    it('enumerates the collection rather than the signal and resets it', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 'g1' }, { id: 'g2' }]);
      service.goals.set(mockGoals);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.deleteDocument.calls.allArgs()).toEqual([
        [`${PATH}/g1`],
        [`${PATH}/g2`]
      ]);
      expect(service.goals()).toEqual([]);
    });
  });

  describe('listAll and exportAll', () => {
    it('listAll reads the cache-capable collection', async () => {
      mockFirestoreService.getCollection.and.resolveTo(mockGoals);

      const result = await service.listAll();

      expect(result).toEqual(mockGoals);
      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(
        PATH, { orderBy: [{ field: 'name', direction: 'asc' }] });
      expect(mockFirestoreService.getCollectionFromServer).not.toHaveBeenCalled();
    });

    it('exportAll reads the server, not the cache', async () => {
      mockFirestoreService.getCollectionFromServer.and.resolveTo(mockGoals);

      const result = await service.exportAll();

      expect(result).toEqual(mockGoals);
      expect(mockFirestoreService.getCollectionFromServer).toHaveBeenCalledWith(
        PATH, { orderBy: [{ field: 'name', direction: 'asc' }] });
      expect(mockFirestoreService.getCollection).not.toHaveBeenCalled();
    });
  });

  describe('sign-out reset', () => {
    it('clears the signal on the signed-out edge', () => {
      TestBed.inject(ApplicationRef).tick();
      service.goals.set(mockGoals);

      userId.set(null);
      TestBed.inject(ApplicationRef).tick();

      expect(service.goals()).toEqual([]);
    });
  });

  describe('a read held through a late stop', () => {
    it('keeps the goals, marks them stale and takes newer ones from a refresh', () => {
      const told = expectHeldUntilTheServerAnswers<Goal, Goal[]>({
        listener: mockFirestoreService.subscribeToCollectionAnswers,
        read: () => service.getGoals(),
        first: mockGoals,
        newer: [...mockGoals, { ...mockGoals[0], id: 'g2', name: 'Holiday' }],
        owner: 'Goals',
        words: 'goals',
        shown: () => service.goals(),
      });

      expect(told.map(goals => goals.map(goal => goal.id))).withContext('what the page was told').toEqual([['g1'], ['g1', 'g2']]);
      expect(service.goals().map(goal => goal.id)).withContext('the signal after the refresh').toEqual(['g1', 'g2']);
      expect(service.isLoading()).withContext('isLoading').toBeFalse();
    });
  });
});
