import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, Subject, map } from 'rxjs';
import { HeaderComponent } from './header.component';
import { AuthService } from '../../../core/services/auth.service';
import { PendingDeleteService } from '../../../core/services/pending-delete.service';
import { AiSearchDialogComponent } from '../../components/ai-search-dialog/ai-search-dialog.component';
import { CommandPaletteComponent } from '../../components/command-palette/command-palette.component';
import { User, UserPreferences } from '../../../models';
import { TranslationService } from '../../../core/services/translation.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { APP_BREAKPOINTS, AppBreakpointName } from '../../../core/layout/breakpoints';
import {
  AUDIT_SCHEMES,
  createTranslationStub,
  expectIndicatorInEveryPalette,
  provideNoMotion,
  provideNoPendingDelete,
  runAxe,
  styleRules,
  summarizeViolations,
  withTheme,
} from '../../../core/services/testing';
import { dialogSize } from '../../../core/config/dialog.config';

describe('HeaderComponent', () => {
  let component: HeaderComponent;
  let fixture: ComponentFixture<HeaderComponent>;
  let routerEvents: Subject<unknown>;
  let mockRouter: { events: Subject<unknown>; navigate: jasmine.Spy };
  let mockAuth: { currentUser: ReturnType<typeof signal<User | null>>; signOut: jasmine.Spy };
  let pendingDelete: { flushBeforeSignOut: jasmine.Spy };
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let viewport$: BehaviorSubject<BreakpointState>;

  const mobileViewport = (matches: boolean): BreakpointState => ({ matches, breakpoints: {} });

  function addScrollContainer(): { el: HTMLElement; setScrollTop: (v: number) => void } {
    const el = document.createElement('div');
    el.className = 'main-container';
    let value = 0;
    Object.defineProperty(el, 'scrollTop', {
      get: () => value,
      set: (v: number) => (value = v),
      configurable: true,
    });
    document.body.appendChild(el);
    return { el, setScrollTop: (v) => (value = v) };
  }

  beforeEach(async () => {
    routerEvents = new Subject<unknown>();
    mockRouter = { events: routerEvents, navigate: jasmine.createSpy('navigate') };
    mockAuth = {
      currentUser: signal<User | null>({ id: 'u1', displayName: 'Tester' } as User),
      signOut: jasmine.createSpy('signOut').and.resolveTo(undefined),
    };
    pendingDelete = { flushBeforeSignOut: jasmine.createSpy('flushBeforeSignOut').and.resolveTo(undefined) };
    viewport$ = new BehaviorSubject<BreakpointState>(mobileViewport(true));
    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: AuthService, useValue: mockAuth },
        { provide: PendingDeleteService, useValue: pendingDelete },
        { provide: MatDialog, useValue: mockDialog },
        { provide: BreakpointObserver, useValue: { observe: () => viewport$.asObservable() } },
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    })
      .overrideComponent(HeaderComponent, { set: { imports: [], template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    document.querySelectorAll('.main-container').forEach((el) => el.remove());
  });

  it('should create and expose the current user', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(component.currentUser()?.displayName).toBe('Tester');
  });

  it('opens the smart-search dialog', () => {
    component.openSearchDialog();
    expect(mockDialog.open).toHaveBeenCalledWith(AiSearchDialogComponent, {
      ...dialogSize('roomy'),
    });
  });

  it('isHidden reflects the inverse of visibility', () => {
    component.isVisible.set(true);
    expect(component.isHidden).toBeFalse();
    component.isVisible.set(false);
    expect(component.isHidden).toBeTrue();
  });

  it('resets visibility on navigation end', () => {
    const { el } = addScrollContainer();
    fixture.detectChanges();
    component.ngAfterViewInit();
    el.scrollTop = 200;
    component.isVisible.set(false);

    routerEvents.next(new NavigationEnd(1, '/dashboard', '/dashboard'));

    expect(component.isVisible()).toBeTrue();
    expect(el.scrollTop).toBe(0);
  });

  it('hides on scroll down and shows on scroll up (mobile)', () => {
    const { setScrollTop } = addScrollContainer();
    fixture.detectChanges();
    component.ngAfterViewInit();

    setScrollTop(100);
    component.evaluateScrollFrame();
    expect(component.isVisible()).toBeFalse();

    setScrollTop(50);
    component.evaluateScrollFrame();
    expect(component.isVisible()).toBeTrue();

    setScrollTop(5);
    component.evaluateScrollFrame();
    expect(component.isVisible()).toBeTrue();
  });

  it('never hides on tablet/desktop viewports', () => {
    viewport$.next(mobileViewport(false));
    const { setScrollTop } = addScrollContainer();
    fixture.detectChanges();
    component.ngAfterViewInit();

    setScrollTop(500);
    component.evaluateScrollFrame();
    expect(component.isVisible()).toBeTrue();
  });

  it('coalesces bursts of scroll events into one animation frame', () => {
    const { el, setScrollTop } = addScrollContainer();
    const rafSpy = spyOn(window, 'requestAnimationFrame').and.returnValue(1);
    fixture.detectChanges();
    component.ngAfterViewInit();

    setScrollTop(100);
    el.dispatchEvent(new Event('scroll'));
    el.dispatchEvent(new Event('scroll'));
    el.dispatchEvent(new Event('scroll'));

    expect(rafSpy).toHaveBeenCalledTimes(1);
  });

  it('ngAfterViewInit is a no-op when there is no scroll container', () => {
    fixture.detectChanges();
    expect(() => component.ngAfterViewInit()).not.toThrow();
  });

  it('logout signs out and routes to login', async () => {
    fixture.detectChanges();
    await component.logout();
    expect(mockAuth.signOut).toHaveBeenCalled();
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout signs out only once a waiting transaction delete is made real and has settled', async () => {
    let settled!: () => void;
    pendingDelete.flushBeforeSignOut.and.returnValue(new Promise<void>(resolve => (settled = resolve)));
    fixture.detectChanges();

    const done = component.logout();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(pendingDelete.flushBeforeSignOut).toHaveBeenCalledTimes(1);
    expect(mockAuth.signOut).withContext('while the delete settles').not.toHaveBeenCalled();
    expect(mockRouter.navigate).not.toHaveBeenCalled();

    settled();
    await done;
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('cleans up subscriptions and listeners on destroy', () => {
    const { el } = addScrollContainer();
    fixture.detectChanges();
    component.ngAfterViewInit();
    const removeSpy = spyOn(el, 'removeEventListener').and.callThrough();

    fixture.destroy();

    expect(removeSpy).toHaveBeenCalledWith('scroll', jasmine.any(Function));
  });
});

describe('HeaderComponent, keyboard focus inside the phone header a downward scroll took off screen', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let component: HeaderComponent;
  let scrollTop = 0;
  let pageControl: HTMLButtonElement;

  const host = () => fixture.nativeElement as HTMLElement;
  const control = (selector: string) => host().querySelector(selector) as HTMLButtonElement;

  /** Whether the header is on screen, read from the host class its stylesheet moves it off screen by. */
  function shown(): boolean {
    fixture.detectChanges();
    return !host().classList.contains('scrolled-away');
  }

  /** The page's scroll as the header reads it: its frame, run as the existing cases run it. */
  function scrollTo(y: number): void {
    scrollTop = y;
    component.evaluateScrollFrame();
  }

  /** Focuses `target` as a key press does: FocusMonitor records the keyboard, and the browser draws its focus indicator. */
  function focus(target: HTMLElement): void {
    TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
    expect(document.activeElement).withContext('focus took').toBe(target);
    expect(target.matches(':focus-visible')).withContext('the focus indicator shows, as after a key press').toBeTrue();
  }

  /**
   * Focuses `target` as Material hands focus back to the User menu's button when its menu closes after a
   * tap: through FocusMonitor with the touch as the origin, and with no focus indicator drawn. Karma's
   * events are untrusted and never reach the browser's own heuristic, so `focusVisible: false` gives the
   * button the state a tap leaves it in.
   */
  function focusAsAfterATap(target: HTMLElement): void {
    const noIndicator: FocusOptions = { focusVisible: false };
    TestBed.inject(FocusMonitor).focusVia(target, 'touch', noIndicator);
    expect(document.activeElement).withContext('focus took').toBe(target);
    expect(target.matches(':focus-visible')).withContext('no focus indicator, as after a tap').toBeFalse();
  }

  beforeEach(async () => {
    scrollTop = 0;
    const page = document.createElement('div');
    page.className = 'main-container';
    Object.defineProperty(page, 'scrollTop', { get: () => scrollTop, set: (v: number) => (scrollTop = v), configurable: true });
    pageControl = document.createElement('button');
    pageControl.textContent = 'A control on the page';
    page.appendChild(pageControl);
    document.body.appendChild(page);

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser: signal<User | null>({ id: 'u1', displayName: 'Tester' } as User), signOut: jasmine.createSpy('signOut') },
        },
        provideNoPendingDelete(),
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        {
          provide: BreakpointObserver,
          useValue: {
            observe: (query: string) =>
              new BehaviorSubject<BreakpointState>({ matches: query === APP_BREAKPOINTS.mobile, breakpoints: {} }).asObservable(),
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    scrollTo(200);
    expect(shown()).withContext('a phone scrolled down past 64px takes the header off screen').toBeFalse();
  });

  afterEach(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    document.querySelectorAll('.main-container').forEach(el => el.remove());
  });

  it('is marked off screen by a class of its own, scrolled-away, and never by hidden, the name of a display utility', () => {
    expect(host().classList.contains('scrolled-away')).withContext('scrolled-away, off screen').toBeTrue();
    expect(host().classList.contains('hidden')).withContext('hidden, off screen').toBeFalse();

    focus(control('.menu-button'));
    fixture.detectChanges();
    expect(host().classList.contains('scrolled-away')).withContext('scrolled-away, back on screen').toBeFalse();
    expect(host().classList.contains('hidden')).withContext('hidden, back on screen').toBeFalse();
  });

  it('stays laid out off screen with no inline style, its display block on a page whose global stylesheet answers the name hidden with display: none', () => {
    const utility = document.createElement('div');
    utility.className = 'hidden';
    document.body.appendChild(utility);
    const utilityDisplay = getComputedStyle(utility).display;
    utility.remove();
    expect(utilityDisplay).withContext("the display the page's global stylesheet gives an element whose class is the word hidden").toBe('none');

    expect(host().getAttribute('style')).withContext("the host's inline style").toBeNull();
    expect(getComputedStyle(host()).display).withContext("the off-screen host's computed display").toBe('block');
  });

  it("is moved off screen by a rule of its own stylesheet, the page's only rule for scrolled-away", () => {
    const naming = styleRules()
      .map(({ rule }) => rule.selectorText)
      .filter(selector => selector.includes('scrolled-away'));

    expect(naming.length).withContext('rules that name scrolled-away').toBeGreaterThan(0);
    expect(naming.filter(selector => !/^\.scrolled-away\[_nghost-[^\]]+\]$/.test(selector)))
      .withContext("rules that name scrolled-away outside the header's own host selector")
      .toEqual([]);
  });

  it('comes back on screen when keyboard focus enters it', () => {
    focus(control('.menu-button'));

    expect(shown()).withContext('Toggle sidebar holds focus').toBeTrue();
  });

  it('stays on screen through a further downward scroll while focus is inside it, as it moves between its controls', () => {
    focus(control('.palette-button'));
    scrollTo(400);
    expect(shown()).withContext('Command Palette holds focus, scrolled to 400').toBeTrue();

    focus(control('.user-menu-button'));
    scrollTo(600);
    expect(shown()).withContext('User menu holds focus, scrolled to 600').toBeTrue();
  });

  it('goes off screen again on a downward scroll once focus has left it', () => {
    focus(control('.user-menu-button'));
    expect(shown()).withContext('User menu holds focus').toBeTrue();

    focus(pageControl);
    scrollTo(400);
    expect(shown()).withContext('focus back on the page, scrolled down to 400').toBeFalse();
  });

  it('goes off screen on a downward scroll while focus a tap handed back to the User menu is inside it, as that focus shows no indicator', () => {
    focusAsAfterATap(control('.user-menu-button'));
    expect(shown()).withContext('focus entering it brings it back').toBeTrue();

    scrollTo(400);
    expect(shown()).withContext('the User menu holds focus a tap handed back, scrolled down to 400').toBeFalse();

    scrollTo(300);
    expect(shown()).withContext('an upward scroll brings it back').toBeTrue();
  });
});

