import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator } from '@angular/fire/firestore';
import { firstSilencing, silenceFirebaseWarnings } from './silence-firebase-warnings';

/**
 * This file is itself one of the harness files, so it silences for itself at
 * module scope like every other *.smoke.spec.ts.
 * Captured before silencing runs, so the second spec below can prove the
 * helper's console.warn swap was temporary rather than a lasting
 * monkey-patch — a broken restore would leave the patched closure in place
 * and fail this expectation. Independent of the spyOn in the first spec,
 * which jasmine restores automatically once that spec finishes.
 */
const consoleWarnBeforeSilencing = console.warn;
silenceFirebaseWarnings();

describe('silenceFirebaseWarnings (emulator smoke test)', () => {
  const AUTH_URL = 'http://127.0.0.1:9099';
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;

  it('keeps the injection-context quartet silent against the emulators', async () => {
    const warnSpy = spyOn(console, 'warn').and.callThrough();

    const app: FirebaseApp = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `silence-warnings-smoke-${Date.now()}`
    );

    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    await deleteApp(app);

    const injectionContextCalls = warnSpy.calls
      .all()
      .filter(call => call.args.some(arg => typeof arg === 'string' && /injection context/i.test(arg)));

    expect(injectionContextCalls).withContext('console.warn calls mentioning injection context').toEqual([]);
  });

  it("read the one-time advisory as it was spent, on the first silencing of the bundle: one line the stand-in knew and dropped, and none on AngularFire's zones that it let through (#621)", () => {
    const first = firstSilencing();

    expect(first).withContext('the record of the first silencing, made as the bundle loaded').not.toBeNull();
    expect(first?.dropped.length).withContext(`the advisory lines the stand-in dropped, of ${JSON.stringify(first?.dropped)}`).toBe(1);
    expect(first?.dropped[0]).withContext("the advisory, in the words the stand-in knows it by").toContain('outside of an Injection context');
    expect(first?.passed.filter(line => /inject|zone|angularfire|firebase api/i.test(line)))
      .withContext("the lines on AngularFire's zones the stand-in let through, a changed wording among them")
      .toEqual([]);
  });

  it('restores console.warn once silencing finishes, leaving no lasting monkey-patch', () => {
    expect(console.warn).toBe(consoleWarnBeforeSilencing);
  });
});
