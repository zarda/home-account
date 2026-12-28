import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subscriber, filter, map } from 'rxjs';
import { HeldAnswer } from '../stale-reads.service';

/** A stand-in listener and the hands a spec drives it with. */
export interface FailingListener<T> {
  /** What `FirestoreService.subscribeToCollection` answers in the case. */
  stream: Observable<T[]>;
  /**
   * What `FirestoreService.subscribeToCollectionAnswers` answers in the
   * case: the same listener, each snapshot saying where it came from.
   */
  answers: Observable<HeldAnswer<T[]>>;
  /** Delivers a later snapshot, as the server gives one. */
  emit: (rows: T[]) => void;
  /** Delivers a later snapshot as it is: one from the cache, or one that repeats the last. */
  tell: (answer: HeldAnswer<T[]>) => void;
  /** Delivers an error inside the Angular zone. */
  fail: (error: unknown) => void;
  /** Whether each `fail` ran inside the Angular zone, the positive control. */
  inAngularZone: boolean[];
}

/** Rows as the server answers them. */
export const fromServer = <T>(value: T): HeldAnswer<T> => ({ value, fromServer: true });

/** Rows as this device's own copy answers them. */
export const fromCache = <T>(value: T): HeldAnswer<T> => ({ value, fromServer: false });

/** A stand-in's rows, each answer of it taken as the server's. */
export const answeredByServer = <T>(rows: Observable<T>): Observable<HeldAnswer<T>> => rows.pipe(map(fromServer));

/**
 * A listener as AngularFire hands one to a service: it emits `rows`, if
 * given, as it opens, as the server's; `emit` delivers a later snapshot,
 * `tell` one from the cache or a repeat, and `fail` delivers an error inside
 * the Angular zone, where ɵzoneWrap runs every callback, recording that it
 * ran there. Only a call with no rows opens silent: a case that passes a
 * malformed snapshot on purpose still has it emitted. `emit`, `tell` and
 * `fail` throw until a subscriber has opened `stream` or `answers`.
 */
export function failingListener<T>(...given: [rows?: T[]]): FailingListener<T> {
  const silent = given.length === 0;
  const inAngularZone: boolean[] = [];
  let opened: Subscriber<HeldAnswer<T[]>> | undefined;
  const answers = new Observable<HeldAnswer<T[]>>(subscriber => {
    opened = subscriber;
    if (!silent) subscriber.next(fromServer(given[0] as T[]));
  });
  const stream = answers.pipe(filter(answer => !answer.repeated), map(answer => answer.value));
  const open = (): Subscriber<HeldAnswer<T[]>> => {
    if (!opened) throw new Error('the listener was never opened');
    return opened;
  };
  const tell = (answer: HeldAnswer<T[]>): void => open().next(answer);
  const emit = (next: T[]): void => tell(fromServer(next));
  const fail = (error: unknown): void => {
    const subscriber = open();
    TestBed.inject(NgZone).run(() => {
      inAngularZone.push(NgZone.isInAngularZone());
      subscriber.error(error);
    });
  };
  return { stream, answers, emit, tell, fail, inAngularZone };
}
