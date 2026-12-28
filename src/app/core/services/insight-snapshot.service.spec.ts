import { TestBed } from '@angular/core/testing';
import { NgZone, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';
import {
  InsightSnapshotService,
  SNAPSHOT_BACKFILL_MONTHS,
} from './insight-snapshot.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { FirestoreService } from './firestore.service';
import { PwaService } from './pwa.service';
import { RecurringService } from './recurring.service';
import { TransactionService } from './transaction.service';
import { InsightFacts, InsightSnapshot, Transaction, User } from '../../models';
import {
  createRecurring,
  createTimestamp,
  createTransaction,
  createUser,
} from './testing/test-data';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './testing/console-quiet';
import { answeredByServer, failingListener } from './testing/failing-listener';
import { findSerializationIssues } from '../utils/firestore-value.utils';
import { expectHeldUntilTheServerAnswers } from './testing/held-read';
import { StaleReadsService } from './stale-reads.service';

describe('InsightSnapshotService', () => {
  let service: InsightSnapshotService;
  let firestoreService: jasmine.SpyObj<FirestoreService>;
  let transactionService: jasmine.SpyObj<TransactionService>;
  let recurringService: jasmine.SpyObj<RecurringService>;
  let userId: ReturnType<typeof signal<string | null>>;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let isOnline: ReturnType<typeof signal<boolean>>;
  let isLoading: ReturnType<typeof signal<boolean>>;
  let profileDegraded: ReturnType<typeof signal<boolean>>;

  /** June closed relative to this, so 2026-06 is the newest due month. */
  const now = new Date(2026, 6, 15, 9, 0);

  function expense(date: Date, amount: number, overrides: Partial<Transaction> = {}): Transaction {
    return createTransaction({
      type: 'expense', amount, amountInBaseCurrency: amount,
      date: createTimestamp(date), ...overrides,
    });
  }

  function monthOf(month: number, count = 5): Transaction[] {
    return Array.from({ length: count }, (_, i) =>
      expense(new Date(2026, month, i + 1), 10 + i));
  }

  function stored(monthKey: string, overrides: Partial<InsightSnapshot> = {}): InsightSnapshot {
    return {
      id: monthKey, userId: 'u1', monthKey,
      detectorVersion: 1, schemaVersion: 1, status: 'complete',
      fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency: 'USD' },
      totals: { income: 0, expense: 10, balance: -10, count: 1 },
      byCategory: [],
      facts: {} as InsightSnapshot['facts'],
      cards: [],
      generatedAt: Timestamp.fromDate(new Date(2026, 6, 1)),
      createdAt: Timestamp.fromDate(new Date(2026, 6, 1)),
      revision: 1,
      ...overrides,
    };
  }

  /** Serve each month's range query from a single flat history. */
  function serveHistory(history: Transaction[]): void {
    const inRange = (start: Date, end: Date): Transaction[] =>
      history.filter(t => {
        const date = t.date.toDate();
        return date >= start && date <= end;
      });
    transactionService.getTransactionsInRangeFromServer.and.callFake(
      (start: Date, end: Date) => Promise.resolve(inRange(start, end)));
    transactionService.getTransactionsInRangeOnce.and.callFake(
      (start: Date, end: Date) => Promise.resolve(inRange(start, end)));
  }

  /** Serve the missing-month check's server read with these stored snapshots. */
  function serveServer(snapshots: InsightSnapshot[]): void {
    firestoreService.getCollectionFromServer.and.returnValue(Promise.resolve(snapshots));
  }

  beforeEach(() => {
    userId = signal<string | null>('u1');
    currentUser = signal<User | null>(createUser());
    isOnline = signal(true);
    isLoading = signal(false);
    profileDegraded = signal(false);

    firestoreService = jasmine.createSpyObj<FirestoreService>(
      'FirestoreService',
      ['subscribeToCollectionAnswers', 'setDocument', 'getCollection', 'getCollectionFromServer',
        'getDocument', 'deleteDocument', 'getTimestamp']);
    firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([])));
    firestoreService.setDocument.and.returnValue(Promise.resolve());
    firestoreService.getDocument.and.returnValue(Promise.resolve(null));
    firestoreService.getCollection.and.returnValue(Promise.resolve([]));
    firestoreService.getCollectionFromServer.and.returnValue(Promise.resolve([]));
    firestoreService.deleteDocument.and.returnValue(Promise.resolve());
    firestoreService.getTimestamp.and.returnValue(
      Timestamp.fromDate(new Date(2026, 6, 15)));

    transactionService = jasmine.createSpyObj<TransactionService>(
      'TransactionService',
      ['getTransactionsInRange', 'getTransactionsInRangeFromServer', 'getTransactionsInRangeOnce']);
    transactionService.getTransactionsInRange.and.returnValue(of([]));
    transactionService.getTransactionsInRangeFromServer.and.resolveTo([]);
    transactionService.getTransactionsInRangeOnce.and.resolveTo([]);

    recurringService = jasmine.createSpyObj<RecurringService>(
      'RecurringService', ['listAll'], { recurringTransactions: signal([]) });
    recurringService.listAll.and.resolveTo([]);

    TestBed.configureTestingModule({
      providers: [
        InsightSnapshotService,
        { provide: FirestoreService, useValue: firestoreService },
        { provide: TransactionService, useValue: transactionService },
        { provide: RecurringService, useValue: recurringService },
        { provide: PwaService, useValue: { isOnline } },
        { provide: AuthService, useValue: { userId, currentUser, isLoading, profileDegraded } },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
          },
        },
      ],
    });
    service = TestBed.inject(InsightSnapshotService);
  });

  describe('sign-out reset', () => {
    it('clears the cached snapshots on the signed-out edge', () => {
      (service as unknown as {
        snapshotState: ReturnType<typeof signal<InsightSnapshot[]>>;
        loadedOnce: ReturnType<typeof signal<boolean>>;
      }).snapshotState.set([{ monthKey: '2026-06' } as InsightSnapshot]);
      (service as unknown as {
        loadedOnce: ReturnType<typeof signal<boolean>>;
      }).loadedOnce.set(true);
      TestBed.tick();
      expect(service.snapshots().length).toBe(1);

      userId.set(null);
      currentUser.set(null);
      TestBed.tick();

      expect(service.snapshots()).toEqual([]);
      expect(service.hasLoadedOnce()).toBeFalse();
    });
  });

  describe('watch', () => {
    it('sorts snapshots newest first', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(
        answeredByServer(of([stored('2026-03'), stored('2026-06'), stored('2026-01')])));
      await service.watch().toPromise();
      expect(service.snapshots().map(s => s.monthKey))
        .toEqual(['2026-06', '2026-03', '2026-01']);
      expect(service.latest()?.monthKey).toBe('2026-06');
    });

    it('drops a document written by a newer schema', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(
        answeredByServer(of([stored('2026-06'), stored('2026-05', { schemaVersion: 99 })])));
      await service.watch().toPromise();
      expect(service.snapshots().map(s => s.monthKey)).toEqual(['2026-06']);
    });

    it('clears the signal on sign-out, so no history flashes for the next user', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stored('2026-06')])));
      await service.watch().toPromise();
      expect(service.snapshots().length).toBe(1);

      userId.set(null);
      await service.watch().toPromise();
      expect(service.snapshots()).toEqual([]);
      expect(firestoreService.subscribeToCollectionAnswers).toHaveBeenCalledTimes(1);
    });

    it('reads through a subscription, never getCollection', async () => {
      await service.watch().toPromise();
      expect(firestoreService.subscribeToCollectionAnswers).toHaveBeenCalled();
      expect(firestoreService.getCollection).not.toHaveBeenCalled();
    });
  });

  describe('a listener that stops', () => {
    const STOPPED_LINE = '[InsightSnapshot] The snapshots read stopped; the page keeps what it last showed:';
    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });
    const settle = () => new Promise(resolve => setTimeout(resolve));

    let warnings: jasmine.Spy;
    let errors: jasmine.Spy;
    let zoneErrors: unknown[];
    let unsubscribeZone: () => void;

    beforeEach(() => {
      warnings = quietConsole('warn', ['[InsightSnapshot]']);
      errors = quietConsole('error', ['[InsightSnapshot]']);
      zoneErrors = [];
      const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      unsubscribeZone = () => subscription.unsubscribe();
    });

    afterEach(() => {
      unsubscribeZone();
      expectEveryHeldLineRead(warnings);
      expectEveryHeldLineRead(errors);
    });

    /** Subscribes as the insights tab does, and answers what the subscription heard. */
    function subscribe() {
      const heard = {
        next: jasmine.createSpy('next'),
        error: jasmine.createSpy('error'),
        complete: jasmine.createSpy('complete'),
      };
      service.watch().subscribe(heard);
      return heard;
    }

    for (const code of ['unavailable', 'aborted', 'permission-denied']) {
      it(`a listener that fails ${code === 'unavailable' ? 'before' : 'after'} its answer completes quietly: ${code}`, async () => {
        const live = code === 'unavailable'
          ? failingListener<InsightSnapshot>()
          : failingListener([stored('2026-05'), stored('2026-06')]);
        firestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
        const heard = subscribe();
        const shown = service.snapshots();
        expect(shown.map(s => s.monthKey))
          .withContext('the months shown')
          .toEqual(code === 'unavailable' ? [] : ['2026-06', '2026-05']);

        const error = failure(code);
        live.fail(error);
        await settle();

        expect(live.inAngularZone).withContext('the failure ran in the Angular zone').toEqual([true]);
        expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
        expect(heard.complete).withContext('the stream completed').toHaveBeenCalledTimes(1);
        expect(zoneErrors).withContext('NgZone.onError').toEqual([]);
        expect(service.snapshots()).withContext('the months the tab showed').toBe(shown);
        expect(service.hasLoadedOnce())
          .withContext('loaded once, as before it stopped')
          .toBe(code !== 'unavailable');
        expect(consoleLines(warnings, '[InsightSnapshot]'))
          .withContext(code === 'unavailable' ? 'one warning, with the error' : 'not a word')
          .toEqual(code === 'unavailable' ? [[STOPPED_LINE, error]] : []);
        expect(consoleLines(errors, '[InsightSnapshot]')).withContext('console.error').toEqual([]);
      });
    }

    it('isLoading falls back to false when the listener stops before its first list', async () => {
      const live = failingListener<InsightSnapshot>();
      firestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);
      const heard = subscribe();
      expect(service.isLoading()).withContext('loading before the first list').toBeTrue();

      live.fail(failure('aborted'));
      await settle();

      expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
      expect(service.isLoading()).withContext('loading once the listener stopped').toBeFalse();
      expect(service.hasLoadedOnce()).withContext('never loaded').toBeFalse();
      expect(consoleLines(warnings, '[InsightSnapshot]')).withContext('an abort says nothing').toEqual([]);
    });

    it('a fault in its own projection still reaches the subscriber, as a defect and not a stopped read', async () => {
      const live = failingListener({} as unknown as InsightSnapshot[]);
      firestoreService.subscribeToCollectionAnswers.and.returnValue(live.answers);

      const heard = subscribe();
      await settle();

      expect(heard.error).withContext('the read of rows that are no list').toHaveBeenCalledOnceWith(jasmine.any(TypeError));
      expect(heard.complete).withContext('the stream completed').not.toHaveBeenCalled();
      expect(consoleLines(warnings, '[InsightSnapshot]')).withContext('a stopped-read warning').toEqual([]);
    });

    it('opens a fresh listener when called again after one stopped', async () => {
      const first = failingListener([stored('2026-05')]);
      const second = failingListener([stored('2026-05'), stored('2026-06')]);
      firestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
      const before = subscribe();
      first.fail(failure('aborted'));
      await settle();
      expect(before.complete).withContext('the first stream completed').toHaveBeenCalledTimes(1);

      const again = subscribe();

      expect(firestoreService.subscribeToCollectionAnswers).withContext('listeners opened').toHaveBeenCalledTimes(2);
      expect(again.next).withContext('the second call emitted').toHaveBeenCalledTimes(1);
      expect(again.complete).withContext('the second stream completed').not.toHaveBeenCalled();
      expect(service.snapshots().map(s => s.monthKey))
        .withContext('the new listener published its list')
        .toEqual(['2026-06', '2026-05']);
      expect(service.isLoading()).withContext('loading once it answered').toBeFalse();
    });
  });

  describe('generateClosedMonths', () => {
    it('writes a document per closed month with data', async () => {
      serveHistory([...monthOf(4), ...monthOf(5)]);
      const written = await service.generateClosedMonths(now);

      expect(written.map(s => s.monthKey)).toEqual(['2026-05', '2026-06']);
      expect(firestoreService.setDocument).toHaveBeenCalledTimes(2);
      expect(firestoreService.setDocument.calls.first().args[0])
        .toBe('users/u1/insightSnapshots/2026-05');
    });

    it('skips months that already have a snapshot', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stored('2026-05')])));
      serveServer([stored('2026-05')]);
      serveHistory([...monthOf(4), ...monthOf(5)]);

      const written = await service.generateClosedMonths(now);
      expect(written.map(s => s.monthKey)).toEqual(['2026-06']);
    });

    it('does not rewrite a month the server holds, even when the cached listener lacks it', async () => {
      serveServer([stored('2026-06')]);
      serveHistory([...monthOf(4), ...monthOf(5)]);

      const written = await service.generateClosedMonths(now);

      expect(written.map(s => s.monthKey)).toEqual(['2026-05']);
      expect(firestoreService.setDocument).toHaveBeenCalledTimes(1);
      expect(firestoreService.setDocument.calls.first().args[0])
        .toBe('users/u1/insightSnapshots/2026-05');
    });

    it('writes a month the server lacks even when the cached listener happens to hold it', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stored('2026-06')])));
      serveServer([]);
      serveHistory([...monthOf(4), ...monthOf(5)]);

      const written = await service.generateClosedMonths(now);
      expect(written.map(s => s.monthKey)).toEqual(['2026-05', '2026-06']);
    });

    it('skips a month with no transactions rather than writing an empty one', async () => {
      serveHistory(monthOf(5));
      const written = await service.generateClosedMonths(now);
      expect(written.map(s => s.monthKey)).toEqual(['2026-06']);
    });

    it('never writes the current, still-open month', async () => {
      serveHistory([...monthOf(5), ...monthOf(6)]);
      const written = await service.generateClosedMonths(now);
      expect(written.map(s => s.monthKey)).not.toContain('2026-07');
    });

    it('caps how far back a fresh install backfills', async () => {
      const history = Array.from({ length: 30 }, (_, i) =>
        expense(new Date(2024, i, 5), 20));
      serveHistory(history);

      const written = await service.generateClosedMonths(now);
      expect(written.length).toBeLessThanOrEqual(SNAPSHOT_BACKFILL_MONTHS);
    });

    it('defers while offline rather than freezing an under-counted month', async () => {
      isOnline.set(false);
      serveHistory(monthOf(5));

      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('does nothing without a signed-in user', async () => {
      userId.set(null);
      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('does nothing while auth is still loading', async () => {
      isLoading.set(true);
      serveHistory(monthOf(5));
      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.getCollection).not.toHaveBeenCalled();
      expect(firestoreService.getCollectionFromServer).not.toHaveBeenCalled();
      expect(firestoreService.subscribeToCollectionAnswers).not.toHaveBeenCalled();
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('does nothing on the in-memory fallback profile', async () => {
      profileDegraded.set(true);
      serveHistory(monthOf(5));
      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.getCollection).not.toHaveBeenCalled();
      expect(firestoreService.getCollectionFromServer).not.toHaveBeenCalled();
      expect(firestoreService.subscribeToCollectionAnswers).not.toHaveBeenCalled();
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('shares one in-flight run across concurrent callers', async () => {
      serveHistory(monthOf(5));
      const [a, b] = await Promise.all([
        service.generateClosedMonths(now),
        service.generateClosedMonths(now),
      ]);
      expect(a).toBe(b);
      expect(firestoreService.setDocument).toHaveBeenCalledTimes(1);
    });

    it('swallows a write failure, since history is not a precondition', async () => {
      serveHistory(monthOf(5));
      firestoreService.setDocument.and.returnValue(Promise.reject(new Error('denied')));
      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(service.isGenerating()).toBeFalse();
    });

    it('reports a failed read as no snapshots', async () => {
      transactionService.getTransactionsInRangeFromServer.and.rejectWith(new Error('offline'));
      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('reports a failed missing-month check as no snapshots', async () => {
      spyOn(console, 'error');
      firestoreService.getCollectionFromServer.and.returnValue(
        Promise.reject(new Error('unavailable')));
      serveHistory(monthOf(5));

      expect(await service.generateClosedMonths(now)).toEqual([]);
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });
  });

  describe('the written payload', () => {
    async function payload(): Promise<Record<string, unknown>> {
      serveHistory(monthOf(5, 8));
      await service.generateClosedMonths(now);
      return firestoreService.setDocument.calls.mostRecent().args[1] as Record<string, unknown>;
    }

    it('carries createdAt explicitly, which setDocument does not add', async () => {
      const written = await payload();
      expect(written['createdAt']).toBeDefined();
      expect(written['generatedAt']).toBeDefined();
    });

    it('starts at revision 1', async () => {
      expect((await payload())['revision']).toBe(1);
    });

    it('stamps both versions and the closed status', async () => {
      const written = await payload();
      expect(written['detectorVersion']).toBe(1);
      expect(written['schemaVersion']).toBe(1);
      expect(written['status']).toBe('complete');
    });

    it('records the fingerprint inputs', async () => {
      const fingerprint = (await payload())['fingerprint'] as Record<string, unknown>;
      expect(fingerprint['count']).toBe(8);
      expect(typeof fingerprint['tx']).toBe('string');
      expect(fingerprint['baseCurrency']).toBe('USD');
      expect(typeof fingerprint['timeZone']).toBe('string');
    });

    it('holds no references to individual transactions', async () => {
      const written = await payload();
      expect(JSON.stringify(written)).not.toContain('transactionIds');
    });

    it('is serialisable as Firestore requires', async () => {
      const written = await payload();
      const issues = findSerializationIssues({
        ...written,
        createdAt: undefined,
        generatedAt: undefined,
      }).filter(issue => !issue.path.endsWith('At'));
      expect(issues).toEqual([]);
    });
  });

  describe('the rules a frozen month is built with', () => {
    /** Six months of one subscription, so the detector finds a group. */
    function subscription(): Transaction[] {
      return Array.from({ length: 6 }, (_, month) =>
        expense(new Date(2026, month, 5), 15.99, {
          description: 'Netflix', categoryId: 'subscriptions_streaming_services',
        }));
    }

    async function factsFor(rules: ReturnType<typeof createRecurring>[]): Promise<InsightFacts> {
      recurringService.listAll.and.resolveTo(rules);
      serveHistory(subscription());
      await service.generateClosedMonths(now);
      const written = firestoreService.setDocument.calls.mostRecent().args[1] as
        Record<string, unknown>;
      return written['facts'] as InsightFacts;
    }

    it('reads the rules from the collection, not the signal', async () => {
      const uncovered = await factsFor([]);
      expect(uncovered.recurring.detectedGroupCount).toBe(1);

      firestoreService.setDocument.calls.reset();
      const covered = await factsFor([createRecurring({
        name: 'Netflix', categoryId: 'subscriptions_streaming_services',
      })]);
      expect(covered.recurring.detectedGroupCount).toBe(0);
      expect(covered.recurring.totalMonthlyEquivalent).toBe(0);
    });

    it('reads the rule collection once per generation run', async () => {
      serveHistory([...monthOf(3), ...monthOf(4), ...monthOf(5)]);
      await service.generateClosedMonths(now);

      expect(firestoreService.setDocument.calls.count()).toBeGreaterThan(1);
      expect(recurringService.listAll).toHaveBeenCalledTimes(1);
    });

    it('reads them again for an explicit regeneration', async () => {
      serveHistory(monthOf(5));
      await service.regenerate('2026-05');
      expect(recurringService.listAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('regenerate', () => {
    beforeEach(() => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([
        stored('2026-05', {
          revision: 3,
          createdAt: Timestamp.fromDate(new Date(2026, 5, 2)),
        }),
      ])));
      serveHistory(monthOf(4, 6));
    });

    it('advances the revision, so a rewrite is recorded', async () => {
      await service.watch().toPromise();
      await service.regenerate('2026-05');

      const written = firestoreService.setDocument.calls.mostRecent()
        .args[1] as Record<string, unknown>;
      expect(written['revision']).toBe(4);
    });

    it('preserves the original createdAt', async () => {
      await service.watch().toPromise();
      await service.regenerate('2026-05');

      const written = firestoreService.setDocument.calls.mostRecent()
        .args[1] as Record<string, unknown>;
      expect((written['createdAt'] as Timestamp).toDate().getMonth()).toBe(5);
    });

    it('starts at revision 1 for a month never stored', async () => {
      await service.watch().toPromise();
      serveHistory(monthOf(3, 6));
      await service.regenerate('2026-04');

      const written = firestoreService.setDocument.calls.mostRecent()
        .args[1] as Record<string, unknown>;
      expect(written['revision']).toBe(1);
    });

    it('refuses a malformed month key', async () => {
      expect(await service.regenerate('2026-13')).toBeNull();
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('reads the month and the window from the server, never the listener', async () => {
      await service.watch().toPromise();
      await service.regenerate('2026-05');

      expect(transactionService.getTransactionsInRangeFromServer).toHaveBeenCalledTimes(2);
      expect(transactionService.getTransactionsInRange).not.toHaveBeenCalled();
    });
  });

  describe('restore', () => {
    it('writes the backup verbatim into a month that has none', async () => {
      const outcome = await service.restore(stored('2026-06', { revision: 2 }));

      expect(outcome).toBe('written');
      const [path, written] = firestoreService.setDocument.calls.mostRecent().args;
      expect(path).toBe('users/u1/insightSnapshots/2026-06');
      expect((written as Record<string, unknown>)['revision']).toBe(2);
      expect((written as Record<string, unknown>)['userId']).toBe('u1');
      expect('id' in (written as Record<string, unknown>)).toBeFalse();
    });

    it('leaves a month already at the backup revision alone', async () => {
      firestoreService.getDocument.and.resolveTo(stored('2026-06', { revision: 1 }));

      const outcome = await service.restore(stored('2026-06', { revision: 1 }));

      expect(outcome).toBe('alreadyCurrent');
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('yields to a month regenerated past the backup', async () => {
      firestoreService.getDocument.and.resolveTo(stored('2026-06', { revision: 5 }));

      const outcome = await service.restore(stored('2026-06', { revision: 2 }));

      expect(outcome).toBe('alreadyCurrent');
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });

    it('writes over an older stored month, keeping the createdAt already there', async () => {
      firestoreService.getDocument.and.resolveTo(stored('2026-06', {
        revision: 1,
        createdAt: Timestamp.fromDate(new Date(2026, 5, 2)),
      }));

      const outcome = await service.restore(stored('2026-06', {
        revision: 4,
        createdAt: Timestamp.fromDate(new Date(2026, 6, 20)),
      }));

      expect(outcome).toBe('written');
      const written = firestoreService.setDocument.calls.mostRecent()
        .args[1] as Record<string, unknown>;
      expect(written['revision']).toBe(4);
      expect((written['createdAt'] as Timestamp).toDate().getMonth()).toBe(5);
    });

    it('reads a missing revision as the first one rather than an unwritable zero', async () => {
      const old = stored('2026-06');
      delete (old as Partial<InsightSnapshot>).revision;

      expect(await service.restore(old)).toBe('written');
      const written = firestoreService.setDocument.calls.mostRecent()
        .args[1] as Record<string, unknown>;
      expect(written['revision']).toBe(1);
    });

    it('refuses to write without a signed-in account', async () => {
      userId.set(null);

      await expectAsync(service.restore(stored('2026-06'))).toBeRejected();
      expect(firestoreService.setDocument).not.toHaveBeenCalled();
    });
  });

  describe('staleness', () => {
    beforeEach(() => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([
        stored('2026-05', {
          fingerprint: {
            tx: 'stale:2', count: 2, timeZone: 'UTC', baseCurrency: 'USD',
          },
        }),
      ])));
    });

    it('reports null for a month with no snapshot', async () => {
      await service.watch().toPromise();
      expect(await service.staleness('2026-01')).toBeNull();
    });

    it('flags a month whose transactions changed', async () => {
      await service.watch().toPromise();
      serveHistory(monthOf(4, 6));
      const result = await service.staleness('2026-05');
      expect(result?.isStale).toBeTrue();
      expect(result?.reasons).toContain('transactionsChanged');
    });

    it('reads the month once from the cache, never the listener', async () => {
      await service.watch().toPromise();
      serveHistory(monthOf(4, 6));
      await service.staleness('2026-05');

      expect(transactionService.getTransactionsInRangeOnce).toHaveBeenCalledTimes(1);
      expect(transactionService.getTransactionsInRange).not.toHaveBeenCalled();
    });

    it('claims nothing when the month cannot be read', async () => {
      await service.watch().toPromise();
      transactionService.getTransactionsInRangeOnce.and.rejectWith(new Error('offline'));
      const result = await service.staleness('2026-05');
      expect(result?.isStale).toBeFalse();
      expect(result?.currentFingerprint).toBeNull();
    });
  });

  describe('deleteAll', () => {
    it('enumerates the collection rather than the in-memory signal', async () => {
      firestoreService.getCollection.and.returnValue(
        Promise.resolve([stored('2026-01'), stored('2026-02'), stored('2026-03')]));

      await service.deleteAll();

      expect(firestoreService.getCollection).toHaveBeenCalledWith('users/u1/insightSnapshots');
      expect(firestoreService.deleteDocument).toHaveBeenCalledTimes(3);
      expect(service.snapshots()).toEqual([]);
    });

    it('does nothing without a user', async () => {
      userId.set(null);
      await service.deleteAll();
      expect(firestoreService.deleteDocument).not.toHaveBeenCalled();
    });
  });

  describe('exportAll and nextDueMonth', () => {
    it('reads every snapshot once from the server for the backup', async () => {
      firestoreService.getCollectionFromServer.and.returnValue(
        Promise.resolve([stored('2026-01'), stored('2026-03')]));
      const rows = await service.exportAll();
      expect(rows.map(s => s.monthKey)).toEqual(['2026-03', '2026-01']);
      expect(firestoreService.getCollection).not.toHaveBeenCalled();
    });

    it('names the month that is due', async () => {
      expect(service.nextDueMonth(now)).toBe('2026-06');
    });

    it('names nothing once the closed month is stored', async () => {
      firestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stored('2026-06')])));
      await service.watch().toPromise();
      expect(service.nextDueMonth(now)).toBeNull();
    });
  });

  describe('a read held through a late stop', () => {
    it('keeps the snapshots, marks them stale and takes newer ones from a refresh', () => {
      const told = expectHeldUntilTheServerAnswers<InsightSnapshot, InsightSnapshot[]>({
        listener: firestoreService.subscribeToCollectionAnswers,
        read: () => service.watch(),
        first: [stored('2026-05')],
        newer: [stored('2026-06'), stored('2026-05')],
        owner: 'InsightSnapshot',
        words: 'snapshots',
        shown: () => service.snapshots(),
      });

      expect(told.map(rows => rows.map(row => row.monthKey))).withContext('what the page was told').toEqual([['2026-05'], ['2026-06', '2026-05']]);
      expect(service.snapshots().map(row => row.monthKey)).withContext('the signal after the refresh').toEqual(['2026-06', '2026-05']);
      expect(service.isLoading()).withContext('isLoading').toBeFalse();
    });

    for (const [account, opened] of [[null, []], ['u2', ['users/u2/insightSnapshots']]] as const) {
      it(`a refresh ${account ? 'opens the listener for the account signed in by then' : 'opens nothing once signed out, keeps the mark and says it failed'}`, () => {
        const warnings = quietConsole('warn', ['[InsightSnapshot]']);
        const stale = TestBed.inject(StaleReadsService);
        const first = failingListener([stored('2026-05')]);
        const second = failingListener<InsightSnapshot>();
        firestoreService.subscribeToCollectionAnswers.and.returnValues(first.answers, second.answers);
        const heard = { error: jasmine.createSpy('error'), complete: jasmine.createSpy('complete') };
        const subscription = service.watch().subscribe(heard);
        first.fail(Object.assign(new Error('Firestore unavailable'), { code: 'unavailable' }));
        expect(stale.stale()).withContext('marked after the stop').toBeTrue();

        userId.set(account);
        stale.refresh();

        expect(firestoreService.subscribeToCollectionAnswers.calls.allArgs().slice(1).map(args => args[0]))
          .withContext('the paths the refresh opened')
          .toEqual([...opened]);
        expect(stale.stale()).withContext('marked after the refresh').toBeTrue();
        expect(stale.refreshFailed()).withContext('refreshFailed').toBe(account === null);
        expect(stale.refreshing()).withContext('refreshing').toBe(account !== null);
        expect(heard.error).withContext('the error reached the subscriber').not.toHaveBeenCalled();
        expect(heard.complete).withContext('the stream completed').not.toHaveBeenCalled();
        expect(consoleLines(warnings, '[InsightSnapshot]').length).withContext('one warning, for the stop').toBe(1);

        subscription.unsubscribe();
        expectEveryHeldLineRead(warnings);
      });
    }
  });
});
