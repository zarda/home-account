/// <reference types="jasmine" />
import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { StaleReadsService } from '../stale-reads.service';
import { consoleLines, expectEveryHeldLineRead, quietConsole } from './console-quiet';
import { failingListener, fromCache } from './failing-listener';

/** What a case hands `expectHeldThroughALateStop`. */
export interface HeldReadCase<T, R> {
  /** The spy standing in for `FirestoreService.subscribeToCollection`. */
  listener: jasmine.Spy;
  /** Calls the service's read, as a page does. */
  read: () => Observable<R>;
  /** The rows the first listener answers as it opens. */
  first: T[];
  /** The rows the listener a refresh opens answers. */
  newer: T[];
  /** The owner the service holds the read under, as the warning names it. */
  owner: string;
  /** The read's words in the warning. */
  words: string;
  /** What the service's signal holds, if the read publishes one. */
  shown?: () => unknown;
}

/**
 * Drives one read a service holds (#642) through a stop after its answer
 * and through a refresh, and expects on the way that the subscriber heard
 * neither an error nor a completion, that the signal kept the very value it
 * held, that the stop was warned of once and marked, that nothing reached
 * `NgZone.onError` from the stop to the end, that the refresh opened a
 * second listener, and that its answer cleared the mark. Answers
 * what the subscriber was told, the first answer and then the newer one.
 */
export function expectHeldThroughALateStop<T, R>(given: HeldReadCase<T, R>): R[] {
  const line = `[${given.owner}] The ${given.words} read stopped; the page keeps what it last showed:`;
  const warnings = quietConsole('warn', [`[${given.owner}]`]);
  const stale = TestBed.inject(StaleReadsService);
  const one = failingListener(given.first);
  const two = failingListener<T>();
  given.listener.and.returnValues(one.stream, two.stream);
  const values: R[] = [];
  const errors: unknown[] = [];
  let completions = 0;
  const zoneErrors: unknown[] = [];
  const zone = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));

  const subscription = given.read().subscribe({
    next: value => values.push(value),
    error: error => errors.push(error),
    complete: () => completions++,
  });
  expect(values.length).withContext('answers before the stop').toBe(1);
  expect(stale.stale()).withContext('marked before the stop').toBeFalse();
  const before = given.shown?.();

  const error = Object.assign(new Error('Firestore unavailable'), { code: 'unavailable' });
  one.fail(error);

  expect(errors).withContext('errors the subscriber heard').toEqual([]);
  expect(completions).withContext('completions the subscriber heard').toBe(0);
  expect(subscription.closed).withContext('the stream closed').toBeFalse();
  expect(one.inAngularZone).withContext('the stop ran in the Angular zone').toEqual([true]);
  expect(zoneErrors).withContext('NgZone.onError after the stop').toEqual([]);
  if (given.shown) expect(given.shown()).withContext('the signal after the stop').toBe(before);
  expect(stale.stale()).withContext('marked after the stop').toBeTrue();
  expect(consoleLines(warnings, `[${given.owner}]`)).withContext('one warning, with the error').toEqual([[line, error]]);
  expect(given.listener).withContext('listeners opened before the refresh').toHaveBeenCalledTimes(1);

  stale.refresh();

  expect(given.listener).withContext('listeners opened by the refresh').toHaveBeenCalledTimes(2);
  expect(stale.stale()).withContext('marked until the new listener answers').toBeTrue();

  two.emit(given.newer);

  expect(values.length).withContext('answers after the refresh').toBe(2);
  expect(stale.stale()).withContext('marked after the new answer').toBeFalse();
  expect(errors).withContext('errors heard by the end').toEqual([]);
  expect(completions).withContext('completions heard by the end').toBe(0);
  expect(zoneErrors).withContext('NgZone.onError by the end').toEqual([]);

  zone.unsubscribe();
  subscription.unsubscribe();
  expectEveryHeldLineRead(warnings);
  return values;
}

/** What a case hands `expectHeldUntilTheServerAnswers`. */
export interface HeldAnswersCase<T, R> extends HeldReadCase<T, R> {
  /** The spy standing in for `FirestoreService.subscribeToCollectionAnswers`. */
  listener: jasmine.Spy;
}

