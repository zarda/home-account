import { ClientShutDownError, errorCode, isClientShutDown, isRefused, listenerStopped, readFailed } from './firebase-error.utils';

describe('firebase-error.utils', () => {
  const firebaseError = (code: unknown) => Object.assign(new Error('failed'), { name: 'FirebaseError', code });

  describe('errorCode', () => {
    it('reads a string code off a Firestore or Functions error', () => {
      expect(errorCode(firebaseError('permission-denied'))).toBe('permission-denied');
      expect(errorCode(firebaseError('functions/not-found'))).toBe('functions/not-found');
    });

    it('answers undefined for anything without a string code', () => {
      expect(errorCode(new Error('plain'))).toBeUndefined();
      expect(errorCode(firebaseError(5))).toBeUndefined();
      expect(errorCode(null)).toBeUndefined();
      expect(errorCode(undefined)).toBeUndefined();
      expect(errorCode('permission-denied')).toBeUndefined();
    });
  });

  describe('isClientShutDown', () => {
    it("is true for the app's own refusal, alone or as the cause of another error", () => {
      const refusal = new ClientShutDownError();

      expect(isClientShutDown(refusal)).toBeTrue();
      expect(isClientShutDown(new Error('not saved', { cause: refusal }))).toBeTrue();
      expect(isClientShutDown(new Error('outer', { cause: new Error('inner', { cause: refusal }) }))).toBeTrue();
    });

    it("carries the SDK's code for a terminated client, and is not told by that code, which a missing index shares", () => {
      expect(errorCode(new ClientShutDownError())).toBe('failed-precondition');
      expect(isClientShutDown(firebaseError('failed-precondition'))).toBeFalse();
      expect(isClientShutDown(firebaseError('aborted'))).toBeFalse();
      expect(isClientShutDown(null)).toBeFalse();
      expect(isClientShutDown(undefined)).toBeFalse();
    });
  });

  describe('isRefused', () => {
    it('is true only for a rules refusal', () => {
      expect(isRefused(firebaseError('permission-denied'))).toBeTrue();
      expect(isRefused(firebaseError('unavailable'))).toBeFalse();
      expect(isRefused(firebaseError('functions/permission-denied'))).toBeFalse();
      expect(isRefused(new Error('permission-denied'))).toBeFalse();
      expect(isRefused(null)).toBeFalse();
    });
  });

  describe('readFailed', () => {
    it('is false for a refusal and for an abort, the stops a page passes over', () => {
      expect(readFailed(firebaseError('permission-denied'))).toBeFalse();
      expect(readFailed(firebaseError('aborted'))).toBeFalse();
    });

    it('is true for any other error, coded or not', () => {
      expect(readFailed(firebaseError('unavailable'))).toBeTrue();
      expect(readFailed(firebaseError('deadline-exceeded'))).toBeTrue();
      expect(readFailed(firebaseError('functions/permission-denied'))).toBeTrue();
      expect(readFailed(new Error('aborted'))).toBeTrue();
      expect(readFailed(firebaseError(5))).toBeTrue();
      expect(readFailed(null)).toBeTrue();
      expect(readFailed(undefined)).toBeTrue();
    });
  });

  describe('listenerStopped', () => {
    it('warns once, with the error, for exactly the stops readFailed calls a failure', () => {
      const warn = spyOn(console, 'warn');
      const line = '[Owner] The things read stopped; the page keeps what it last showed:';

      for (const error of [firebaseError('unavailable'), firebaseError('aborted'), firebaseError('permission-denied'), null]) {
        warn.calls.reset();
        listenerStopped('Owner', 'things')(error);
        expect(warn.calls.allArgs())
          .withContext(String((error as { code?: string } | null)?.code))
          .toEqual(readFailed(error) ? [[line, error]] : []);
      }
    });
  });
});
