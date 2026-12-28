/// <reference types="jasmine" />
import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, waitForPendingWrites, Firestore } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from '../../../app.routes';
import { DEFAULT_USER_PREFERENCES, type UserPreferences } from '../../../models';
import { provideAppCharts } from '../../config/chart.config';
import { provideAppDatepicker } from '../../config/datepicker.config';
import { provideAppDialogs } from '../../config/dialog.config';
import { AuthService } from '../auth.service';
import { CurrencyService } from '../currency.service';
import { InsightSnapshotService } from '../insight-snapshot.service';
import { closeEveryDialog } from './menu-dialog';
import { MockAuthService, createMockUser } from './mock-auth.service';
import { provideNoMotion } from './no-motion';

const AUTH_URL = 'http://127.0.0.1:9099';
const RATES_CACHE_KEY = 'home-account.exchangeRates';

/** A case's own client on the emulators, and the account it signed in as. */
export interface EmulatorPage {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
  storage: Storage;
  /** The anonymous account's id, which is the mock user's too, so `users/{uid}/…` passes the isOwner rules. */
  uid: string;
}

/**
 * Brings a client of the case's own online against the three emulators,
 * signed in anonymously, and sets the TestBed up over it for a routed page:
 * the real routes, no motion, the app's datepicker, charts and dialog
 * options, the client's Firestore, Auth and Storage, and a MockAuthService
 * whose user has the emulator's uid and has finished onboarding, so no
 * welcome dialog opens over the page. `providers` are the case's own, laid
 * after these, so one of them stands in place of any above. `preferences`
 * are laid over that user's, for a case whose account has a switch on, or
 * has not finished its welcome (`onboardingCompleted: undefined`); the case
 * reaches the user itself through `AuthService`, which is the mock. The module is
 * kept between cases (`destroyAfterEach: false`), since a Firestore timer
 * firing into a torn-down injector fails with NG0205: `leaveEmulatorPage`
 * ends the case instead, and the describe calls `keepTheThemeWhereFound`.
 * `name` goes into the client's name, with the clock, so no two cases share
 * one. A sign-in that fails deletes the client before it throws, since the
 * case has nothing yet to hand `leaveEmulatorPage`.
 */
