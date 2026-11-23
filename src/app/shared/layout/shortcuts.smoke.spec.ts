// Shortcuts smoke test (#446): '?' pressed on a desktop-width shell opens the
// command palette on its Shortcuts section, in the real overlay, through the
// real host binding, service and dialog; the open panel passes the axe sweep
// in both schemes; and Escape closes it.
//
// Unit specs prove each link alone: the layout spec dispatches '?' against a
// spy, the service spec opens a fake MatDialog, and the palette spec renders
// outside any dialog. Only the shell shows them joined, with Material's
// dialog chrome around the section the pass scores.
//
// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages) — see app.smoke.spec.ts for why the copies must match.
//
// Runs only under the emulators:
//   npm run smoke
//
// Notes:
// - i18n JSON is not served by the Karma asset config, so `| translate`
//   renders raw keys — assertions match keys, never copy.
// - The spec deletes the Firebase app while its injector is alive (teardown
//   is disabled) — no spec may run after it, hence random: false.
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { MediaMatcher } from '@angular/cdk/layout';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, Firestore } from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { BehaviorSubject } from 'rxjs';
import { provideAppCharts } from '../../core/config/chart.config';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { ThemeService } from '../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  MockAuthService,
  createMockUser,
  expectEachContrastScored,
  keepTheThemeWhereFound,
  runAxe,
  summarizeViolations,
  withScheme,
  provideNoMotion,
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

/**
 * A viewport width standing in for the device (add-entrypoints.smoke.spec.ts
 * has the original). Width features are answered from that width, which is
 * the app's breakpoint scale, and any query with no width feature in it
 * (reduced motion, forced colours) is handed to the real matcher rather than
 * silently answered "no match".
 */
class FakeMediaMatcher {
  constructor(private readonly width$: BehaviorSubject<number>) {}

  private evaluate(query: string, width: number): boolean {
    const mins = [...query.matchAll(/\(min-width:\s*([\d.]+)px\)/g)];
    const maxes = [...query.matchAll(/\(max-width:\s*([\d.]+)px\)/g)];
    if (mins.length === 0 && maxes.length === 0) {
      return window.matchMedia(query).matches;
    }
    return (
      mins.every(m => width >= parseFloat(m[1])) && maxes.every(m => width <= parseFloat(m[1]))
    );
  }