/**
 * Drives one read a service holds (#642) through a stop after its answer
 * and through a refresh, and expects on the way that the subscriber heard
 * neither an error nor a completion, that the signal kept the very value it
 * held, that the stop was warned of once and marked, that nothing reached
 * `NgZone.onError` from the stop to the end, that the refresh opened a
 * second listener, that the rows it first gave from this device's own copy
 * reached the page and left the mark standing, that a repeat of them from
 * the server told the page nothing, and that only an answer from the server
 * cleared the mark (#675). Answers what the subscriber was told from the
 * server, the first answer and then the newer one.
 */
export function expectHeldUntilTheServerAnswers<T, R>(given: HeldAnswersCase<T, R>): R[] {
  const line = `[${given.owner}] The ${given.words} read stopped; the page keeps what it last showed:`;
  const warnings = quietConsole('warn', [`[${given.owner}]`]);
  const stale = TestBed.inject(StaleReadsService);
  const one = failingListener(given.first);
  const two = failingListener<T>();
  given.listener.and.returnValues(one.answers, two.answers);
  const values: R[] = [];
  const errors: unknown[] = [];
  let completions = 0;
  const zoneErrors: unknown[] = [];
  const zone = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));

  const subscription = given.read().subscribe({
    next: value => values.push(value),
    error: error => errors.push(error),
    complete: () => completions++,
  });
  expect(values.length).withContext('answers before the stop').toBe(1);
  expect(stale.stale()).withContext('marked before the stop').toBeFalse();
  const before = given.shown?.();

  const error = Object.assign(new Error('Firestore unavailable'), { code: 'unavailable' });
  one.fail(error);

  expect(errors).withContext('errors the subscriber heard').toEqual([]);
  expect(completions).withContext('completions the subscriber heard').toBe(0);
  expect(subscription.closed).withContext('the stream closed').toBeFalse();
  expect(one.inAngularZone).withContext('the stop ran in the Angular zone').toEqual([true]);
  expect(zoneErrors).withContext('NgZone.onError after the stop').toEqual([]);
  if (given.shown) expect(given.shown()).withContext('the signal after the stop').toBe(before);
  expect(stale.stale()).withContext('marked after the stop').toBeTrue();
  expect(consoleLines(warnings, `[${given.owner}]`)).withContext('one warning, with the error').toEqual([[line, error]]);
  expect(given.listener).withContext('listeners opened before the refresh').toHaveBeenCalledTimes(1);

  stale.refresh();

  expect(given.listener).withContext('listeners opened by the refresh').toHaveBeenCalledTimes(2);
  expect(stale.stale()).withContext('marked until the new listener answers').toBeTrue();

  two.tell(fromCache(given.first));

  expect(values.length).withContext('answers once the cache gave its rows').toBe(2);
  expect(stale.stale()).withContext('marked over rows from the cache').toBeTrue();
  expect(stale.refreshing()).withContext('the refresh still out over rows from the cache').toBeTrue();

  two.tell({ value: given.first, fromServer: false, repeated: true });

  expect(values.length).withContext('answers after a repeat from the cache').toBe(2);
  expect(stale.stale()).withContext('marked after a repeat from the cache').toBeTrue();

  two.emit(given.newer);

  expect(values.length).withContext('answers after the server gave newer rows').toBe(3);
  expect(stale.stale()).withContext('marked after the server answered').toBeFalse();
  expect(stale.refreshing()).withContext('the refresh once the server answered').toBeFalse();

  two.tell({ value: given.newer, fromServer: true, repeated: true });

  expect(values.length).withContext('answers after a repeat from the server').toBe(3);
  expect(errors).withContext('errors heard by the end').toEqual([]);
  expect(completions).withContext('completions heard by the end').toBe(0);
  expect(zoneErrors).withContext('NgZone.onError by the end').toEqual([]);

  zone.unsubscribe();
  subscription.unsubscribe();
  expectEveryHeldLineRead(warnings);
  return [values[0], values[2]];
}
