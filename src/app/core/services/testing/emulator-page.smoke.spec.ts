import { Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { getApps } from '@angular/fire/app';
import { Firestore, disableNetwork, doc, setDoc } from '@angular/fire/firestore';
import { AuthService } from '../auth.service';
import { FirestoreService, QueryOptions } from '../firestore.service';
import { InsightSnapshotService } from '../insight-snapshot.service';
import { consoleLines, quietConsole } from './console-quiet';
import { EmulatorPage, bringEmulatorPageOnline, keepRatesCached, leaveEmulatorPage, waitOnPage } from './emulator-page';
import { keepTheThemeWhereFound } from './painted-contrast';
import { stripProviderKeys } from './provider-keys';
import { silenceFirebaseWarnings } from './silence-firebase-warnings';

silenceFirebaseWarnings();
stripProviderKeys();

describe('the emulator page helper (emulator smoke test)', () => {
  keepTheThemeWhereFound();
  keepRatesCached();

  let page: EmulatorPage | undefined;
  let harness: RouterTestingHarness | undefined;

  afterEach(async () => {
    const left = page;
    const routed = harness;
    page = undefined;
    harness = undefined;
    await leaveEmulatorPage(left, routed);
  }, 20000);

  it(
    "signs a client of the case's own in, hands the page its account and the case's provider, and opens a real route over it",
    async () => {
      const marker = { marks: 'the case' };
      page = await bringEmulatorPageOnline('emulator-page-open', [{ provide: 'CASE_MARKER', useValue: marker }]);

      expect(page.auth.currentUser?.uid).withContext("the client's signed-in account").toBe(page.uid);
      expect(TestBed.inject(AuthService).userId()).withContext("the page's account, the emulator's uid").toBe(page.uid);
      expect(TestBed.inject(Firestore)).withContext("the page's Firestore, the case's client").toBe(page.firestore);
      expect(TestBed.inject<unknown>('CASE_MARKER' as never)).withContext("the case's own provider").toBe(marker);
      expect(localStorage.getItem('home-account.exchangeRates')).withContext('the cached rates').toContain('"JPY":150');

      await setDoc(doc(page.firestore, `users/${page.uid}/helperNotes/first`), { name: 'Helper note' });
      const read = await TestBed.inject(FirestoreService).getDocument<{ name: string }>(`users/${page.uid}/helperNotes/first`);
      expect(read?.name).withContext("a document of the account's own, read through the page's service").toBe('Helper note');

      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/budgets?tab=goals');
      await waitOnPage('the Goals tab', () => !!document.querySelector('app-goals'), () => harness?.detectChanges());
      expect(TestBed.inject(Router).url).toBe('/budgets?tab=goals');
    },
    60000
  );

  it("lays a case's preferences over the account's: the welcome finished unless the case says not, and a switch the case turns on", async () => {
    page = await bringEmulatorPageOnline('emulator-page-plain');
    const plain = TestBed.inject(AuthService).currentUser()?.preferences;
    expect(plain?.onboardingCompleted).withContext('the welcome, with nothing asked').toBeTrue();
    await leaveEmulatorPage(page, undefined);
    page = undefined;
    TestBed.resetTestingModule();

    page = await bringEmulatorPageOnline('emulator-page-preferences', [], { onboardingCompleted: undefined, enableWeeklyRecap: true });
    const asked = TestBed.inject(AuthService).currentUser()?.preferences;
    expect(asked?.onboardingCompleted).withContext('the welcome, asked to be unfinished').toBeUndefined();
    expect(asked?.enableWeeklyRecap).withContext('the recap, turned on by the case').toBeTrue();
    expect(asked?.baseCurrency).withContext('a preference the case did not name').toBe(plain?.baseCurrency);
  }, 60000);

  it(
    'leaves once a write still out has been acknowledged, the routed page destroyed and the client deleted',
    async () => {
      page = await bringEmulatorPageOnline('emulator-page-leave');
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/budgets?tab=goals');
      await waitOnPage('the Goals tab', () => !!document.querySelector('app-goals'), () => harness?.detectChanges());
      const { app, firestore, uid } = page;

      let landed = false;
      void setDoc(doc(firestore, `users/${uid}/helperNotes/late`), { name: 'Late note' }).then(
        () => (landed = true)
      );
      expect(landed).withContext('the write, still out as the case leaves').toBeFalse();
      const left = page;
      const routed = harness;
      page = undefined;
      harness = undefined;

      await leaveEmulatorPage(left, routed);

      expect(landed).withContext('the write, acknowledged before the client went').toBeTrue();
      expect(document.querySelector('app-goals')).withContext('the routed page, in the document').toBeNull();
      expect(getApps().includes(app)).withContext("the case's client, still registered").toBeFalse();

    },
    60000
  );

  it(
    "leaves the dashboard only once the closed months' backfill it started has ended, its first read held half a second, so no read of it meets a deleted client",
    async () => {
      const errors = quietConsole('error', ['[InsightSnapshot]']);
      page = await bringEmulatorPageOnline('emulator-page-backfill');
      const backfill = TestBed.inject(InsightSnapshotService);
      const reads = TestBed.inject(FirestoreService);
      const read = reads.getCollectionFromServer.bind(reads);
      let asked = false;
      spyOn(reads, 'getCollectionFromServer').and.callFake(<T>(path: string, options?: QueryOptions): Promise<T[]> => {
        if (!path.endsWith('/insightSnapshots')) return read<T>(path, options);
        asked = true;
        return new Promise(resolve => setTimeout(resolve, 500)).then(() => read<T>(path, options));
      });
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/dashboard');
      await waitOnPage("the backfill's first read asked for", () => asked, () => harness?.detectChanges());
      expect(backfill.isGenerating()).withContext('the backfill, out as the case leaves').toBeTrue();
      const left = page;
      const routed = harness;
      page = undefined;
      harness = undefined;

      await leaveEmulatorPage(left, routed);

      expect(backfill.isGenerating()).withContext('the backfill, still out as the client went').toBeFalse();
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(consoleLines(errors, '[InsightSnapshot]')).withContext("the backfill's failure lines").toEqual([]);
    },
    60000
  );

  it(
    'shares one deadline between its two waits: after a backfill that ends 400 ms into a leave given one second, a write that is never acknowledged fails the leave by its own name inside that second, and the client is deleted all the same',
    async () => {
      page = await bringEmulatorPageOnline('emulator-page-deadline');
      const { app, firestore, uid } = page;
      await disableNetwork(firestore);
      void setDoc(doc(firestore, `users/${uid}/helperNotes/never`), { name: 'Never lands' }).catch(() => undefined);
      const began = Date.now();
      const stillOut = (): boolean => Date.now() < began + 400;
      spyOn(TestBed.inject(InsightSnapshotService), 'isGenerating').and.callFake(stillOut as Signal<boolean>);
      const left = page;
      page = undefined;

      await expectAsync(leaveEmulatorPage(left, undefined, 1000)).toBeRejectedWithError(
        "Timed out waiting for: the client's writes acknowledged"
      );

      expect(Date.now() - began)
        .withContext('milliseconds the leave took: a second each would be 1400 or more')
        .toBeLessThan(1300);
      expect(getApps().includes(app)).withContext("the case's client, still registered").toBeFalse();
    },
    60000
  );

  it('leaves quietly with nothing to leave, as after a case that failed before it came online', async () => {
    await expectAsync(leaveEmulatorPage(undefined, undefined)).toBeResolved();
  });
});
