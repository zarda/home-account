import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subscriber } from 'rxjs';

/** A stand-in listener and the hands a spec drives it with. */
export interface FailingListener<T> {
  /** What `FirestoreService.subscribeToCollection` answers in the case. */
  stream: Observable<T[]>;
  /** Delivers a later snapshot. */
  emit: (rows: T[]) => void;
  /** Delivers an error inside the Angular zone. */
  fail: (error: unknown) => void;
  /** Whether each `fail` ran inside the Angular zone, the positive control. */
  inAngularZone: boolean[];
}

/**
 * A listener as AngularFire hands one to a service: it emits `rows`, if
 * given, as it opens, `emit` delivers a later snapshot, and `fail` delivers
 * an error inside the Angular zone, where ɵzoneWrap runs every callback,
 * recording that it ran there. Only a call with no rows opens silent: a
 * case that passes a malformed snapshot on purpose still has it emitted.
 * `emit` and `fail` throw until a subscriber has opened the stream.
 */
export function failingListener<T>(...given: [rows?: T[]]): FailingListener<T> {
  const silent = given.length === 0;
  const inAngularZone: boolean[] = [];
  let opened: Subscriber<T[]> | undefined;
  const stream = new Observable<T[]>(subscriber => {
    opened = subscriber;
    if (!silent) subscriber.next(given[0] as T[]);
  });
  const open = (): Subscriber<T[]> => {
    if (!opened) throw new Error('the listener was never opened');
    return opened;
  };
  const emit = (next: T[]): void => open().next(next);
  const fail = (error: unknown): void => {
    const subscriber = open();
    TestBed.inject(NgZone).run(() => {
      inAngularZone.push(NgZone.isInAngularZone());
      subscriber.error(error);
    });
  };
  return { stream, emit, fail, inAngularZone };
}
