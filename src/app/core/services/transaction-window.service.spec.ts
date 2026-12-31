import { TestBed } from '@angular/core/testing';
import { Timestamp } from '@angular/fire/firestore';
import {
  BATCH_SIZE,
  INITIAL_BATCH,
  MAX_AUTO_PAGES,
  MAX_HELD,
  MAX_WINDOW,
  TransactionWindowService,
  WindowLoadError
} from './transaction-window.service';
import { FirestoreService, PageResult } from './firestore.service';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { TranslationService } from './translation.service';
import {
  MockAuthService,
  MockFirestoreService,
  consoleLines,
  createCategory,
  createTransaction,
  quietConsole
} from './testing';
import { Transaction, TransactionFilters } from '../../models';

const PATH = 'users/test-user-123/transactions';
const TRIM_THRESHOLD = MAX_WINDOW + BATCH_SIZE;

describe('TransactionWindowService', () => {
  let service: TransactionWindowService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;

  function seedTransactions(count: number): Transaction[] {
    const base = new Date(2026, 5, 30, 12).getTime();
    const transactions = Array.from({ length: count }, (_, i) =>
      createTransaction({
        id: `txn-${String(i).padStart(4, '0')}`,
        date: Timestamp.fromMillis(base - i * 60 * 60 * 1000),
        amount: 10 + i,
        description: `row ${i}`
      })
    );
    mockFirestore.setMockCollection(PATH, transactions);
    return transactions;
  }

  const TRANSLATIONS: Record<string, string> = {
    'categoryNames.coffee': 'Coffee & Tea',
    'categoryNames.transport': 'Transportation'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TransactionWindowService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: TranslationService, useValue: { t: (key: string) => TRANSLATIONS[key] ?? key } }
      ]
    });
    service = TestBed.inject(TransactionWindowService);
    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockAuth.setAuthenticated(true);
    service.retryBaseDelayMs = 0;
  });

  describe('reset', () => {
    it('loads the initial batch and marks the start reached', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      expect(service.window().length).toBe(INITIAL_BATCH);
      expect(service.window()[0].id).toBe(seeded[0].id);
      expect(service.reachedStart()).toBeTrue();
      expect(service.reachedEnd()).toBeFalse();
      expect(service.isInitialLoading()).toBeFalse();
      expect(service.resetSeq()).toBe(1);

      await Promise.resolve();
      expect(service.totalCount()).toBe(300);
    });

    it('marks the end reached when the collection is smaller than a batch', async () => {
      seedTransactions(30);
      await service.reset();

      expect(service.window().length).toBe(30);
      expect(service.reachedEnd()).toBeTrue();
      expect(service.reachedStart()).toBeTrue();
    });

    it('does nothing when unauthenticated', async () => {
      mockAuth.setAuthenticated(false);
      seedTransactions(10);
      await service.reset();
      expect(service.window().length).toBe(0);
    });
  });

  describe('fetchNext / trim hysteresis', () => {
    it('appends batches and trims the head only past the overflow threshold', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      expect(await service.fetchNext()).toBe(BATCH_SIZE);
      expect(service.window().length).toBe(75);
      expect(service.reachedStart()).toBeTrue();

      expect(await service.fetchNext()).toBe(BATCH_SIZE);
      expect(service.window().length).toBe(MAX_WINDOW);
      expect(service.reachedStart()).toBeTrue();

      expect(await service.fetchNext()).toBe(BATCH_SIZE);
      expect(service.window().length).toBe(MAX_WINDOW);
      expect(service.reachedStart()).toBeFalse();
      expect(service.window()[0].id).toBe(seeded[BATCH_SIZE].id);
      expect(service.window()[MAX_WINDOW - 1].id).toBe(seeded[TRIM_THRESHOLD - 1].id);
    });

    it('detects the end on a short page and stops querying afterwards', async () => {
      seedTransactions(60);
      await service.reset();

      expect(await service.fetchNext()).toBe(10);
      expect(service.reachedEnd()).toBeTrue();

      const calls = mockFirestore.getPageSpy.calls.length;
      expect(await service.fetchNext()).toBe(0);
      expect(mockFirestore.getPageSpy.calls.length).toBe(calls);
    });

    it('issues a single query for concurrent calls', async () => {
      seedTransactions(300);
      await service.reset();

      let release!: (value: PageResult<Transaction>) => void;
      const gate = new Promise<PageResult<Transaction>>(resolve => (release = resolve));
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      spyOn(mockFirestore, 'getPage').and.returnValue(gate as never);

      const first = service.fetchNext();
      const second = service.fetchNext();
      release((await realGetPage(PATH, {
        orderBy: [{ field: 'date', direction: 'desc' }],
        startAfterDoc: { id: 'txn-0049' },
        limit: BATCH_SIZE
      })) as unknown as PageResult<Transaction>);

      expect(await second).toBe(0);
      expect(await first).toBe(BATCH_SIZE);
      expect(mockFirestore.getPage).toHaveBeenCalledTimes(1);
    });
  });

  describe('fetchPrev', () => {
    async function scrollPastTrim(): Promise<Transaction[]> {
      const seeded = seedTransactions(300);
      await service.reset();
      await service.fetchNext();
      await service.fetchNext();
      await service.fetchNext();
      return seeded;
    }

    it('prepends a batch and trims the tail past the overflow threshold', async () => {
      const seeded = await scrollPastTrim();

      expect(await service.fetchPrev()).toBe(BATCH_SIZE);
      expect(service.window().length).toBe(MAX_WINDOW);
      expect(service.window()[0].id).toBe(seeded[0].id);
      expect(service.window()[MAX_WINDOW - 1].id).toBe(seeded[MAX_WINDOW - 1].id);
      expect(service.reachedEnd()).toBeFalse();
    });

    it('marks the start reached on an empty page', async () => {
      await scrollPastTrim();
      await service.fetchPrev();

      expect(await service.fetchPrev()).toBe(0);
      expect(service.reachedStart()).toBeTrue();
    });

    it('is a no-op while the start is already reached', async () => {
      seedTransactions(300);
      await service.reset();

      const calls = mockFirestore.getPageSpy.calls.length;
      expect(await service.fetchPrev()).toBe(0);
      expect(mockFirestore.getPageSpy.calls.length).toBe(calls);
    });
  });

  describe('failure fallback', () => {
    it('retries a failing page fetch before surfacing an error', async () => {
      seedTransactions(300);
      await service.reset();

      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      let attempts = 0;
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) => {
        attempts++;
        if (attempts < 3) return Promise.reject(new Error('offline'));
        return realGetPage(path, options);
      }) as never);

      expect(await service.fetchNext()).toBe(BATCH_SIZE);
      expect(attempts).toBe(3);
      expect(service.loadError()).toBeNull();
    });

    it('surfaces a missing-index error immediately, with no retries', async () => {
      seedTransactions(300);
      await service.reset();

      let attempts = 0;
      spyOn(mockFirestore, 'getPage').and.callFake((() => {
        attempts++;
        return Promise.reject(
          Object.assign(new Error('The query requires an index.'), { code: 'failed-precondition' })
        );
      }) as never);

      expect(await service.fetchNext()).toBe(0);
      expect(attempts).toBe(1);
      expect(service.loadError()).toBe('next');
    });

    it('sets loadError without touching the window when all attempts fail, and retry() recovers', async () => {
      seedTransactions(300);
      await service.reset();
      const before = service.window();

      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const spy = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('offline'));

      expect(await service.fetchNext()).toBe(0);
      expect(service.loadError()).toBe('next');
      expect(service.window()).toBe(before);
      expect(service.reachedEnd()).toBeFalse();

      spy.and.callFake(realGetPage as never);
      await service.retry();
      expect(service.loadError()).toBeNull();
      expect(service.window().length).toBe(75);
    });

    it('clears the error and marks the edge as loading within the press, before the page it retries answers, which the list follows its Retry by', async () => {
      seedTransactions(300);
      await service.reset();
      const before = service.window();
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const spy = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('offline'));
      expect(await service.fetchNext()).toBe(0);
      expect([service.loadError(), service.fetchingEdge()]).withContext('the failed edge, at rest').toEqual(['next', null]);
      spy.and.callFake(realGetPage as never);

      const retried = service.retry();

      expect([service.loadError(), service.fetchingEdge()]).withContext('within the press').toEqual([null, 'next']);
      expect(service.window()).withContext('the window, within the press').toBe(before);

      await retried;
      expect([service.loadError(), service.fetchingEdge()]).withContext('once the page answered').toEqual([null, null]);
      expect(service.window().length).toBe(75);
    });

    it('clears an initial error within the press and counts the reset only once its page has landed, which the list waits on', async () => {
      seedTransactions(300);
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const spy = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('offline'));
      spyOn(console, 'error');
      await service.reset();
      expect(service.loadError()).toBe('initial');
      const pressedAt = service.resetSeq();
      spy.and.callFake(realGetPage as never);

      const retried = service.retry();

      expect(service.loadError()).withContext('within the press').toBeNull();
      expect(service.resetSeq()).withContext('resets counted, within the press').toBe(pressedAt);

      await retried;
      expect(service.resetSeq()).withContext('resets counted, once the page landed').toBe(pressedAt + 1);
      expect(service.window().length).toBe(INITIAL_BATCH);
    });

    it('re-runs the initial load when retrying an initial error', async () => {
      seedTransactions(300);
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const spy = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('offline'));

      await service.reset();
      expect(service.loadError()).toBe('initial');
      expect(service.window().length).toBe(0);

      spy.and.callFake(realGetPage as never);
      await service.retry();
      expect(service.loadError()).toBeNull();
      expect(service.window().length).toBe(INITIAL_BATCH);
    });
  });

  describe('refresh', () => {
    it('reloads from the top while the start is reached', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      const added = createTransaction({
        id: 'txn-new',
        date: Timestamp.fromMillis(seeded[0].date.toMillis() + 1000)
      });
      mockFirestore.setMockCollection(PATH, [added, ...seeded]);

      await service.refresh();
      expect(service.window()[0].id).toBe('txn-new');
      expect(service.window().length).toBe(INITIAL_BATCH);
      expect(service.reachedStart()).toBeTrue();
    });

    it('re-anchors on the first row date after the start was trimmed away', async () => {
      const seeded = seedTransactions(300);
      await service.reset();
      await service.fetchNext();
      await service.fetchNext();
      await service.fetchNext();

      const remaining = seeded.filter(t => t.id !== seeded[30].id);
      mockFirestore.setMockCollection(PATH, remaining);

      await service.refresh();
      expect(service.window()[0].id).toBe(seeded[25].id);
      expect(service.window().some(t => t.id === seeded[30].id)).toBeFalse();
      expect(service.window().length).toBe(MAX_WINDOW);
      expect(service.reachedStart()).toBeFalse();
    });
  });

  describe('the server count', () => {
    /** Holds every page read until the spec lets them go; the count is not held. */
    function holdPages(): () => void {
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      let release!: () => void;
      const gate = new Promise<void>(resolve => (release = resolve));
      spyOn(mockFirestore, 'getPage').and.callFake((async (path: string, options: never) => {
        await gate;
        return realGetPage(path, options);
      }) as never);
      return release;
    }

    const nextTask = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

    /** The line a reset logs when its first page fails. */
    const PAGE_FAILED = '[TransactionWindow] Initial page failed:';

    /** What a page read answers when the query lacks its composite index; it is never retried. */
    const missingIndex = (): Error =>
      Object.assign(new Error('The query requires an index.'), { code: 'failed-precondition' });

    it('lands with the page it was read beside on a refresh, not as soon as it is read', async () => {
      const seeded = seedTransactions(300);
      await service.reset();
      expect(service.totalCount()).toBe(300);

      mockFirestore.setMockCollection(PATH, seeded.filter(row => row.id !== seeded[3].id));
      const release = holdPages();
      const refreshed = service.refresh();
      await nextTask();

      expect(mockFirestore.countDocumentsSpy.calls.length).withContext('the count, read').toBe(2);
      expect(service.totalCount()).withContext('while its page is out').toBe(300);
      expect(service.window().map(row => row.id)).toContain(seeded[3].id);

      release();
      await refreshed;
      expect(service.totalCount()).toBe(299);
      expect(service.window().map(row => row.id)).not.toContain(seeded[3].id);
    });

    it('lands with the pages it was read beside on a jump', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      mockFirestore.setMockCollection(PATH, seeded.slice(1));
      const release = holdPages();
      const jumped = service.jumpTo(seeded[200].date);
      await nextTask();
      expect(service.totalCount()).withContext('while its pages are out').toBe(300);

      release();
      await jumped;
      expect(service.totalCount()).toBe(299);
    });

    it('lands with the first page of a reset', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      mockFirestore.setMockCollection(PATH, seeded.slice(0, 280));
      const release = holdPages();
      const reset = service.reset({}, 'asc');
      await nextTask();
      expect(service.totalCount()).withContext('while the first page is out').toBe(300);

      release();
      await reset;
      expect(service.totalCount()).toBe(280);
      expect(service.resetSeq()).toBe(2);
    });

    it('stays the count of the window it was read beside when the refreshed page fails', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      mockFirestore.setMockCollection(PATH, seeded.slice(1));
      spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('offline'));
      await service.refresh();

      expect(service.loadError()).toBe('initial');
      expect(service.window()[0].id).toBe(seeded[0].id);
      expect(service.totalCount()).withContext('a count read beside a page that never came').toBe(300);
    });

    it('takes its own count when the first page of a reset fails', async () => {
      const seeded = seedTransactions(300);
      await service.reset();
      expect(service.totalCount()).toBe(300);

      mockFirestore.setMockCollection(PATH, seeded.slice(0, 280));
      const logged = quietConsole('error', [PAGE_FAILED]);
      const failure = missingIndex();
      spyOn(mockFirestore, 'getPage').and.rejectWith(failure);
      const filters: TransactionFilters = { type: 'expense' };
      await service.reset(filters);

      expect(service.loadError()).toBe('initial');
      expect(service.window()[0].id).withContext('the window of the filters before, kept').toBe(seeded[0].id);
      expect(service.totalCount()).withContext('the count of the filters whose page failed').toBe(280);
      expect(service.countBasis()?.filters).withContext('the filters whose page failed').toBe(filters);
      expect(service.countBasis()?.seq).withContext('the read of the failed reset').toBe(2);
      expect(consoleLines(logged, PAGE_FAILED)).withContext('the failure, logged').toEqual([[PAGE_FAILED, failure]]);
    });

    it('raises the error of a reset whose page failed in the same step as its count', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      mockFirestore.setMockCollection(PATH, seeded.slice(0, 280));
      const logged = quietConsole('error', [PAGE_FAILED]);
      const realCount = mockFirestore.countDocuments.bind(mockFirestore);
      let release!: () => void;
      const gate = new Promise<void>(resolve => (release = resolve));
      spyOn(mockFirestore, 'countDocuments').and.callFake((async (path: string, options: never) => {
        const total = await realCount(path, options);
        await gate;
        return total;
      }) as never);
      const failure = missingIndex();
      spyOn(mockFirestore, 'getPage').and.rejectWith(failure);
      const seen: [number | null, number | undefined, WindowLoadError | null][] = [];
      const seeAfterThisStep = (): unknown =>
        Promise.resolve().then(() => seen.push([service.totalCount(), service.countBasis()?.seq, service.loadError()]));
      const raise = service.loadError.set.bind(service.loadError);
      spyOn(service.loadError, 'set').and.callFake(value => {
        raise(value);
        if (value === 'initial') seeAfterThisStep();
      });
      const setBasis = service.countBasis.set.bind(service.countBasis);
      spyOn(service.countBasis, 'set').and.callFake(value => {
        setBasis(value);
        seeAfterThisStep();
      });

      const reset = service.reset({ type: 'expense' });
      await nextTask();
      expect(consoleLines(logged, PAGE_FAILED)).withContext('the failure, logged at once').toEqual([[PAGE_FAILED, failure]]);
      expect(service.loadError()).withContext('the error, while the count is out').toBeNull();
      expect(service.totalCount()).withContext('the count, while it is out').toBe(300);

      release();
      await reset;
      expect(service.loadError()).toBe('initial');
      expect(service.totalCount()).toBe(280);
      expect(seen)
        .withContext('the count, its basis and the error, as the step after the basis and after the error each finds them')
        .toEqual([[280, 2, 'initial'], [280, 2, 'initial']]);
    });

    it('settles a reset whose page and count both fail, with no total and the basis of its own read', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      const logged = quietConsole('error', [PAGE_FAILED]);
      const failure = missingIndex();
      spyOn(mockFirestore, 'getPage').and.rejectWith(failure);
      spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));
      const filters: TransactionFilters = { type: 'expense' };

      await expectAsync(service.reset(filters)).withContext('the reset, with no second failure').toBeResolved();
      expect(service.loadError()).toBe('initial');
      expect(service.totalCount()).withContext('no exact total').toBeNull();
      expect(service.countBasis()?.filters).toBe(filters);
      expect(service.countBasis()?.seq).toBe(2);
      expect(service.window()[0].id).withContext('the window of the filters before, kept').toBe(seeded[0].id);
      expect(consoleLines(logged, PAGE_FAILED)).withContext('one failure, logged').toEqual([[PAGE_FAILED, failure]]);
    });

    it('keeps the count of a newer reset when the page of an older one fails after it', async () => {
      const seeded = seedTransactions(300);
      const logged = quietConsole('error', [PAGE_FAILED]);
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const failure = missingIndex();
      let fail!: () => void;
      const failing = new Promise<never>((_, reject) => (fail = () => reject(failure)));
      let pages = 0;
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) =>
        ++pages === 1 ? failing : realGetPage(path, options)) as never);
      const older: TransactionFilters = { type: 'expense' };
      const newer: TransactionFilters = { type: 'income' };

      const superseded = service.reset(older);
      mockFirestore.setMockCollection(PATH, seeded.slice(0, 280));
      await service.reset(newer);
      expect(service.totalCount()).withContext('the newer reset').toBe(280);

      fail();
      await superseded;
      expect(consoleLines(logged, PAGE_FAILED)).withContext('the older page, failed').toEqual([[PAGE_FAILED, failure]]);
      expect(service.totalCount()).withContext('after the older page failed').toBe(280);
      expect(service.countBasis()?.filters).toBe(newer);
      expect(service.countBasis()?.seq).toBe(2);
      expect(service.loadError()).withContext('no error from a reset the newer one replaced').toBeNull();
      expect(service.window().length).toBe(INITIAL_BATCH);
    });

    it('names the filters and the read its count came from, and no scroll page moves it', async () => {
      const seeded = seedTransactions(300);
      const filters: TransactionFilters = { type: 'expense' };
      expect(service.countBasis()).withContext('before any count is read').toBeNull();
      expect(service.countReadsStarted()).withContext('count reads started, before any').toBe(0);

      await service.reset(filters);
      const basis = service.countBasis();
      expect(basis?.filters).withContext('the filters the count was read under').toBe(filters);
      expect(basis?.seq).withContext('the read the count came from').toBe(1);
      expect(service.countReadsStarted()).withContext('count reads started, after the reset').toBe(1);

      await service.fetchNext();
      await service.fetchNext();
      await service.fetchNext();
      await service.fetchPrev();
      expect(service.window()[0].id).withContext('the window, scrolled down and back').toBe(seeded[0].id);
      expect(service.window().length).toBe(MAX_WINDOW);

      expect(service.countBasis()).withContext('the basis, after four scroll pages').toBe(basis);
      expect(service.countReadsStarted()).withContext('count reads started, after four scroll pages').toBe(1);
      expect(mockFirestore.countDocumentsSpy.calls.length).withContext('counts read').toBe(1);
      expect(service.totalCount()).toBe(300);
    });

    it('moves the basis to the read of a refresh only with the page read beside it', async () => {
      const seeded = seedTransactions(300);
      const filters: TransactionFilters = { type: 'expense' };
      await service.reset(filters);
      const before = service.countBasis();

      mockFirestore.setMockCollection(PATH, seeded.filter(row => row.id !== seeded[3].id));
      const release = holdPages();
      const refreshed = service.refresh();
      await nextTask();
      expect(service.countReadsStarted()).withContext('count reads started, the refresh included').toBe(2);
      expect(service.countBasis()).withContext('the basis, while the page of the refresh is out').toBe(before);

      release();
      await refreshed;
      expect(service.countBasis()?.seq).withContext('the read of the refresh').toBe(2);
      expect(service.countBasis()?.filters).withContext('the filters the reset set').toBe(filters);
      expect(service.totalCount()).toBe(299);
    });

    it('moves the basis with the count on a jump, whether or not the jump finds its date', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      await service.jumpTo(seeded[200].date);
      expect(service.window().map(row => row.id)).toContain(seeded[200].id);
      expect(service.countBasis()?.seq).withContext('a jump that found its date').toBe(2);

      await service.jumpTo(Timestamp.fromMillis(0));
      expect(service.window()[0].id).withContext('a jump that found nothing, from the top').toBe(seeded[0].id);
      expect(service.countBasis()?.seq).withContext('a jump that found nothing').toBe(3);
    });

    it('names the basis of a count read that failed, with no total', async () => {
      seedTransactions(300);
      const filters: TransactionFilters = { type: 'expense' };
      spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));

      await service.reset(filters);

      expect(service.window().length).toBe(INITIAL_BATCH);
      expect(service.totalCount()).withContext('no exact total').toBeNull();
      expect(service.countBasis()?.seq).withContext('the read that failed').toBe(1);
      expect(service.countBasis()?.filters).toBe(filters);
    });

    it('keeps the basis of a newer reset when an older read lands after it', async () => {
      seedTransactions(300);
      const realCount = mockFirestore.countDocuments.bind(mockFirestore);
      let release!: () => void;
      const gate = new Promise<void>(resolve => (release = resolve));
      let reads = 0;
      spyOn(mockFirestore, 'countDocuments').and.callFake((async (path: string, options: never) => {
        const first = ++reads === 1;
        const total = await realCount(path, options);
        if (first) await gate;
        return total;
      }) as never);
      const older: TransactionFilters = { type: 'expense' };
      const newer: TransactionFilters = { type: 'income' };

      const superseded = service.reset(older);
      await service.reset(newer);
      expect(service.countBasis()?.filters).withContext('the newer reset').toBe(newer);
      expect(service.countBasis()?.seq).toBe(2);

      release();
      await superseded;
      expect(service.countBasis()?.filters).withContext('after the older read landed').toBe(newer);
      expect(service.countBasis()?.seq).withContext('the read of the newer reset').toBe(2);
      expect(service.countReadsStarted()).toBe(2);
    });
  });

  describe('jumpTo', () => {
    it('re-seeds the window around an out-of-range date with context above', async () => {
      const seeded = seedTransactions(300);
      await service.reset();

      const target = seeded[200];
      await service.jumpTo(target.date);

      const ids = service.window().map(t => t.id);
      expect(ids).toContain(target.id);
      expect(ids[0]).toBe(seeded[200 - BATCH_SIZE].id);
      expect(ids[BATCH_SIZE]).toBe(target.id);
      expect(service.reachedStart()).toBeFalse();
      expect(service.reachedEnd()).toBeFalse();
    });

    it('falls back to a top-of-list load when the date matches nothing', async () => {
      seedTransactions(40);
      await service.reset();

      await service.jumpTo(Timestamp.fromMillis(0));
      expect(service.window().length).toBe(40);
      expect(service.reachedStart()).toBeTrue();
      expect(service.reachedEnd()).toBeTrue();
    });
  });

  describe('the first-load state under a read that overtakes the first reset (#678)', () => {
    /** The first reset, its page held: `land` lets it answer, after whatever overtook it. */
    function firstResetHeld(): { first: Promise<void>; land: () => void } {
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      let land!: () => void;
      const gate = new Promise<void>(resolve => (land = resolve));
      let pages = 0;
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) =>
        ++pages === 1 ? gate.then(() => realGetPage(path, options)) : realGetPage(path, options)) as never);
      return { first: service.reset(), land };
    }

    for (const [name, overtake] of [
      ['a jump', (target: Transaction) => service.jumpTo(target.date)],
      ['a refresh', () => service.refresh()],
    ] as [string, (target: Transaction) => Promise<void>][]) {
      it(`is lowered by ${name} that lands while the first reset is still out`, async () => {
        const seeded = seedTransactions(300);
        const { first, land } = firstResetHeld();
        expect(service.isInitialLoading()).withContext('before any read lands').toBeTrue();

        await overtake(seeded[200]);

        expect(service.window().length).withContext('rows the overtaking read drew').toBeGreaterThan(0);
        expect(service.isInitialLoading()).withContext('once the overtaking read has landed').toBeFalse();

        land();
        await first;
        expect(service.isInitialLoading()).withContext('after the superseded reset answered').toBeFalse();
      });

      it(`is lowered by ${name} that fails while the first reset is still out, so the error is drawn and no spinner`, async () => {
        const seeded = seedTransactions(300);
        const { first, land } = firstResetHeld();
        (mockFirestore.getPage as jasmine.Spy).and.callFake((() =>
          Promise.reject(Object.assign(new Error('index'), { code: 'failed-precondition' }))) as never);

        await overtake(seeded[200]);

        expect(service.loadError()).toBe('initial');
        expect(service.isInitialLoading()).toBeFalse();
        land();
        await first.catch(() => undefined);
      });
    }

    it('is left up by a jump that a newer reset replaced before it landed', async () => {
      const seeded = seedTransactions(300);
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      let land!: () => void;
      const gate = new Promise<void>(resolve => (land = resolve));
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) =>
        gate.then(() => realGetPage(path, options))) as never);

      const jump = service.jumpTo(seeded[200].date);
      const newest = service.reset();
      await Promise.resolve();
      expect(service.isInitialLoading()).withContext('while the newest read is out').toBeTrue();

      land();
      await jump;
      await newest;
      expect(service.isInitialLoading()).toBeFalse();
    });
  });

  describe('settled, which a caller waits on before it reads the window (#678)', () => {
    /** Every page read held until `land` is called. */
    function pagesHeld(): () => void {
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      let land!: () => void;
      const gate = new Promise<void>(resolve => (land = resolve));
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) =>
        gate.then(() => realGetPage(path, options))) as never);
      return land;
    }

    /** Whether `wait` has resolved, read after the microtasks queued so far have run. */
    async function resolved(wait: Promise<void>): Promise<boolean> {
      let done = false;
      void wait.then(() => (done = true));
      for (let turn = 0; turn < 20; turn++) await Promise.resolve();
      return done;
    }

    it('resolves at once with no read out', async () => {
      seedTransactions(10);
      await service.reset();

      expect(await resolved(service.settled())).toBeTrue();
    });

    for (const [name, start] of [
      ['a reset', () => service.reset()],
      ['a refresh', () => service.refresh()],
      ['a jump', () => service.jumpTo(Timestamp.fromMillis(new Date(2026, 5, 20).getTime()))],
    ] as [string, () => Promise<void>][]) {
      it(`waits for ${name} that is out, and resolves once it has drawn its rows`, async () => {
        seedTransactions(300);
        const land = pagesHeld();
        const read = start();

        const wait = service.settled();
        expect(await resolved(wait)).withContext('while the read is out').toBeFalse();
        expect(service.window().length).toBe(0);

        land();
        await wait;
        expect(service.window().length).withContext('rows drawn by the time it resolves').toBeGreaterThan(0);
        await read;
      });
    }

    it('waits on for a read that replaced the one it began on', async () => {
      const seeded = seedTransactions(300);
      const realGetPage = mockFirestore.getPage.bind(mockFirestore);
      const lands: (() => void)[] = [];
      spyOn(mockFirestore, 'getPage').and.callFake(((path: string, options: never) =>
        new Promise<void>(resolve => lands.push(resolve)).then(() => realGetPage(path, options))) as never);
      const first = service.refresh();
      const wait = service.settled();
      const second = service.jumpTo(seeded[200].date);

      lands[0]();
      await first;
      expect(await resolved(wait)).withContext('once the replaced read has ended, the newer still out').toBeFalse();

      while (!(await resolved(wait))) lands.splice(1).forEach(land => land());
      await second;
      expect(service.window().map(row => row.id)).withContext('the newer read, drawn').toContain(seeded[200].id);
    });

    it('resolves after a read that failed', async () => {
      seedTransactions(10);
      spyOn(mockFirestore, 'getPage').and.rejectWith(Object.assign(new Error('index'), { code: 'failed-precondition' }));
      const read = service.refresh();

      await service.settled();

      expect(service.loadError()).toBe('initial');
      await read;
    });
  });

  describe('isInLoadedRange', () => {
    it('classifies dates against the loaded range and reached edges', async () => {
      const seeded = seedTransactions(300);
      await service.reset();
      await service.fetchNext();
      await service.fetchNext();
      await service.fetchNext();

      const inside = seeded[60].date;
      const newerThanWindow = seeded[0].date;
      const olderThanWindow = seeded[200].date;

      expect(service.isInLoadedRange(inside)).toBeTrue();
      expect(service.isInLoadedRange(newerThanWindow)).toBeFalse();
      expect(service.isInLoadedRange(olderThanWindow)).toBeFalse();
    });

    it('treats a reached boundary as in range', async () => {
      const seeded = seedTransactions(60);
      await service.reset();

      const newer = Timestamp.fromMillis(seeded[0].date.toMillis() + 5000);
      expect(service.isInLoadedRange(newer)).toBeTrue();

      await service.fetchNext();
      const older = Timestamp.fromMillis(seeded[59].date.toMillis() - 5000);
      expect(service.isInLoadedRange(older)).toBeTrue();
    });
  });

  describe('search by category and location name', () => {
    function seedSearchRows(): void {
      const base = new Date(2026, 5, 30, 12).getTime();
      mockFirestore.setMockCollection(PATH, [
        createTransaction({
          id: 'txn-espresso',
          date: Timestamp.fromMillis(base),
          description: 'Morning espresso',
          categoryId: 'cat-coffee'
        }),
        createTransaction({
          id: 'txn-bus',
          date: Timestamp.fromMillis(base - 1000),
          description: 'Bus ticket',
          categoryId: 'cat-transport'
        }),
        createTransaction({
          id: 'txn-market',
          date: Timestamp.fromMillis(base - 2000),
          description: 'Fruit',
          categoryId: 'cat-transport',
          location: { name: 'Aoyama Market' }
        })
      ]);
    }

    function seedCategories(): void {
      TestBed.inject(CategoryService).categories.set([
        createCategory({ id: 'cat-coffee', name: 'categoryNames.coffee' }),
        createCategory({ id: 'cat-transport', name: 'categoryNames.transport' })
      ]);
    }

    it('matches rows whose translated category name contains the query', async () => {
      seedSearchRows();
      seedCategories();
      await service.reset({ searchQuery: 'coffee' });

      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);
    });

    it('matches rows by location name', async () => {
      seedSearchRows();
      seedCategories();
      await service.reset({ searchQuery: 'aoyama' });

      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-market']);
    });

    it('re-evaluates the visible window when categories load after reset', async () => {
      seedSearchRows();
      await service.reset({ searchQuery: 'coffee' });
      expect(service.visibleWindow()).toEqual([]);

      seedCategories();
      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);
    });
  });

  describe('visibleWindow', () => {
    it('applies client-only filters to the view but keeps raw rows for paging', async () => {
      seedTransactions(300);
      await service.reset({ minAmount: 30 });

      expect(service.window().length).toBe(INITIAL_BATCH);
      expect(service.visibleWindow().length).toBe(30);
      expect(service.visibleWindow().every(t => t.amount >= 30)).toBeTrue();

      expect(await service.fetchNext()).toBe(BATCH_SIZE);
      expect(service.visibleWindow().length).toBe(55);
    });
  });

  describe('the cap under a client-only filter, counted in the rows the list shows', () => {
    /** `count` rows, newest first, the ones at `named` called Grocery run. */
    function seedWithMatchesAt(count: number, named: number[]): Transaction[] {
      const seeded = seedTransactions(count).map((row, i) =>
        named.includes(i) ? { ...row, description: 'Grocery run' } : row
      );
      mockFirestore.setMockCollection(PATH, seeded);
      return seeded;
    }

    it('drops no row while a search shows fewer than the cap: 147 rows paged to their end are all held, and the six that match all shown', async () => {
      const named = [0, 10, 20, 130, 135, 140];
      const seeded = seedWithMatchesAt(147, named);
      await service.reset({ searchQuery: 'Grocery run' });

      while (!service.reachedEnd()) await service.fetchNext();

      expect(service.visibleWindow().map(row => row.id))
        .withContext('the rows the list shows')
        .toEqual(named.map(i => seeded[i].id));
      expect(service.window().length).withContext('the rows held').toBe(147);
      expect(service.reachedStart()).withContext('the window still starts at the newest row').toBeTrue();
      expect(await service.fetchPrev()).withContext('rows a page above would add').toBe(0);
    });

    it('drops from the head once the shown rows pass the cap by a batch, beside the first shown row it keeps', async () => {
      const even = Array.from({ length: 200 }, (_, i) => i * 2);
      const seeded = seedWithMatchesAt(400, even);
      await service.reset({ searchQuery: 'Grocery run' });

      while (service.reachedStart()) await service.fetchNext();

      const shown = service.visibleWindow();
      expect(shown.length).withContext('the rows the list shows').toBe(MAX_WINDOW);
      expect(shown[0].id).withContext('the first shown row, a batch of matches on').toBe(seeded[BATCH_SIZE * 2].id);
      expect(service.window()[0].id).withContext('the first row held is the first shown').toBe(shown[0].id);
      expect(service.window().length).withContext('the rows held, every one between two shown').toBe(MAX_WINDOW * 2);

      expect(await service.fetchPrev()).withContext('the page above the first shown row').toBe(BATCH_SIZE);
      expect(service.window()[0].id).toBe(seeded[BATCH_SIZE].id);
    });

    it('drops from the tail on the way back up, beside the last shown row it keeps', async () => {
      const even = Array.from({ length: 200 }, (_, i) => i * 2);
      const seeded = seedWithMatchesAt(400, even);
      await service.reset({ searchQuery: 'Grocery run' });
      while (service.reachedStart()) await service.fetchNext();
      const lastHeld = service.window().at(-1)!.id;

      while (service.window().at(-1)!.id === lastHeld) await service.fetchPrev();

      const shown = service.visibleWindow();
      expect(shown.length).withContext('the rows the list shows').toBe(MAX_WINDOW);
      expect(service.window().at(-1)!.id).withContext('the last row held is the last shown').toBe(shown.at(-1)!.id);
      expect(service.reachedEnd()).withContext('rows are owed below again').toBeFalse();
      expect(service.window()[0].id).withContext('the first row held').toBe(seeded[0].id);
    });

    it('re-reads a window not at its start by the rows it shows: a refresh keeps the cap of them', async () => {
      const even = Array.from({ length: 200 }, (_, i) => i * 2);
      seedWithMatchesAt(400, even);
      await service.reset({ searchQuery: 'Grocery run' });
      while (service.reachedStart()) await service.fetchNext();
      const first = service.window()[0].id;

      await service.refresh();

      expect(service.window()[0].id).withContext('the first row held').toBe(first);
      expect(service.visibleWindow().length).withContext('the rows the list shows').toBe(MAX_WINDOW);
      expect(service.reachedEnd()).toBeFalse();
    });

    it('holds no more rows after a refresh than before it, where the window is not at its start and the search shows few: five refreshes leave it as long as it was', async () => {
      const seeded = seedWithMatchesAt(400, [190, 210, 230]);
      await service.reset({ searchQuery: 'Grocery run' });
      await service.jumpTo(seeded[200].date);
      const held = service.window().length;
      const first = service.window()[0].id;
      expect(service.reachedStart()).withContext('the window starts below the newest row').toBeFalse();

      const lengths: number[] = [];
      for (let refreshes = 0; refreshes < 5; refreshes++) {
        await service.refresh();
        lengths.push(service.window().length);
      }

      expect(lengths).withContext('the rows held after each refresh').toEqual([held, held, held, held, held]);
      expect(service.window()[0].id).withContext('the first row held').toBe(first);
      expect(service.reachedEnd()).withContext('rows are owed below').toBeFalse();
    });

    it('keeps a row added inside a window that has reached the end: the refresh that reads it cuts nothing', async () => {
      const seeded = seedWithMatchesAt(120, [100, 110]);
      await service.reset({ searchQuery: 'Grocery run' });
      await service.jumpTo(seeded[90].date);
      expect([service.reachedStart(), service.reachedEnd()]).withContext('below the start, at the end').toEqual([false, true]);
      const held = service.window().length;
      const added = createTransaction({
        id: 'txn-added',
        date: Timestamp.fromMillis(seeded[105].date.toMillis() + 1000),
        description: 'Grocery run'
      });
      mockFirestore.setMockCollection(PATH, [...seeded.slice(0, 105), added, ...seeded.slice(105)]);

      await service.refresh();

      expect(service.window().length).withContext('the rows held').toBe(held + 1);
      expect(service.visibleWindow().map(row => row.id)).toContain('txn-added');
      expect(service.reachedEnd()).toBeTrue();
    });
  });

  describe('how far a search reads by itself, and how much it holds', () => {
    const NOTHING = { searchQuery: 'No such words' };
    const FIRST_STOP = INITIAL_BATCH + MAX_AUTO_PAGES * BATCH_SIZE;

    /** Reads down while the search may, as the list does with nothing on screen, and says how many pages that was. */
    async function readDown(): Promise<number> {
      let pages = 0;
      while (!service.reachedEnd() && service.mayRead('next')) {
        await service.fetchNext();
        pages++;
      }
      return pages;
    }

    it('stops after ten pages and says how far it read: the newest row and the row 300 down', async () => {
      const seeded = seedTransactions(400);
      await service.reset(NOTHING);
      expect(service.searchReach()).withContext('before the tenth page').toBeNull();

      expect(await readDown()).withContext('pages after the first').toBe(MAX_AUTO_PAGES);

      expect(service.window().length).withContext('rows held').toBe(FIRST_STOP);
      expect(service.searchReach()).toEqual({
        first: seeded[0].date,
        last: seeded[FIRST_STOP - 1].date,
        fromStart: true,
        full: false
      });
    });

    it('reads ten more once it is told to read on, and keeps saying how far it has got while it does', async () => {
      const seeded = seedTransactions(700);
      await service.reset(NOTHING);
      await readDown();

      service.readOn();
      await service.fetchNext();
      expect(service.searchReach()?.last).withContext('the reach, one page on').toEqual(seeded[FIRST_STOP + BATCH_SIZE - 1].date);
      expect(await readDown()).withContext('pages left of the ten').toBe(MAX_AUTO_PAGES - 1);
      expect(service.window().length).toBe(FIRST_STOP + MAX_AUTO_PAGES * BATCH_SIZE);
    });

    it('holds 1,050 rows at the most, three times told to read on, and drops none of them', async () => {
      const seeded = seedTransactions(1200);
      await service.reset(NOTHING);
      await readDown();
      for (let press = 0; press < 3; press++) {
        expect(service.searchReach()?.full).withContext(`before press ${press + 1}`).toBeFalse();
        service.readOn();
        await readDown();
      }

      expect(MAX_HELD).toBe(1050);
      expect(service.window().map(row => row.id)).toEqual(seeded.slice(0, MAX_HELD).map(row => row.id));
      expect(service.searchReach()?.full).withContext('at the ceiling').toBeTrue();

      service.readOn();
      expect(service.mayRead('next')).withContext('told to read on once more').toBeFalse();
      expect(await service.fetchNext()).withContext('rows a page asked for anyway adds').toBe(0);
      expect(service.window().length).toBe(MAX_HELD);
    });

    it('says nothing of its reach once the last row is read, the end found on the page after a full one', async () => {
      seedTransactions(FIRST_STOP);
      await service.reset(NOTHING);
      await readDown();
      expect(service.searchReach()).withContext('300 rows read, the end not seen').not.toBeNull();

      service.readOn();
      await readDown();

      expect(service.reachedEnd()).toBeTrue();
      expect(service.searchReach()).toBeNull();
    });

    it('starts its ten again for a changed search, and keeps them spent through a refresh of the same one', async () => {
      seedTransactions(400);
      await service.reset(NOTHING);
      await readDown();

      await service.refresh();
      expect(service.mayRead('next')).withContext('after a refresh').toBeFalse();
      expect(service.searchReach()).withContext('after a refresh').not.toBeNull();

      const changed = service.reset({ searchQuery: 'Other words' });
      expect(service.searchReach()).withContext('as the changed search starts').toBeNull();
      await changed;
      expect(service.mayRead('next')).withContext('after a changed search').toBeTrue();
      expect(await readDown()).toBe(MAX_AUTO_PAGES);
    });

    it('holds a list with no filter, or with one the server answers, to no number of pages', async () => {
      seedTransactions(1200);
      for (const filters of [{}, { type: 'expense' as const, startDate: new Date(2020, 0, 1) }]) {
        await service.reset(filters);
        const pages = await readDown();
        expect(service.reachedEnd()).withContext(JSON.stringify(filters)).toBeTrue();
        expect(pages).withContext('pages after the first').toBeGreaterThan(40);
        expect(service.searchReach()).toBeNull();
      }
    });

    for (const [name, filters] of [
      ['an amount range', { maxAmount: 0 }],
      ['a tag', { tags: ['none'] }]
    ] as const) {
      it(`stops under ${name} as it does under a search`, async () => {
        seedTransactions(400);
        await service.reset(filters as unknown as TransactionFilters);
        expect(await readDown()).toBe(MAX_AUTO_PAGES);
      });
    }

    it('reads back the rows the window trimmed without spending a page on them, and its reach does not go back', async () => {
      const seeded = seedTransactions(700);
      await service.reset({ minAmount: 1 });
      await readDown();
      const reach = service.searchReach();
      expect(reach).toEqual({ first: seeded[0].date, last: seeded[FIRST_STOP - 1].date, fromStart: true, full: false });
      expect(service.reachedStart()).withContext('the head was trimmed').toBeFalse();

      while (!service.reachedStart()) {
        expect(service.mayRead('prev')).withContext('a page of trimmed rows above').toBeTrue();
        await service.fetchPrev();
      }
      expect(service.window()[0].id).toBe(seeded[0].id);
      expect(service.searchReach()).withContext('back at the newest row').toEqual(reach);

      await readDown();
      expect(service.window().at(-1)!.id).withContext('down again, no further than before').toBe(seeded[FIRST_STOP - 1].id);
      expect(service.searchReach()).toEqual(reach);
    });

    it('says a search read round a jump did not start at the newest row', async () => {
      const seeded = seedTransactions(900);
      await service.reset(NOTHING);
      await service.jumpTo(seeded[400].date);
      expect(service.searchReach()).withContext('as the jump lands').toBeNull();
      await readDown();

      expect(service.searchReach()).toEqual({
        first: seeded[375].date,
        last: seeded[400 + FIRST_STOP - 1].date,
        fromStart: false,
        full: false
      });
      expect(service.mayRead('prev')).withContext('the ten are spent for the edge above too').toBeFalse();
    });

    it('keeps its cap over rows a refresh finds past what was the last one, a page free to look for the end again', async () => {
      const seeded = seedTransactions(147);
      await service.reset(NOTHING);
      expect(await readDown()).withContext('pages to the end').toBe(4);
      expect(service.reachedEnd()).toBeTrue();

      seedTransactions(147 + 1500);
      await service.refresh();
      expect(service.window().length).withContext('rows held by the refresh').toBe(seeded.length);

      expect(await readDown()).withContext('the free page and what was left of the ten').toBe(1 + MAX_AUTO_PAGES - 4);
      expect(service.reachedEnd()).toBeFalse();
      expect(service.searchReach()?.full).withContext('the reach is told').toBeFalse();

      for (let press = 0; press < 5; press++) {
        service.readOn();
        await readDown();
      }
      expect(service.window().length).toBeLessThanOrEqual(MAX_HELD);
      expect(service.searchReach()?.full).withContext('at the ceiling').toBeTrue();
    });

    it('finds the end again with its ten spent when one row was added past it, and tells no reach meanwhile', async () => {
      seedTransactions(FIRST_STOP - 1);
      await service.reset(NOTHING);
      expect(await readDown()).toBe(MAX_AUTO_PAGES);
      expect(service.reachedEnd()).toBeTrue();

      seedTransactions(FIRST_STOP);
      await service.refresh();
      expect(service.reachedEnd()).withContext('after the refresh').toBeFalse();
      expect(service.searchReach()).withContext('before the end is looked for again').toBeNull();

      expect(await readDown()).toBe(1);
      expect(service.reachedEnd()).toBeTrue();
      expect(service.window().length).toBe(FIRST_STOP);
      expect(service.searchReach()).toBeNull();
    });

    it('keeps its cap over newer rows that came in above a head it had trimmed', async () => {
      const seeded = seedTransactions(700);
      await service.reset({ minAmount: 1 });
      await readDown();
      expect(service.reachedStart()).withContext('the head was trimmed').toBeFalse();
      const newest = seeded[0].date.toMillis();
      const added = Array.from({ length: 1500 }, (_, i) => ({
        ...seeded[0],
        id: `txn-new-${i}`,
        date: Timestamp.fromMillis(newest + (1500 - i) * 60_000)
      }));
      mockFirestore.setMockCollection('users/test-user-123/transactions', [...added, ...seeded]);
      await service.refresh();

      let pages = 0;
      while (!service.reachedStart() && service.mayRead('prev') && pages < 40) {
        await service.fetchPrev();
        pages++;
      }

      expect(pages).withContext('the trimmed rows, then a page to look for the start').toBeLessThanOrEqual(10);
      expect(service.reachedStart()).toBeFalse();
      expect(service.searchReach()?.fromStart).withContext('newer rows are unread').toBeFalse();
    });
  });
});
