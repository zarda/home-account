/**
 * The capture dialog reached from the desktop page's header add menu and the
 * phone's bottom nav, with the real router, Material overlays and the
 * emulators behind the page's reads. The last case deletes the Firebase app
 * while its injector is alive, teardown being off, for app.smoke.spec.ts's
 * reason, so the cases run in declaration order and none may follow it.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { MatDialog } from '@angular/material/dialog';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { MediaMatcher } from '@angular/cdk/layout';
import { BehaviorSubject } from 'rxjs';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { ThemeService } from '../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  FakeMediaMatcher,
  MockAuthService,
  createMockUser,
  keepTheThemeWhereFound,
  runAxe,
  summarizeViolations,
  withScheme,
  provideNoMotion
} from '../../core/services/testing';
import { BottomNavComponent } from '../../shared/layout/bottom-nav/bottom-nav.component';
import { DeviceService } from '../../core/services/device.service';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('Add entry points (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 60000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  /** The emulator's anonymous uid, which the mock user takes so the page's `users/{uid}/…` reads pass the isOwner rules. */
  let uid: string;
  let mockAuth: MockAuthService;
  let width$: BehaviorSubject<number>;

  const HINT_KEY = 'homeaccount.shortcuts-hint-dismissed';
  const shortcutsHint = (): HTMLElement | null =>
    document.querySelector<HTMLElement>('app-header .shortcuts-hint');

  function bodyText(): string {
    return document.body.textContent ?? '';
  }

  function menuItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]'));
  }

  async function waitFor(label: string, predicate: () => boolean, flush?: () => void, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      flush?.();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `entrypoints-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    const now = Timestamp.now();
    const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: 'Groceries',
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });
    await addDoc(collection(firestore, `users/${uid}/transactions`), {
      userId: uid,
      type: 'expense',
      categoryId: categoryRef.id,
      date: now,
      createdAt: now,
      updatedAt: now,
      isRecurring: false,
      amount: 6.4,
      currency: 'USD',
      amountInBaseCurrency: 6.4,
      exchangeRate: 1,
      description: 'Blue Bottle Coffee'
    });
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    localStorage.removeItem(HINT_KEY);
    mockAuth = new MockAuthService();
    width$ = new BehaviorSubject<number>(1440);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: MediaMatcher, useValue: new FakeMediaMatcher(width$) },
        {
          provide: DeviceService,
          useValue: { isMobile: () => true, supportsCameraCapture: () => true }
        },
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
  });

  it(
    'mobile bottom-nav action button opens the three-entry menu and reaches the capture dialog',
    async () => {
      const fixture = TestBed.createComponent(BottomNavComponent);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('button.action-button') as HTMLElement).click();
      await waitFor(
        'bottom-nav add menu',
        () => menuItems().length === 3,
        () => fixture.detectChanges()
      );
      const labels = menuItems().map(el => el.textContent ?? '');
      expect(labels[0]).toContain('transactions.addManually');
      expect(labels[1]).toContain('ai.scanReceipt');
      expect(labels[2]).toContain('import.importPhotos');

      menuItems()[1].click();
      await waitFor(
        'capture dialog from bottom nav',
        () => bodyText().includes('import.takePhoto') && bodyText().includes('import.multiSnapHint'),
        () => fixture.detectChanges()
      );

      TestBed.inject(MatDialog).closeAll();
      await waitFor(
        'dialog closed',
        () => !bodyText().includes('import.takePhoto'),
        () => fixture.detectChanges()
      );
      fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'keeps an add affordance when a phone rotates into landscape, with a phone user agent at every width',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/transactions');
      await waitFor(
        'transactions page with seeded data',
        () => bodyText().includes('transactions.title') && bodyText().includes('Blue Bottle Coffee'),
        () => harness.detectChanges()
      );

      const bottomNavShown = (): boolean => {
        const container = document.querySelector<HTMLElement>('.bottom-nav-container');
        return container !== null && getComputedStyle(container).display !== 'none';
      };
      const headerFab = (): HTMLElement | null =>
        document.querySelector<HTMLElement>('app-page-header button[mat-fab]');

      width$.next(430);
      harness.detectChanges();
      await waitFor('portrait bottom nav', bottomNavShown, () => harness.detectChanges());
      expect(headerFab()).withContext('portrait: no header FAB').toBeNull();
      expect(shortcutsHint()).withContext('portrait: no ? hint').toBeNull();

      width$.next(932);
      harness.detectChanges();
      await waitFor('landscape header FAB', () => headerFab() !== null, () =>
        harness.detectChanges()
      );
      expect(bottomNavShown()).withContext('landscape: bottom nav is gone').toBeFalse();
      expect(shortcutsHint()).withContext('landscape: no ? hint at a tablet width').toBeNull();

      const fab = headerFab()!;
      expect(fab.getBoundingClientRect().width)
        .withContext('a real target, not a sliver')
        .toBeGreaterThanOrEqual(48);

      fab.click();
      await waitFor(
        'landscape header add menu',
        () => menuItems().length === 3,
        () => harness.detectChanges()
      );
      TestBed.inject(MatDialog).closeAll();
      document.body.click();
      harness.detectChanges();

      harness.fixture.destroy();
      width$.next(1440);
    },
    SPEC_TIMEOUT
  );

  it(
    'desktop transactions page reaches the capture dialog through the header add menu',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/transactions');
      await waitFor(
        'transactions page with seeded data',
        () => bodyText().includes('transactions.title') && bodyText().includes('Blue Bottle Coffee'),
        () => harness.detectChanges()
      );

      const hint = shortcutsHint();
      expect(hint).withContext('the ? hint at 1440').not.toBeNull();
      const band = document.querySelector<HTMLElement>('app-header .header-toolbar')!.getBoundingClientRect();
      const box = hint!.getBoundingClientRect();
      const paletteButton = document
        .querySelector<HTMLElement>('app-header .palette-button')!
        .getBoundingClientRect();
      expect(box.top).withContext('hint top vs the header band').toBeGreaterThanOrEqual(band.top - 1);
      expect(box.bottom)
        .withContext('hint bottom vs the header band, so the Add button under it is never covered')
        .toBeLessThanOrEqual(band.bottom + 1);
      expect(box.right).withContext('hint end vs the palette button').toBeLessThanOrEqual(paletteButton.left + 1);
      const header = document.querySelector('app-header')!;
      for (const scheme of AUDIT_SCHEMES) {
        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          harness.detectChanges();
          expect(summarizeViolations(await runAxe(header)))
            .withContext(`axe-core (wcag2a, wcag2aa) violations in the header with the ? hint in the ${scheme} scheme`)
            .toEqual([]);
        });
      }

      const fab = document.querySelector<HTMLElement>('app-page-header button[mat-fab]');
      expect(fab).withContext('header add button').not.toBeNull();
      expect(fab!.getBoundingClientRect().width)
        .withContext('a real 48px target, not a sliver')
        .toBeGreaterThanOrEqual(48);
      fab!.click();
      await waitFor(
        'header add menu',
        () => menuItems().length === 3,
        () => harness.detectChanges()
      );
      expect(menuItems().map(el => el.textContent ?? '').join('|')).toContain('import.importFromCamera');

      menuItems()[1].click();
      await waitFor(
        'capture dialog from transactions page',
        () => bodyText().includes('import.takePhoto') && bodyText().includes('import.multiSnapHint'),
        () => harness.detectChanges()
      );

      TestBed.inject(MatDialog).closeAll();
      await waitFor(
        'dialog closed',
        () => !bodyText().includes('import.takePhoto'),
        () => harness.detectChanges()
      );

      await TestBed.inject(CurrencyService).ensureRatesLoaded();
      await new Promise(resolve => setTimeout(resolve, 500));

      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      await deleteApp(app);
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    SPEC_TIMEOUT
  );
});
