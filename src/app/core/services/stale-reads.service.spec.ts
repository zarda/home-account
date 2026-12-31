import { EnvironmentInjector, computed, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, Subscription, take } from 'rxjs';
import { FailedRead, HeldAnswer, REFRESH_BOUND_MS, StaleReadsService } from './stale-reads.service';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './testing/console-quiet';

describe('StaleReadsService', () => {
  const STOPPED_LINE = '[Shelf] The books read stopped; the page keeps what it last showed:';
  const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });

  /** A value as the server gives it. */
  const server = (value: string): HeldAnswer<string> => ({ value, fromServer: true });
  /** A value as this device's own copy gives it. */
  const cached = (value: string): HeldAnswer<string> => ({ value, fromServer: false });

  /** One listener `open` handed out. `next` is the server's value; `tell` gives an answer as it is. */
  interface Listener {
    next: (value: string) => void;
    tell: (answer: HeldAnswer<string>) => void;
    error: (error: unknown) => void;
    complete: () => void;
    readonly observed: boolean;
  }

  /** One held read: every listener `open` handed out, and what the subscriber was told. */
  interface Held {
    listeners: Listener[];
    values: string[];
    errors: unknown[];
    completions: number;
    subscription: Subscription;
    /** The listener opened last. */
    live: () => Listener;
  }

  let service: StaleReadsService;
  let warnings: jasmine.Spy;

  /** Subscribes to a read held under `read`, each opening a fresh Subject. */
  function held(read = 'books'): Held {
    const listeners: Listener[] = [];
    const values: string[] = [];
    const errors: unknown[] = [];
    const seen = { completions: 0 };
    const subscription = service
      .hold<string>('Shelf', read, () => {
        const answers = new Subject<HeldAnswer<string>>();
        listeners.push({
          next: value => answers.next(server(value)),
          tell: answer => answers.next(answer),
          error: error => answers.error(error),
          complete: () => answers.complete(),
          get observed() {
            return answers.observed;
          },
        });
        return answers;
      })
      .subscribe({
        next: value => values.push(value),
        error: error => errors.push(error),
        complete: () => seen.completions++,
      });
    return {
      listeners,
      values,
      errors,
      subscription,
      live: () => listeners[listeners.length - 1],
      get completions() {
        return seen.completions;
      },
    };
  }

  /** A held read that answered `first` and then stopped as a failure, so it stands marked. */
  function marked(read = 'books', first = 'first'): Held {
    const one = held(read);
    one.live().next(first);
    one.live().error(failure('unavailable'));
    return one;
  }

  const stoppedLines = (read = 'books'): unknown[][] =>
    consoleLines(warnings, `[Shelf] The ${read} read stopped`);

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StaleReadsService);
    warnings = quietConsole('warn', ['[Shelf]']);
  });

  afterEach(() => {
    expectEveryHeldLineRead(warnings);
  });

  it('stands unmarked, with no refresh out and none failed, before any read is held', () => {
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
  });

  it('hands out signals nothing outside can write', () => {
    for (const name of ['stale', 'refreshing', 'refreshFailed'] as const) {
      expect((service[name] as unknown as { set?: unknown }).set).withContext(name).toBeUndefined();
    }
  });

  it('opens nothing until the held read is subscribed to, and then opens it once', () => {
    const open = jasmine.createSpy('open').and.callFake(() => new Subject<HeldAnswer<string>>());
    const read = service.hold<string>('Shelf', 'books', open);
    expect(open).withContext('before a subscriber').not.toHaveBeenCalled();

    const subscription = read.subscribe();

    expect(open).withContext('once subscribed').toHaveBeenCalledTimes(1);
    subscription.unsubscribe();
  });

  it('passes a failure before any answer through as the error it was, with no mark and no warning', () => {
    const one = held();
    const error = failure('unavailable');

    one.live().error(error);

    expect(one.errors).toEqual([error]);
    expect(one.completions).withContext('completions').toBe(0);
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(stoppedLines()).withContext('the caller owns the warning before an answer').toEqual([]);
  });

  it('passes a completion before any answer through as a completion, with no mark', () => {
    const one = held();

    one.live().complete();

    expect(one.completions).withContext('completions').toBe(1);
    expect(one.errors).withContext('errors').toEqual([]);
    expect(service.stale()).withContext('stale').toBeFalse();
  });

  it('marks a read that fails after it answered, warns once and ends nothing', () => {
    const one = held();
    const error = failure('unavailable');
    one.live().next('first');
    expect(service.stale()).withContext('after the answer').toBeFalse();

    one.live().error(error);

    expect(service.stale()).withContext('after the failure').toBeTrue();
    expect(stoppedLines()).toEqual([[STOPPED_LINE, error]]);
    expect(one.values).withContext('what the subscriber holds').toEqual(['first']);
    expect(one.errors).withContext('errors').toEqual([]);
    expect(one.completions).withContext('completions').toBe(0);
    expect(one.subscription.closed).withContext('the subscription').toBeFalse();
  });

  it('marks a read that fails with no code at all after it answered', () => {
    const one = held();
    const error = new Error('no code');
    one.live().next('first');

    one.live().error(error);

    expect(service.stale()).toBeTrue();
    expect(stoppedLines()).toEqual([[STOPPED_LINE, error]]);
    expect(one.errors).withContext('errors').toEqual([]);
  });

  for (const code of ['permission-denied', 'aborted']) {
    it(`passes ${code} after an answer through as an error, with no mark and no warning`, () => {
      const one = held();
      const error = failure(code);
      one.live().next('first');

      one.live().error(error);

      expect(one.errors).toEqual([error]);
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(stoppedLines()).withContext('warnings').toEqual([]);
    });
  }

  it('passes a completion after an answer through, with no mark', () => {
    const one = held();
    one.live().next('first');

    one.live().complete();

    expect(one.completions).withContext('completions').toBe(1);
    expect(service.stale()).withContext('stale').toBeFalse();
  });

  it('opens every marked read once on a refresh, and leaves an unmarked one alone', () => {
    const books = marked('books');
    const maps = marked('maps');
    const healthy = held('pens');
    healthy.live().next('ink');

    service.refresh();

    expect(books.listeners.length).withContext('books listeners').toBe(2);
    expect(maps.listeners.length).withContext('maps listeners').toBe(2);
    expect(healthy.listeners.length).withContext('the unmarked read').toBe(1);
    expect(service.refreshing()).withContext('refreshing').toBeTrue();
    expect(service.stale()).withContext('nothing has answered yet').toBeTrue();
    expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
  });

  it('clears each reopened read on its own answer, and its values reach the first subscriber', () => {
    const books = marked('books');
    const maps = marked('maps');
    service.refresh();

    books.live().next('newer books');

    expect(books.values).toEqual(['first', 'newer books']);
    expect(service.stale()).withContext('maps is still marked').toBeTrue();
    expect(service.refreshing()).withContext('maps is still out').toBeTrue();

    maps.live().next('newer maps');

    expect(maps.values).toEqual(['first', 'newer maps']);
    expect(service.stale()).withContext('both answered').toBeFalse();
    expect(service.refreshing()).withContext('both answered').toBeFalse();
    expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();

    books.live().next('newest books');
    expect(books.values).withContext('later values still flow').toEqual(['first', 'newer books', 'newest books']);
    expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
  });

  it('keeps the mark and says the refresh failed when a reopened read fails again', () => {
    const one = marked();
    service.refresh();

    one.live().error(failure('unavailable'));

    expect(service.stale()).withContext('stale').toBeTrue();
    expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(one.errors).withContext('errors').toEqual([]);
    expect(one.subscription.closed).withContext('the subscription').toBeFalse();
    expect(stoppedLines().length).withContext('the read stands warned of already').toBe(1);
  });

  it('keeps refreshing until every reopened read has answered or failed', () => {
    const books = marked('books');
    const maps = marked('maps');
    service.refresh();

    books.live().error(failure('unavailable'));

    expect(service.refreshing()).withContext('maps is still out').toBeTrue();
    expect(service.refreshFailed()).withContext('books failed again').toBeTrue();

    maps.live().next('newer maps');

    expect(service.refreshing()).withContext('both settled').toBeFalse();
    expect(service.stale()).withContext('books is still marked').toBeTrue();
    expect(service.refreshFailed()).withContext('a mark remains').toBeTrue();
    expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
  });

  for (const code of ['permission-denied', 'aborted']) {
    it(`passes ${code} on a reopened read through as an error and clears its mark`, () => {
      const one = marked();
      const error = failure(code);
      service.refresh();

      one.live().error(error);

      expect(one.errors).toEqual([error]);
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });
  }

  it('passes a completion of a reopened read through and clears its mark', () => {
    const one = marked();
    service.refresh();

    one.live().complete();

    expect(one.completions).withContext('completions').toBe(1);
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('opens nothing on a second refresh while one is out', () => {
    const one = marked();
    service.refresh();

    service.refresh();
    service.refresh();

    expect(one.listeners.length).toBe(2);
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('opens nothing and stays at rest on a refresh with no read marked', () => {
    const one = held();
    one.live().next('first');

    service.refresh();

    expect(one.listeners.length).withContext('listeners').toBe(1);
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
  });

  it('lowers the failed refresh as the next refresh starts, and opens the read again', () => {
    const one = marked();
    service.refresh();
    one.live().error(failure('unavailable'));
    expect(service.refreshFailed()).withContext('after the failed refresh').toBeTrue();

    service.refresh();

    expect(service.refreshFailed()).withContext('as the next one starts').toBeFalse();
    expect(service.refreshing()).withContext('refreshing').toBeTrue();
    expect(one.listeners.length).withContext('listeners').toBe(3);

    one.live().next('newer');

    expect(service.stale()).withContext('stale').toBeFalse();
    expect(one.values).toEqual(['first', 'newer']);
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('lowers the failed refresh when the last marked read is let go', () => {
    const one = marked();
    service.refresh();
    one.live().error(failure('unavailable'));

    one.subscription.unsubscribe();

    expect(service.stale()).withContext('stale').toBeFalse();
    expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('marks and warns again when a read that a refresh brought back fails once more', () => {
    const one = marked();
    const again = failure('unavailable');
    service.refresh();
    one.live().next('newer');

    one.live().error(again);

    expect(service.stale()).withContext('stale').toBeTrue();
    expect(service.refreshFailed()).withContext('no refresh failed').toBeFalse();
    expect(one.errors).withContext('errors').toEqual([]);
    const lines = stoppedLines();
    expect(lines.length).withContext('one warning per stop').toBe(2);
    expect(lines[1]).toEqual([STOPPED_LINE, again]);
  });

  it('closes the listener and clears the mark when the subscriber leaves', () => {
    const books = marked('books');
    const maps = marked('maps');
    const open = held('pens');
    open.live().next('ink');

    open.subscription.unsubscribe();
    expect(open.live().observed).withContext('the open listener').toBeFalse();

    books.subscription.unsubscribe();
    expect(service.stale()).withContext('maps is still marked').toBeTrue();

    maps.subscription.unsubscribe();
    expect(service.stale()).withContext('the last mark left').toBeFalse();

    service.refresh();
    expect(books.listeners.length + maps.listeners.length).withContext('nothing is left to reopen').toBe(2);
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
  });

  it('stops refreshing when the read it waits for is let go, and closes the reopened listener', () => {
    const one = marked();
    service.refresh();

    one.subscription.unsubscribe();

    expect(one.live().observed).withContext('the reopened listener').toBeFalse();
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('holds a read that answers as it opens', () => {
    const values: string[] = [];
    let listener: { error: (error: unknown) => void } | undefined;
    const error = failure('unavailable');
    const subscription = service
      .hold<string>('Shelf', 'books', () => new Observable<HeldAnswer<string>>(subscriber => {
        listener = subscriber;
        subscriber.next(server('at once'));
      }))
      .subscribe(value => values.push(value));
    expect(values).toEqual(['at once']);
    expect(service.stale()).withContext('after the answer').toBeFalse();

    listener?.error(error);

    expect(service.stale()).withContext('after the failure').toBeTrue();
    expect(subscription.closed).withContext('the subscription').toBeFalse();
    expect(stoppedLines()).toEqual([[STOPPED_LINE, error]]);
    subscription.unsubscribe();
  });

  it('passes through a failure that arrives as the read opens', () => {
    const error = failure('unavailable');
    const errors: unknown[] = [];

    service
      .hold<string>('Shelf', 'books', () => new Observable<HeldAnswer<string>>(subscriber => subscriber.error(error)))
      .subscribe({ error: caught => errors.push(caught) });

    expect(errors).toEqual([error]);
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(stoppedLines()).withContext('warnings').toEqual([]);
  });

  it('passes through what opening the read throws', () => {
    const error = failure('unavailable');
    const errors: unknown[] = [];

    service
      .hold<string>('Shelf', 'books', () => {
        throw error;
      })
      .subscribe({ error: caught => errors.push(caught) });

    expect(errors).toEqual([error]);
    expect(service.stale()).withContext('stale').toBeFalse();
  });

  it('marks a read that answers and fails as it opens, and a refresh that answers and fails at once marks it again', () => {
    const error = failure('unavailable');
    const values: string[] = [];
    const errors: unknown[] = [];
    let opened = 0;
    const subscription = service
      .hold<string>('Shelf', 'books', () => new Observable<HeldAnswer<string>>(subscriber => {
        opened++;
        subscriber.next(server(`answer ${opened}`));
        subscriber.error(error);
      }))
      .subscribe({ next: value => values.push(value), error: caught => errors.push(caught) });

    expect(values).toEqual(['answer 1']);
    expect(errors).withContext('errors').toEqual([]);
    expect(service.stale()).withContext('stale').toBeTrue();

    service.refresh();

    expect(values).toEqual(['answer 1', 'answer 2']);
    expect(service.stale()).withContext('stale after the refresh').toBeTrue();
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(service.refreshFailed()).withContext('the refresh answered').toBeFalse();
    expect(stoppedLines().length).withContext('one warning per stop').toBe(2);
    subscription.unsubscribe();
    expect(service.stale()).withContext('once let go').toBeFalse();
  });

  it('settles a refresh whose reads answer or fail as they open', () => {
    const error = failure('unavailable');
    const reopenedWith: ('answer' | 'failure')[] = ['answer', 'failure'];
    const subscriptions = reopenedWith.map((outcome, index) => {
      let opened = 0;
      return service
        .hold<string>('Shelf', `read ${index}`, () => new Observable<HeldAnswer<string>>(subscriber => {
          opened++;
          if (opened === 1) {
            subscriber.next(server('first'));
            subscriber.error(error);
          } else if (outcome === 'answer') {
            subscriber.next(server('newer'));
          } else {
            subscriber.error(error);
          }
        }))
        .subscribe();
    });

    service.refresh();

    expect(service.refreshing()).withContext('refreshing').toBeFalse();
    expect(service.stale()).withContext('one read is still marked').toBeTrue();
    expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
    expect(stoppedLines('read 0').length + stoppedLines('read 1').length).withContext('warnings').toBe(2);
    subscriptions.forEach(subscription => subscription.unsubscribe());
    expect(service.refreshFailed()).withContext('once every read is let go').toBeFalse();
  });

  it('marks a read that a computation opens and that answers and fails at once, without the computation depending on the mark', () => {
    let runs = 0;
    let subscription: Subscription | undefined;
    const opening = computed(() => {
      runs++;
      subscription = service
        .hold<string>('Shelf', 'books', () => new Observable<HeldAnswer<string>>(subscriber => {
          subscriber.next(server('first'));
          subscriber.error(failure('unavailable'));
        }))
        .subscribe();
      return runs;
    });

    expect(() => opening()).withContext('a signal written inside a computation').not.toThrow();
    expect(service.stale()).withContext('stale').toBeTrue();

    subscription?.unsubscribe();
    expect(service.stale()).withContext('once let go').toBeFalse();
    expect(opening()).withContext('the computation did not run again').toBe(1);
    expect(stoppedLines().length).withContext('warnings').toBe(1);
  });

  it('leaves nothing behind a caller that takes one answer from a live listener', () => {
    const listener = new Subject<HeldAnswer<string>>();
    const open = jasmine.createSpy('open').and.returnValue(listener);
    const values: string[] = [];

    service.hold<string>('Shelf', 'books', open).pipe(take(1)).subscribe(value => values.push(value));
    listener.next(server('only'));

    expect(values).toEqual(['only']);
    expect(listener.observed).withContext('the listener').toBeFalse();
    expect(service.stale()).withContext('stale').toBeFalse();

    service.refresh();
    expect(open).withContext('nothing is left to reopen').toHaveBeenCalledTimes(1);
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
  });

  it('leaves nothing behind a caller that takes one answer from a read that answers and fails as it opens', () => {
    let torn = 0;
    const open = jasmine.createSpy('open').and.callFake(() => new Observable<HeldAnswer<string>>(subscriber => {
      subscriber.next(server('only'));
      subscriber.error(failure('unavailable'));
      return () => torn++;
    }));
    const values: string[] = [];

    service.hold<string>('Shelf', 'books', open).pipe(take(1)).subscribe(value => values.push(value));

    expect(values).toEqual(['only']);
    expect(torn).withContext('the listener was closed').toBe(1);
    expect(service.stale()).withContext('stale').toBeFalse();
    expect(stoppedLines()).withContext('nobody is left to warn').toEqual([]);

    service.refresh();
    expect(open).withContext('nothing is left to reopen').toHaveBeenCalledTimes(1);
    expect(service.refreshing()).withContext('refreshing').toBeFalse();
  });

  describe('an answer says where it came from', () => {
    it('delivers a value from the cache and holds the read by it, as it does one from the server', () => {
      const one = held();
      const error = failure('unavailable');

      one.live().tell(cached('kept on the device'));

      expect(one.values).toEqual(['kept on the device']);
      expect(service.stale()).withContext('a cached answer raises no mark').toBeFalse();

      one.live().error(error);

      expect(one.errors).withContext('errors').toEqual([]);
      expect(service.stale()).withContext('the page holds rows, so the stop is marked').toBeTrue();
      expect(stoppedLines()).toEqual([[STOPPED_LINE, error]]);
    });

    it('raises no mark over a read that only ever answers from the cache, as every read does offline', () => {
      const one = held();

      one.live().tell(cached('first'));
      one.live().tell(cached('second'));

      expect(one.values).toEqual(['first', 'second']);
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
    });

    it('keeps the mark over a reopened read that answers from the cache, and clears it on the server\'s answer', () => {
      const one = marked();
      service.refresh();

      one.live().tell(cached('first'));

      expect(one.values).withContext('the cached value is still delivered').toEqual(['first', 'first']);
      expect(service.stale()).withContext('after the cached answer').toBeTrue();
      expect(service.refreshing()).withContext('the refresh still waits for the server').toBeTrue();

      one.live().next('newer');

      expect(one.values).toEqual(['first', 'first', 'newer']);
      expect(service.stale()).withContext('after the server\'s answer').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('clears the mark on a repeated answer from the server and delivers nothing for it', () => {
      const one = marked();
      service.refresh();
      one.live().tell(cached('first'));

      one.live().tell({ value: 'first', fromServer: true, repeated: true });

      expect(one.values).withContext('no value for the repeat').toEqual(['first', 'first']);
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('delivers nothing for a repeated answer from the cache, and leaves the mark as it stood', () => {
      const one = marked();
      service.refresh();
      one.live().tell(cached('first'));

      one.live().tell({ value: 'first', fromServer: false, repeated: true });

      expect(one.values).toEqual(['first', 'first']);
      expect(service.stale()).withContext('stale').toBeTrue();
      expect(service.refreshing()).withContext('refreshing').toBeTrue();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('says the refresh failed, with no second warning, when a reopened read fails after only a cached answer', () => {
      const one = marked();
      service.refresh();
      one.live().tell(cached('first'));

      one.live().error(failure('unavailable'));

      expect(service.stale()).withContext('stale').toBeTrue();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(one.errors).withContext('errors').toEqual([]);
      expect(stoppedLines().length).withContext('the read stands warned of already').toBe(1);
    });

    it('keeps the mark of one read while another answers from the server', () => {
      const books = marked('books');
      const maps = marked('maps');
      service.refresh();

      books.live().tell(cached('first'));
      maps.live().next('newer maps');

      expect(service.stale()).withContext('books heard only its cache').toBeTrue();
      expect(service.refreshing()).withContext('books is still out').toBeTrue();
      expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
    });
  });

  describe('one press for every read that stopped', () => {
    /** A failed read as a page registers one: up until it is reopened, unless it fails again at once. */
    function failedRead(again = false): { read: FailedRead; reopened: boolean[]; standing: () => boolean } {
      let standing = true;
      const reopened: boolean[] = [];
      const read = TestBed.runInInjectionContext(() =>
        service.registerFailed({
          stands: () => standing,
          reopen: retried => {
            reopened.push(retried);
            standing = again;
          },
        })
      );
      return { read, reopened, standing: () => standing };
    }

    it('marks nothing for a read that failed before it answered, so no line is drawn for it', () => {
      const bills = failedRead();

      expect(bills.standing()).withContext('standing failed').toBeTrue();
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
    });

    it('opens every failed read and every marked read once each', () => {
      const bills = failedRead();
      const goals = failedRead();
      const books = marked();

      service.reopenStopped();

      expect(bills.reopened).withContext('the bills').toEqual([false]);
      expect(goals.reopened).withContext('the goals').toEqual([false]);
      expect(books.listeners.length).withContext('listeners on the marked read').toBe(2);
      expect(service.refreshing()).withContext('refreshing').toBeTrue();
      expect(stoppedLines().length).withContext('the stop, warned of').toBe(1);
    });

    it('opens a failed read with no read marked, and calls no refresh out for it', () => {
      const bills = failedRead();

      service.reopenStopped();

      expect(bills.reopened).toEqual([false]);
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
    });

    it('leaves a registered read that does not stand failed as it is', () => {
      const bills = failedRead();
      service.reopenStopped();

      service.reopenStopped();

      expect(bills.reopened).toEqual([false]);
    });

    it('opens the read whose Retry was pressed first and tells it alone so, for its landing', () => {
      const order: string[] = [];
      const register = (name: string): FailedRead =>
        TestBed.runInInjectionContext(() =>
          service.registerFailed({
            stands: () => !order.some(opened => opened.startsWith(name)),
            reopen: retried => order.push(`${name} ${retried ? 'retried' : 'reopened'}`),
          })
        );
      register('bills');
      const goals = register('goals');

      service.reopenStopped(goals);

      expect(order).toEqual(['goals retried', 'bills reopened']);
    });

    it('leaves a failed read that the pressed one reopened with it', () => {
      let previousFailed = true;
      const reopen = jasmine.createSpy('reopen');
      const period = TestBed.runInInjectionContext(() => {
        service.registerFailed({ stands: () => previousFailed, reopen });
        return service.registerFailed({ stands: () => true, reopen: () => (previousFailed = false) });
      });

      service.reopenStopped(period);

      expect(reopen).not.toHaveBeenCalled();
    });

    it('opens a read that fails again as it is reopened once for one press', () => {
      const bills = failedRead(true);
      const goals = failedRead(true);

      service.reopenStopped(bills.read);

      expect(bills.reopened).withContext('the one pressed').toEqual([true]);
      expect(goals.reopened).withContext('the other').toEqual([false]);
    });

    it('leaves the failed reads alone on refresh, which a landed create or join asks for', () => {
      const bills = failedRead();
      const books = marked();

      service.refresh();

      expect(bills.reopened).toEqual([]);
      expect(books.listeners.length).withContext('listeners on the marked read').toBe(2);
      expect(stoppedLines().length).withContext('the stop, warned of').toBe(1);
    });

    it('opens the failed reads while a refresh is out, and no marked read a second time', () => {
      const bills = failedRead();
      const books = marked();
      service.refresh();

      service.reopenStopped();

      expect(bills.reopened).toEqual([false]);
      expect(books.listeners.length).withContext('listeners on the marked read').toBe(2);
      expect(stoppedLines().length).withContext('the stop, warned of').toBe(1);
    });

    it('forgets a failed read as the page that registered it goes', () => {
      const page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
      const reopen = jasmine.createSpy('reopen');
      runInInjectionContext(page, () => service.registerFailed({ stands: () => true, reopen }));

      page.destroy();
      service.reopenStopped();

      expect(reopen).not.toHaveBeenCalled();
    });
  });

  describe('a refresh that is never answered', () => {
    beforeEach(() => {
      jasmine.clock().install();
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('waits fifteen seconds', () => {
      expect(REFRESH_BOUND_MS).toBe(15000);
    });

    it('gives up after the bound: the reopened listener is closed, the mark stays and the refresh is said to have failed', () => {
      const one = marked();
      service.refresh();

      jasmine.clock().tick(REFRESH_BOUND_MS - 1);

      expect(service.refreshing()).withContext('refreshing, just inside the bound').toBeTrue();
      expect(one.live().observed).withContext('the reopened listener, just inside the bound').toBeTrue();
      expect(service.refreshFailed()).withContext('refreshFailed, just inside the bound').toBeFalse();

      jasmine.clock().tick(1);

      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.stale()).withContext('stale').toBeTrue();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
      expect(one.live().observed).withContext('the reopened listener').toBeFalse();
      expect(one.listeners.length).withContext('listeners').toBe(2);
      expect(one.errors).withContext('errors').toEqual([]);
      expect(one.completions).withContext('completions').toBe(0);
      expect(one.subscription.closed).withContext('the subscription').toBeFalse();
      expect(stoppedLines().length).withContext('the read stands warned of already').toBe(1);
    });

    it('gives up after the bound on a server that never answers, though the cache did: the mark stays and the refresh is said to have failed', () => {
      const one = marked();
      service.refresh();
      one.live().tell(cached('first'));

      jasmine.clock().tick(REFRESH_BOUND_MS - 1);

      expect(service.refreshing()).withContext('refreshing, just inside the bound').toBeTrue();
      expect(service.refreshFailed()).withContext('refreshFailed, just inside the bound').toBeFalse();

      jasmine.clock().tick(1);

      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
      expect(service.stale()).withContext('the mark stays').toBeTrue();
      expect(one.live().observed).withContext('the reopened listener is closed').toBeFalse();
      expect(one.values).withContext('what the cache gave is kept').toEqual(['first', 'first']);
      expect(one.errors).withContext('errors').toEqual([]);
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('drops the bound once the server answers after the cache did', () => {
      const one = marked();
      service.refresh();
      one.live().tell(cached('first'));
      jasmine.clock().tick(REFRESH_BOUND_MS - 1);

      one.live().next('newer');
      jasmine.clock().tick(REFRESH_BOUND_MS);

      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
      expect(one.live().observed).withContext('the listener stays open').toBeTrue();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('opens the read again on a refresh after the bound ran out, and that one is bounded too', () => {
      const one = marked();
      service.refresh();
      jasmine.clock().tick(REFRESH_BOUND_MS);

      service.refresh();

      expect(one.listeners.length).withContext('listeners').toBe(3);
      expect(service.refreshing()).withContext('refreshing').toBeTrue();
      expect(service.refreshFailed()).withContext('as the next one starts').toBeFalse();

      jasmine.clock().tick(REFRESH_BOUND_MS - 1);
      expect(service.refreshing()).withContext('its own bound counts from its own start').toBeTrue();

      one.live().next('newer');

      expect(one.values).toEqual(['first', 'newer']);
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing after the answer').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('drops the bound once the refresh settles by an answer', () => {
      const one = marked();
      service.refresh();
      one.live().next('newer');

      jasmine.clock().tick(REFRESH_BOUND_MS * 2);

      expect(one.live().observed).withContext('the answered listener stays open').toBeTrue();
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();

      one.live().next('newest');
      expect(one.values).withContext('later values still flow').toEqual(['first', 'newer', 'newest']);
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('does not let the bound of a settled refresh cut a later one short', () => {
      const one = marked();
      service.refresh();
      jasmine.clock().tick(REFRESH_BOUND_MS - 1000);
      one.live().error(failure('unavailable'));

      service.refresh();
      jasmine.clock().tick(REFRESH_BOUND_MS - 1);

      expect(service.refreshing()).withContext('refreshing').toBeTrue();
      expect(one.live().observed).withContext('the listener of the second refresh').toBeTrue();

      jasmine.clock().tick(1);
      expect(service.refreshing()).withContext('after its own bound').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });

    it('marks only the read that hung when another answered inside the bound', () => {
      const books = marked('books');
      const maps = marked('maps');
      service.refresh();
      books.live().next('newer books');

      jasmine.clock().tick(REFRESH_BOUND_MS);

      expect(service.refreshing()).withContext('refreshing').toBeFalse();
      expect(service.stale()).withContext('maps is still marked').toBeTrue();
      expect(service.refreshFailed()).withContext('refreshFailed').toBeTrue();
      expect(books.live().observed).withContext('the listener that answered').toBeTrue();
      expect(maps.live().observed).withContext('the listener that hung').toBeFalse();

      service.refresh();

      expect(books.listeners.length).withContext('books is not opened again').toBe(2);
      expect(maps.listeners.length).withContext('maps is opened again').toBe(3);

      maps.live().next('newer maps');
      expect(service.stale()).withContext('both answered').toBeFalse();
      expect(stoppedLines('books').length + stoppedLines('maps').length).withContext('warnings').toBe(2);
    });

    it('gives up nothing when the read it waited for is let go inside the bound', () => {
      const one = marked();
      service.refresh();
      one.subscription.unsubscribe();

      jasmine.clock().tick(REFRESH_BOUND_MS);

      expect(service.refreshFailed()).withContext('refreshFailed').toBeFalse();
      expect(service.stale()).withContext('stale').toBeFalse();
      expect(stoppedLines().length).withContext('warnings').toBe(1);
    });
  });
});