  matchMedia(query: string): MediaQueryList {
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const evaluate = (width: number) => this.evaluate(query, width);
    const width$ = this.width$;

    width$.subscribe(width => {
      const event = { media: query, matches: evaluate(width) } as MediaQueryListEvent;
      listeners.forEach(fn => fn(event));
    });

    return {
      media: query,
      get matches() {
        return evaluate(width$.value);
      },
      addListener: (fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeListener: (fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn)
    } as unknown as MediaQueryList;
  }
}

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('Shortcuts (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 60000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let mockAuth: MockAuthService;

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

  const overlay = () => document.querySelector<HTMLElement>('.cdk-overlay-container');
  const palette = () => overlay()?.querySelector<HTMLElement>('app-command-palette') ?? null;
  const panel = () => overlay()?.querySelector<HTMLElement>('.mat-mdc-dialog-surface') ?? null;
  const shortcuts = () => palette()?.querySelector<HTMLElement>('.palette-shortcuts') ?? null;
  const contentArea = () => palette()?.querySelector<HTMLElement>('.palette-content') ?? null;

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `shortcuts-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterEach(() => {
    overlay()?.remove();
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    mockAuth = new MockAuthService();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        // The OS-level matcher is faked, never BreakpointObserver itself, so
        // the shell's own breakpoint logic decides it is on a desktop.
        { provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(1440)) },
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
    "opens the palette on its Shortcuts section from '?', passes the axe sweep, and closes on Escape",
    async () => {
      // The mock user's id must match the emulator uid so users/{uid}/… reads
      // pass the isOwner Firestore rules.
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/about');
      await waitFor(
        'the about page inside the shell',
        () => !!document.querySelector('app-main-layout app-about')
          && (document.body.textContent ?? '').includes('about.title'),
        () => harness.detectChanges()
      );
      expect(palette()).withContext('no palette before the key').toBeNull();

      // US layout: '?' is Shift+/. Dispatched on the body, as a key pressed
      // with nothing focused reaches the document.
      const question = new KeyboardEvent('keydown', {
        key: '?',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(question);
      expect(question.defaultPrevented).withContext('the key is claimed').toBeTrue();

      await waitFor('the Shortcuts section in the overlay', () => !!shortcuts(), () => harness.detectChanges());

      const titles = Array.from(
        palette()!.querySelectorAll('.palette-section-title'),
        title => title.textContent?.trim()
      );
      expect(titles[0]).withContext('the palette opens on the section').toBe('palette.sectionShortcuts');
      expect(shortcuts()!.querySelectorAll('dl kbd').length).withContext('its keys').toBeGreaterThan(0);

      const content = contentArea()!;
      const surface = panel()!;
      const clip = content.getBoundingClientRect();
      const fold = Math.min(clip.bottom, surface.getBoundingClientRect().bottom, window.innerHeight);
      const sectionEnd = () => shortcuts()!.getBoundingClientRect().bottom;
      const openedAt = content.scrollTop;
      expect(openedAt).withContext('the content area, at its top as the palette opens').toBe(0);
      expect(surface.scrollHeight)
        .withContext('the panel, never scrolled as a whole: the content area is the one scroller, so the header stays in view and a row under the fold is reached by scrolling the content')
        .toBeLessThanOrEqual(surface.clientHeight + 1);
      expect(shortcuts()!.getBoundingClientRect().top)
        .withContext("the Shortcuts section's top, inside the content area as the palette opens: the section leads, so a reader meets it unscrolled")
        .toBeGreaterThanOrEqual(clip.top);
      expect(shortcuts()!.getBoundingClientRect().top)
        .withContext("the Shortcuts section's top, above the content area's fold as the palette opens, so it is in view unscrolled")
        .toBeLessThan(fold);
      expect(shortcuts()!.querySelector('.palette-section-title')!.getBoundingClientRect().bottom)
        .withContext("the section's title, whole inside the content area, the panel and the window as the palette opens")
        .toBeLessThanOrEqual(fold);

      const themes = TestBed.inject(ThemeService);
      try {
        let stop = openedAt;
        if (content.scrollHeight > content.clientHeight) {
          expect(getComputedStyle(content).overflowY)
            .withContext('the content area holds more than it shows, so it is one a reader can scroll: a row past its bottom is reached that way or not at all')
            .toMatch(/^(auto|scroll)$/);
          stop = openedAt + Math.max(0, Math.ceil(sectionEnd() - fold));
          expect(content.scrollHeight - content.clientHeight)
            .withContext("how far the content area can scroll, against the scroll that brings the section's end into view")
            .toBeGreaterThanOrEqual(stop);
          content.scrollTo({ top: stop, behavior: 'instant' });
          expect(content.scrollTop).withContext("the content area, scrolled to the section's end").toBe(stop);
        }
        expect(sectionEnd())
          .withContext("the Shortcuts section's end, whole inside the content area, the panel and the window once the content is scrolled to it")
          .toBeLessThanOrEqual(fold);
        expect(shortcuts()!.getBoundingClientRect().top)
          .withContext("the section's top, still inside the content area there, so the whole section is in view for the pass below: axe leaves what its scroller hides unscored, and a reader would not see it")
          .toBeGreaterThanOrEqual(clip.top);

        for (const scheme of AUDIT_SCHEMES) {
          await withScheme(themes, scheme, async () => {
            harness.detectChanges();
            expect(content.scrollTop).withContext(`the content area, still at the section's end in the ${scheme} scheme`).toBe(stop);
            expect(summarizeViolations(await runAxe(panel()!)))
              .withContext(`axe-core (wcag2a, wcag2aa) violations in the palette panel in the ${scheme} scheme, scrolled to show the whole Shortcuts section`)
              .toEqual([]);
            await expectEachContrastScored(Array.from(
              shortcuts()!.querySelectorAll('.shortcut-row'),
              (row, i) => [row.querySelector('.shortcut-label')!, `the Shortcuts section's row ${i + 1} label in the ${scheme} scheme, at the section's end`] as const
            ));
          });
        }

        content.scrollTo({ top: openedAt, behavior: 'instant' });
        const search = palette()!.querySelector<HTMLInputElement>('.palette-search input')!;
        expect(document.activeElement)
          .withContext('focus in the search box, where the palette puts it as it opens, with the content area back at its top')
          .toBe(search);
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        expect(document.activeElement)
          .withContext('ArrowDown from the search box, on the first command: the Shortcuts section holds nothing focusable, so a keyboard reader passes it')
          .toBe(palette()!.querySelector('.palette-item'));
        expect(sectionEnd())
          .withContext("the Shortcuts section's end, inside the content area, the panel and the window once focus moves past the section: the content area is scrolled by the focus move alone, as it is for a reader with no pointer")
          .toBeLessThanOrEqual(fold);
        expect(fold - (content.scrollTop - openedAt))
          .withContext("the line the content area's fold drew across the section at open, still inside the content area after that focus move, so all that lay under it comes into view together rather than scrolled past")
          .toBeGreaterThanOrEqual(clip.top);
        search.focus();
      } finally {
        content.scrollTo({ top: openedAt, behavior: 'instant' });
      }
      expect(content.scrollTop).withContext('the content area, back where the palette opened it').toBe(openedAt);

      // The CDK dialog reads keyCode for Escape.
      const target = (document.activeElement as HTMLElement | null) ?? document.body;
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true })
      );
      await waitFor('the palette closed', () => !palette(), () => harness.detectChanges());

      // Drain the exchange-rate initialization chain before teardown (see
      // app.smoke.spec.ts), then shut down while this spec's injector is alive.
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