export async function bringEmulatorPageOnline(
  name: string,
  providers: Provider[] = [],
  preferences: Partial<UserPreferences> = {}
): Promise<EmulatorPage> {
  const app = initializeApp(
    { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
    `${name}-${Date.now()}`
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
  const firestore = getFirestore(app);
  connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
  const storage = getStorage(app);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  const uid = await signInAnonymously(auth).then(
    credential => credential.user.uid,
    async error => {
      await deleteApp(app).catch(() => undefined);
      throw error;
    }
  );

  const mockAuth = new MockAuthService();
  mockAuth.setMockUser(createMockUser(uid, {
    preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true, ...preferences }
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      provideNoMotion(),
      provideHttpClient(),
      provideAppDatepicker(),
      provideAppCharts(),
      provideAppDialogs(),
      { provide: Firestore, useValue: firestore },
      { provide: Auth, useValue: auth },
      { provide: Storage, useValue: storage },
      { provide: AuthService, useValue: mockAuth },
      ...providers
    ],
    teardown: { destroyAfterEach: false }
  });
  return { app, auth, firestore, storage, uid };
}

/**
 * Waits until `predicate` holds, asking every 100 ms and calling `render`
 * before each ask, which is where a case hands its routed page's
 * `detectChanges`. Throws *Timed out waiting for: `label`* once `timeoutMs`
 * have passed, so a failure names what the case was waiting on.
 */
export async function waitOnPage(
  label: string,
  predicate: () => boolean,
  render: () => void = () => undefined,
  timeoutMs = 15000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    render();
    if (predicate()) return;
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for: ${label}`);
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

/**
 * Ends a case `bringEmulatorPageOnline` began, whether it passed or not:
 * closes every open dialog, lets the rates load the page started finish,
 * destroys the routed page by hand, and then, in place of a fixed pause,
 * waits for two of the things a page leaves out on its client: the closed
 * months' backfill the dashboard starts (`InsightSnapshotService`), a run of
 * reads and writes one after another which a deleted client fails with
 * *Firestore shutting down*, and the writes the client had queued, until
 * the emulator has acknowledged each, accepted or refused
 * (`waitForPendingWrites`). The two waits share one deadline, `timeoutMs`
 * from the first, fifteen seconds unless a case says otherwise, which is
 * inside the twenty an `afterEach` gives the leave, so a wait that runs out
 * fails the case by its own name and not by jasmine's timeout. Two things
 * are not waited for: the recurring catch-up the dashboard starts and does
 * not await (`RecurringService.catchUpRecurringTransactions`), and a
 * `runTransaction` commit, which `waitForPendingWrites` does not count
 * among the queued writes. A case that leaves either out waits for it
 * itself before it leaves. Only then is the client deleted
 * (docs/testing.md, *Six connections to the emulator*), in a `finally`, so
 * a wait that times out still frees its connections. Either argument may be
 * missing, for a case that failed before it had one.
 */
export async function leaveEmulatorPage(
  page: Pick<EmulatorPage, 'app' | 'firestore'> | undefined,
  harness: RouterTestingHarness | undefined,
  timeoutMs = 15000
): Promise<void> {
  try {
    if (harness) {
      if (TestBed.inject(MatDialog).openDialogs.length > 0) await closeEveryDialog();
      await TestBed.inject(CurrencyService).ensureRatesLoaded();
      harness.fixture.destroy();
    }
    if (page) {
      const deadline = Date.now() + timeoutMs;
      const left = (): number => Math.max(0, deadline - Date.now());
      const backfill = TestBed.inject(InsightSnapshotService);
      await waitOnPage("the closed months' backfill ended", () => !backfill.isGenerating(), undefined, left());
      let acknowledged = false;
      void waitForPendingWrites(page.firestore).then(
        () => (acknowledged = true),
        () => (acknowledged = true)
      );
      await waitOnPage("the client's writes acknowledged", () => acknowledged, undefined, left());
    }
  } finally {
    if (page) await deleteApp(page.app).catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve));
  }
}

/**
 * Stores the three rates the smoke pages convert with for as long as the
 * describe runs, so no page's CurrencyService asks the network for them, and
 * takes them out of storage after the describe's last case. Called in a
 * describe's body.
 */
export function keepRatesCached(): void {
  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );
  });

  afterAll(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });
}

/**
 * The wordings a tab's label carries: each element in it that is no icon, by
 * its own words, since a label may hold a long wording and a short one and
 * show one of them by width; or the label's whole text when it holds no
 * element.
 */
function tabWordings(tab: Element): string[] {
  const label = tab.querySelector('.mdc-tab__text-label') ?? tab;
  const parts = Array.from(label.children).filter(part => part.tagName !== 'MAT-ICON');
  const wordings = parts.length > 0 ? parts.map(part => part.textContent ?? '') : [label.textContent ?? ''];
  return wordings.map(words => words.trim());
}

/**
 * The one tab under `root` that carries `label` among its wordings, found by
 * its words and never by its place in the row, so a tab added after it or
 * before it moves nothing. Throws, listing the wordings it did find, when
 * none or more than one carries it.
 */
export function tabLabelled(root: ParentNode, label: string): HTMLElement {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'));
  const found = tabs.filter(tab => tabWordings(tab).includes(label));
  if (found.length !== 1) {
    const read = tabs.map(tab => `"${tabWordings(tab).join(' / ')}"`).join(', ') || 'no tab';
    throw new Error(`${found.length} tabs labelled "${label}" among: ${read}`);
  }
  return found[0];
}