describe('HeaderComponent, through its own template', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let component: HeaderComponent;
  let auth: { currentUser: ReturnType<typeof signal<User | null>>; signOut: jasmine.Spy };
  let dialog: jasmine.SpyObj<MatDialog>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;

  /** The user menu renders into the CDK overlay, outside the fixture. */
  function openUserMenu(): HTMLElement {
    (el().querySelector('.user-menu-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    return document.querySelector('.mat-mdc-menu-panel') as HTMLElement;
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  beforeEach(async () => {
    auth = {
      currentUser: signal<User | null>({
        id: 'u1', displayName: 'Tester', email: 'tester@example.com',
      } as User),
      signOut: jasmine.createSpy('signOut').and.resolveTo(undefined),
    };
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        provideNoPendingDelete(),
        { provide: MatDialog, useValue: dialog },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} }).asObservable() },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
  });

  it('names the app and labels its two always-present controls', () => {
    fixture.detectChanges();

    expect(text('.app-title')).toBe('app.title');
    expect(el().querySelector('.menu-button')?.getAttribute('aria-label')).toBe('common.toggleSidebar');
    expect(el().querySelector('[aria-label="aiSearch.title"]')).not.toBeNull();
  });

  it('flips the menu icon to match the sidebar it controls', () => {
    fixture.componentRef.setInput('isSidebarOpen', false);
    fixture.detectChanges();
    expect(text('.menu-button mat-icon')).toBe('menu');

    fixture.componentRef.setInput('isSidebarOpen', true);
    fixture.detectChanges();
    expect(text('.menu-button mat-icon')).toBe('menu_open');
  });

  it('says whether the sidebar it toggles is open, not only by its glyph', () => {
    const toggle = () => el().querySelector('.menu-button');

    fixture.componentRef.setInput('isSidebarOpen', false);
    fixture.detectChanges();
    expect(toggle()?.getAttribute('aria-expanded')).withContext('the toggle, its sidebar shut').toBe('false');

    fixture.componentRef.setInput('isSidebarOpen', true);
    fixture.detectChanges();
    expect(toggle()?.getAttribute('aria-expanded')).withContext('the toggle, its sidebar open').toBe('true');

    fixture.componentRef.setInput('isSidebarOpen', false);
    fixture.detectChanges();
    expect(toggle()?.getAttribute('aria-expanded')).withContext('the toggle, its sidebar shut again').toBe('false');
    expect(toggle()?.getAttribute('aria-label')).withContext("the toggle's name, which stays one name either way").toBe('common.toggleSidebar');
  });

  it('emits the sidebar toggle from its own button', () => {
    let toggled = 0;
    component.toggleSidebar.subscribe(() => (toggled += 1));
    fixture.detectChanges();

    (el().querySelector('.menu-button') as HTMLButtonElement).click();

    expect(toggled).toBe(1);
  });

  it('opens the search dialog from its own button', () => {
    fixture.detectChanges();

    (el().querySelector('[aria-label="aiSearch.title"]') as HTMLButtonElement).click();

    expect(dialog.open).toHaveBeenCalledWith(AiSearchDialogComponent, jasmine.anything());
  });

  it('falls back to a generic icon when the avatar photo fails to load', () => {
    auth.currentUser.set({
      id: 'u1', displayName: 'Tester', email: 'tester@example.com',
      photoURL: 'https://example.invalid/missing.png',
    } as User);
    fixture.detectChanges();

    const avatar = el().querySelector('img.user-avatar') as HTMLImageElement;
    expect(avatar).not.toBeNull();

    avatar.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(el().querySelector('img.user-avatar'))
      .withContext('the avatar <img>, gone after a real error event on it: the one way its fallback is reached')
      .toBeNull();
    expect(text('.user-menu-button mat-icon')).toBe('account_circle');
  });

  it('describes the avatar photo as a profile photo, whatever the account is called', () => {
    for (const displayName of ['Tester', '', 'User']) {
      auth.currentUser.set({
        id: 'u1', displayName, email: 'tester@example.com',
        photoURL: 'https://example.invalid/me.png',
      } as User);
      fixture.detectChanges();

      expect((el().querySelector('img.user-avatar') as HTMLImageElement).alt)
        .withContext(JSON.stringify(displayName))
        .toBe('settings.profilePhotoAlt');
    }
  });

  it('shows the generic icon when the account carries no photo at all', () => {
    fixture.detectChanges();

    expect(el().querySelector('img.user-avatar')).toBeNull();
    expect(text('.user-menu-button mat-icon')).toBe('account_circle');
  });

  it('drops the whole user menu when nobody is signed in', () => {
    auth.currentUser.set(null);
    fixture.detectChanges();

    expect(el().querySelector('.user-menu-button')).toBeNull();
    expect(el().querySelector('.menu-button')).not.toBeNull();
  });

  it('carries the account into the menu, with settings and sign-out', () => {
    fixture.detectChanges();

    const panel = openUserMenu();
    expect(panel.querySelector('.user-name')?.textContent?.trim()).toBe('Tester');
    expect(panel.querySelector('.user-email')?.textContent?.trim()).toBe('tester@example.com');

    const items = Array.from(panel.querySelectorAll('button[mat-menu-item]')) as HTMLButtonElement[];
    expect(items.map(b => b.textContent?.trim())).toEqual([
      'settingscommon.settings',
      'logoutauth.signOut',
    ]);
    expect(items[0].getAttribute('routerlink')).toBe('/settings');
  });

  for (const displayName of ['', '   ', '　']) {
    it(`names an account whose name is ${JSON.stringify(displayName)} by the word the catalog writes`, () => {
      auth.currentUser.set({ id: 'u1', displayName, email: 'tester@example.com' } as User);
      fixture.detectChanges();

      const panel = openUserMenu();

      expect(panel.querySelector('.user-name')?.textContent?.trim()).toBe('common.unnamedAccount');
      expect(panel.querySelector('.user-email')?.textContent?.trim()).toBe('tester@example.com');
    });
  }

  it('names an account stored as "User" by that name, as any other (pin)', () => {
    auth.currentUser.set({ id: 'u1', displayName: 'User', email: 'tester@example.com' } as User);
    fixture.detectChanges();

    expect(openUserMenu().querySelector('.user-name')?.textContent?.trim()).toBe('User');
  });

  it('signs out from the menu item a user actually clicks', async () => {
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture.detectChanges();

    const panel = openUserMenu();
    (Array.from(panel.querySelectorAll('button[mat-menu-item]')) as HTMLButtonElement[])[1].click();
    for (let i = 0; i < 5; i++) await Promise.resolve();

    expect(auth.signOut)
      .withContext("signOut, reached once the waiting transaction delete's flush, a promise, has settled")
      .toHaveBeenCalled();
  });
});

describe('HeaderComponent, the account name when the language switches', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  it('says the word again in the new language (pin)', async () => {
    const lang = signal('en');
    const auth = {
      currentUser: signal<User | null>({ id: 'u1', displayName: '', email: 'tester@example.com' } as User),
      signOut: jasmine.createSpy('signOut').and.resolveTo(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        provideNoPendingDelete(),
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} }).asObservable() },
        },
        { provide: TranslationService, useValue: createTranslationStub({ t: (key: string) => `${lang()}|${key}` }) },
        provideNoMotion(),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.user-menu-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const name = () => document.querySelector('.mat-mdc-menu-panel .user-name')?.textContent?.trim();

    expect(name()).toBe('en|common.unnamedAccount');

    lang.set('ja');
    fixture.detectChanges();

    expect(name()).toBe('ja|common.unnamedAccount');
  });
});

describe('HeaderComponent, the palette button and the ? hint (#446)', () => {
  const HINT_KEY = 'homeaccount.shortcuts-hint-dismissed';

  let fixture: ComponentFixture<HeaderComponent>;
  let width$: BehaviorSubject<AppBreakpointName>;
  let dialog: { openDialogs: unknown[]; open: jasmine.Spy };
  let paletteRef: { close: jasmine.Spy; afterClosed: () => Subject<undefined> };

  const el = () => fixture.nativeElement as HTMLElement;
  const hint = () => el().querySelector<HTMLElement>('.shortcuts-hint');
  const paletteButton = () => el().querySelector<HTMLButtonElement>('.palette-button');
  const dismissButton = () => el().querySelector<HTMLButtonElement>('.shortcuts-hint-dismiss');

  function observe(query: string | string[]) {
    const queries = Array.isArray(query) ? query : [query];
    return width$.pipe(
      map(width => {
        const breakpoints = Object.fromEntries(queries.map(q => [q, q === APP_BREAKPOINTS[width]]));
        return { matches: Object.values(breakpoints).some(Boolean), breakpoints };
      })
    );
  }

  function create(): void {
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  }

  /** Destroys the header and mounts a new one, as a reload would. */
  function recreate(): void {
    fixture.destroy();
    create();
  }

  function at(width: AppBreakpointName): void {
    width$.next(width);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.removeItem(HINT_KEY);
    width$ = new BehaviorSubject<AppBreakpointName>('desktop');
    const closed$ = new Subject<undefined>();
    paletteRef = { close: jasmine.createSpy('close'), afterClosed: () => closed$ };
    dialog = {
      openDialogs: [],
      open: jasmine.createSpy('open').and.callFake(() => {
        dialog.openDialogs = [paletteRef];
        return paletteRef;
      }),
    };

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<User | null>({ id: 'u1', displayName: 'Tester' } as User),
            signOut: jasmine.createSpy('signOut'),
          },
        },
        provideNoPendingDelete(),
        { provide: MatDialog, useValue: dialog },
        { provide: BreakpointObserver, useValue: { observe } },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem(HINT_KEY);
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  it('opens the plain palette through the shortcut service', () => {
    create();
    const shortcuts = TestBed.inject(KeyboardShortcutService);
    const open = spyOn(shortcuts, 'openPalette').and.callThrough();

    expect(paletteButton()?.getAttribute('aria-label')).toBe('palette.title');
    expect(paletteButton()?.getAttribute('aria-haspopup')).toBe('dialog');
    paletteButton()!.click();

    expect(open).toHaveBeenCalledTimes(1);
    expect(dialog.open).toHaveBeenCalledOnceWith(CommandPaletteComponent, {
      ...dialogSize('roomy'),
    });
    shortcuts.handlePaletteHotkey(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    expect(paletteRef.close).toHaveBeenCalledTimes(1);
  });

  it('keeps the button at every width: it is the only door a touch screen has', () => {
    create();
    for (const width of ['mobile', 'tablet', 'desktop'] as const) {
      at(width);
      expect(paletteButton()).withContext(width).not.toBeNull();
    }
  });

  it('shows the hint at desktop while its key is absent', () => {
    create();

    expect(hint()).not.toBeNull();
    expect(hint()!.textContent).toContain('shortcuts.hint');
    expect(dismissButton()?.getAttribute('aria-label')).toBe('shortcuts.hintDismiss');
  });

  it('stands the hint down while the single-key shortcuts are off, without retiring it, and keeps the button', () => {
    const currentUser = TestBed.inject(AuthService).currentUser as WritableSignal<User | null>;
    const accountWith = (preferences: Partial<UserPreferences>): User =>
      ({ id: 'u1', displayName: 'Tester', preferences }) as User;
    currentUser.set(accountWith({ characterShortcuts: false }));
    create();

    expect(hint()).withContext('a hint for a key that does nothing').toBeNull();
    expect(paletteButton()).withContext('the palette button, which no switch turns off').not.toBeNull();

    currentUser.set(accountWith({ characterShortcuts: true }));
    fixture.detectChanges();

    expect(hint()).withContext('the keys turned back on').not.toBeNull();
    expect(localStorage.getItem(HINT_KEY)).withContext('never retired').toBeNull();
  });

  it('hides the hint at tablet and phone widths without retiring it', () => {
    create();

    at('tablet');
    expect(hint()).withContext('tablet').toBeNull();
    at('mobile');
    expect(hint()).withContext('phone').toBeNull();
    at('desktop');
    expect(hint()).withContext('back at desktop').not.toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('retires the hint for good when it is dismissed', () => {
    create();

    dismissButton()!.click();
    fixture.detectChanges();

    expect(hint()).toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBe('true');
    recreate();
    expect(hint()).withContext('after a re-create').toBeNull();
  });

  it("gives the hint's dismiss a 40px target inside the toolbar, its focus indicator whole in every palette", () => {
    create();
    const dismiss = dismissButton();
    expect(dismiss).withContext('the dismiss renders').not.toBeNull();
    if (!dismiss) return;

    const box = dismiss.getBoundingClientRect();
    expect(box.width).withContext('width vs the 40px floor').toBeGreaterThanOrEqual(40);
    expect(box.height).withContext('height vs the 40px floor').toBeGreaterThanOrEqual(40);
    const band = el().querySelector('.header-toolbar')!.getBoundingClientRect();
    const tip = hint()!.getBoundingClientRect();
    expect(tip.top).withContext('the hint inside the toolbar, top').toBeGreaterThanOrEqual(band.top);
    expect(tip.bottom).withContext('the hint inside the toolbar, bottom').toBeLessThanOrEqual(band.bottom);
    expectIndicatorInEveryPalette(dismiss, "the hint's dismiss");
  });

  it('hands focus to the palette button when the hint is dismissed, so a keyboard keeps its place', () => {
    create();

    dismissButton()!.focus();
    dismissButton()!.click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(paletteButton());
  });

  it('retires the hint for good once the button opens the palette', () => {
    create();

    paletteButton()!.click();
    fixture.detectChanges();

    expect(hint()).toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBe('true');
    recreate();
    expect(hint()).withContext('after a re-create').toBeNull();
  });

  it('retires the hint once ? opens the palette, too', () => {
    create();
    const question = new KeyboardEvent('keydown', { key: '?', shiftKey: true, cancelable: true });
    Object.defineProperty(question, 'target', { value: document.body });

    TestBed.inject(KeyboardShortcutService).handleHelpHotkey(question);
    fixture.detectChanges();

    expect(hint()).toBeNull();
    expect(localStorage.getItem(HINT_KEY)).toBe('true');
  });

  it('shows no hint, and still renders, when storage throws on read', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError(new DOMException('denied', 'SecurityError'));

    expect(() => create()).not.toThrow();
    expect(hint()).toBeNull();
    expect(paletteButton()).not.toBeNull();
  });

  it('still hides a dismissed hint when storage throws on write', () => {
    create();
    spyOn(Storage.prototype, 'setItem').and.throwError(new DOMException('full', 'QuotaExceededError'));

    expect(() => {
      dismissButton()!.click();
      fixture.detectChanges();
    }).not.toThrow();
    expect(hint()).toBeNull();
  });

  it('passes the axe sweep with the hint showing, in both schemes', async () => {
    create();
    document.body.appendChild(el());
    expect(hint()).withContext('the hint under audit').not.toBeNull();

    try {
      for (const scheme of AUDIT_SCHEMES) {
        await withTheme(scheme, async () => {
          expect(summarizeViolations(await runAxe(el())))
            .withContext(`${scheme} scheme`)
            .toEqual([]);
        });
      }
    } finally {
      el().remove();
    }
  });
});

describe("HeaderComponent, focus after a palette opened from the hint's own dismiss (#446)", () => {
  const HINT_KEY = 'homeaccount.shortcuts-hint-dismissed';

  let fixture: ComponentFixture<HeaderComponent>;

  const el = () => fixture.nativeElement as HTMLElement;
  const hint = () => el().querySelector<HTMLElement>('.shortcuts-hint');
  const paletteButton = () => el().querySelector<HTMLButtonElement>('.palette-button');
  const dismissButton = () => el().querySelector<HTMLButtonElement>('.shortcuts-hint-dismiss');

  /** A key the layout's host listener would hand on, as the dismiss received it. */
  function pressedOnDismiss(init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: dismissButton() });
    return event;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.removeItem(HINT_KEY);
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<User | null>({ id: 'u1', displayName: 'Tester' } as User),
            signOut: jasmine.createSpy('signOut'),
          },
        },
        provideNoPendingDelete(),
        {
          provide: BreakpointObserver,
          useValue: {
            observe: (query: string | string[]) => {
              const queries = Array.isArray(query) ? query : [query];
              const matches = queries.includes(APP_BREAKPOINTS.desktop);
              return new BehaviorSubject<BreakpointState>({ matches, breakpoints: {} });
            },
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    localStorage.removeItem(HINT_KEY);
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  const doors: [string, (shortcuts: KeyboardShortcutService) => void][] = [
    ['?', shortcuts => shortcuts.handleHelpHotkey(pressedOnDismiss({ key: '?', shiftKey: true }))],
    ['Ctrl+K', shortcuts => shortcuts.handlePaletteHotkey(pressedOnDismiss({ key: 'k', ctrlKey: true }))],
  ];

  for (const [door, press] of doors) {
    it(`hands focus to the palette button when ${door} on the dismiss opens a palette that then closes`, async () => {
      expect(hint()).withContext('the hint at desktop').not.toBeNull();
      dismissButton()!.focus();

      press(TestBed.inject(KeyboardShortcutService));
      await render();
      expect(hint()).withContext('retired as the palette opened, and its dismiss with it').toBeNull();

      TestBed.inject(MatDialog).closeAll();
      await render();

      expect(document.activeElement).toBe(paletteButton());
    });
  }

  it('leaves focus to return where it was when the palette opens from anywhere else', async () => {
    const menuButton = el().querySelector<HTMLButtonElement>('.menu-button')!;
    menuButton.focus();
    const chord = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(chord, 'target', { value: menuButton });

    TestBed.inject(KeyboardShortcutService).handlePaletteHotkey(chord);
    await render();
    TestBed.inject(MatDialog).closeAll();
    await render();

    expect(document.activeElement).toBe(menuButton);
  });
});
