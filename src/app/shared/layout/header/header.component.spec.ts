import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, Subject, map } from 'rxjs';
import { HeaderComponent } from './header.component';
import { AuthService } from '../../../core/services/auth.service';
import { PageArrivalService } from '../../../core/services/page-arrival.service';
import { PendingDeleteService } from '../../../core/services/pending-delete.service';
import { AiSearchDialogComponent } from '../../components/ai-search-dialog/ai-search-dialog.component';
import { CommandPaletteComponent } from '../../components/command-palette/command-palette.component';
import { User, UserPreferences } from '../../../models';
import { TranslationService } from '../../../core/services/translation.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { APP_BREAKPOINTS, AppBreakpointName } from '../../../core/layout/breakpoints';
import {
  AUDIT_SCHEMES,
  afterTwoFrames,
  createTranslationStub,
  expectIndicatorInEveryPalette,
  expectTapsWithin,
  keepThePageWhereFound,
  provideNoMotion,
  provideNoPendingDelete,
  runAxe,
  settleAnimations,
  styleRules,
  summarizeViolations,
  withTheme,
  needsMotion,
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
  let arrivalClaimed: boolean;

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
    arrivalClaimed = false;

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: PageArrivalService, useValue: { landsItself: () => arrivalClaimed } },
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

  it('holds its tooltips from the moment it leaves, and still while it is on its way back', () => {
    expect(component.tooltipsHeld()).withContext('on screen, never moved').toBeFalse();

    component.isVisible.set(false);
    expect(component.tooltipsHeld()).withContext('off screen').toBeTrue();

    component.isVisible.set(true);
    expect(component.tooltipsHeld()).withContext('asked back, nothing yet at rest').toBeTrue();
  });

  it('holds its tooltips when it is first read off screen', () => {
    component.isVisible.set(false);

    expect(component.tooltipsHeld()).toBeTrue();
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

  describe('the scroll reset of a navigation that ended (#602)', () => {
    keepThePageWhereFound();
    let tall: HTMLElement;

    beforeEach(() => {
      tall = document.createElement('div');
      tall.style.height = '4000px';
      document.body.appendChild(tall);
    });

    afterEach(() => tall.remove());

    function arriveWith(): HTMLElement {
      const { el } = addScrollContainer();
      fixture.detectChanges();
      component.ngAfterViewInit();
      el.scrollTop = 200;
      routerEvents.next(new NavigationEnd(1, '/import/file', '/import/file'));
      expect(el.scrollTop).withContext('the reset at the navigation end').toBe(0);
      return el;
    }

    it('puts the page at its top again once the arrived page has rendered', () => {
      const el = arriveWith();

      el.scrollTop = 300;
      TestBed.tick();

      expect(el.scrollTop).withContext('an offset the late content was given').toBe(0);
    });

    it('resets once a navigation: an offset after that render is left alone', () => {
      const el = arriveWith();
      TestBed.tick();

      el.scrollTop = 300;
      fixture.detectChanges();
      TestBed.tick();

      expect(el.scrollTop).toBe(300);
    });

    it('puts the document at its top too, at the navigation end and after the render', () => {
      const page = document.scrollingElement as Element;
      const { el } = addScrollContainer();
      fixture.detectChanges();
      component.ngAfterViewInit();
      page.scrollTop = 250;
      expect(page.scrollTop).withContext('the fixture scrolls the document').toBe(250);

      routerEvents.next(new NavigationEnd(1, '/import/file', '/import/file'));
      expect(page.scrollTop).withContext('at the navigation end').toBe(0);

      page.scrollTop = 250;
      TestBed.tick();

      expect(page.scrollTop).withContext('after the render').toBe(0);
      expect(el.scrollTop).toBe(0);
    });

    it('leaves the section a page that claimed its arrival landed on', () => {
      const el = arriveWith();

      arrivalClaimed = true;
      el.scrollTop = 300;
      TestBed.tick();

      expect(el.scrollTop).toBe(300);
    });

    for (const type of ['wheel', 'touchmove']) {
      it(`leaves the page where a reader's own ${type} scrolled it in between`, () => {
        const el = arriveWith();

        el.dispatchEvent(new Event(type, { bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(300);
      });
    }

    for (const key of ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'End', 'Home', ' ']) {
      it(`leaves the page where a reader's own press of ${key === ' ' ? 'Space' : key} scrolled it in between`, () => {
        const el = arriveWith();

        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(300);
      });
    }

    for (const [name, init] of [
      ['the Enter that followed the link', { key: 'Enter' }],
      ['a Tab', { key: 'Tab' }],
      ['a letter', { key: 'j' }],
      ['an arrow down with Alt held, which opens a choice and scrolls no page', { key: 'ArrowDown', altKey: true }],
      ['Home with Alt held, the browser\'s own', { key: 'Home', altKey: true }],
      ['Home with Ctrl held', { key: 'Home', ctrlKey: true }],
    ] as const) {
      it(`still resets after ${name}, which scrolls nothing`, () => {
        const el = arriveWith();

        el.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(0);
      });
    }

    for (const tag of ['input', 'textarea', 'select']) {
      it(`still resets after an arrow or a Space pressed in a ${tag}, which moves a caret or a choice and no page`, () => {
        const el = arriveWith();
        const field = el.appendChild(document.createElement(tag));

        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(0);
      });
    }

    it('still resets after an arrow or a Space pressed in editable content, which moves a caret there', () => {
      const el = arriveWith();
      const editable = el.appendChild(document.createElement('div'));
      editable.setAttribute('contenteditable', 'true');
      const inside = editable.appendChild(document.createElement('span'));

      inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      inside.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      el.scrollTop = 300;
      TestBed.tick();

      expect(el.scrollTop).toBe(0);
    });

    it('hears a scrolling key in content that is marked as not editable', () => {
      const el = arriveWith();
      const fixed = el.appendChild(document.createElement('div'));
      fixed.setAttribute('contenteditable', 'false');

      fixed.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
      el.scrollTop = 300;
      TestBed.tick();

      expect(el.scrollTop).toBe(300);
    });

    for (const [name, tag, role] of [
      ['a button, which Space presses', 'button', null],
      ['a combobox, whose arrows change its choice', 'div', 'combobox'],
      ['a listbox, whose arrows move its option', 'div', 'listbox'],
      ['a menu, whose arrows move its item', 'div', 'menu'],
      ['a menu item', 'div', 'menuitem'],
      ['a checked menu item', 'div', 'menuitemradio'],
      ['a tab, whose arrows change the tab', 'div', 'tab'],
    ] as const) {
      it(`still resets after an arrow, an End or a Space pressed on ${name}`, () => {
        const el = arriveWith();
        const widget = el.appendChild(document.createElement(tag));
        if (role) widget.setAttribute('role', role);
        const inside = widget.appendChild(document.createElement('span'));

        widget.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        inside.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(0);
      });
    }

    for (const [name, tag, role] of [
      ['a button', 'button', null],
      ['a tab', 'div', 'tab'],
    ] as const) {
      for (const key of ['PageDown', 'PageUp']) {
        it(`hears ${key} pressed on ${name}, which keeps Space and the arrows and leaves that key to the page`, () => {
          const el = arriveWith();
          const widget = el.appendChild(document.createElement(tag));
          if (role) widget.setAttribute('role', role);
          const inside = widget.appendChild(document.createElement('span'));

          inside.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          el.scrollTop = 300;
          TestBed.tick();

          expect(el.scrollTop).toBe(300);
        });
      }
    }

    for (const [name, tag, role] of [
      ['a field', 'input', null],
      ['a listbox, whose Page Down moves its option', 'div', 'listbox'],
      ['a menu item, a button inside a menu', 'button', 'menuitem'],
      ['a combobox drawn as a button', 'button', 'combobox'],
    ] as const) {
      it(`still resets after Page Down pressed on ${name}`, () => {
        const el = arriveWith();
        const widget = el.appendChild(document.createElement(tag));
        if (role) widget.setAttribute('role', role);

        widget.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(0);
      });
    }

    for (const [name, tag] of [['a heading that took the arrival\'s focus', 'h1'], ['a link', 'a']] as const) {
      it(`hears a scrolling key pressed on ${name}`, () => {
        const el = arriveWith();
        const plain = el.appendChild(document.createElement(tag));

        plain.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        el.scrollTop = 300;
        TestBed.tick();

        expect(el.scrollTop).toBe(300);
      });
    }

    it("stops listening for the reader's scroll once the render has run, and when the header goes first", () => {
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      const types = (): string[] => removed.calls.allArgs().map(([type]) => type);

      arriveWith();
      TestBed.tick();
      expect(types()).withContext('after the render').toEqual(jasmine.arrayContaining(['wheel', 'touchmove', 'keydown']));

      routerEvents.next(new NavigationEnd(2, '/reports', '/reports'));
      removed.calls.reset();
      fixture.destroy();
      expect(types()).withContext('destroyed before the render').toEqual(jasmine.arrayContaining(['wheel', 'touchmove', 'keydown']));
    });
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

  describe('and the tooltip of the control focus lands on', () => {
    const TOOLTIPPED = [
      ['Toggle sidebar', '.menu-button', 'common.toggleSidebar'],
      ['Command Palette', '.palette-button', 'palette.title'],
      ['Smart Search', '[aria-label="aiSearch.title"]', 'aiSearch.title'],
    ] as const;

    /** The words of every tooltip the page holds, open or on its way to opening. */
    const tooltips = () => Array.from(document.querySelectorAll('.mat-mdc-tooltip-surface'), surface => surface.textContent?.trim() ?? '');

    /** Whether each of the three tooltips is disabled, read from the class Material gives a disabled tooltip's button. */
    const heldShut = () => TOOLTIPPED.map(([, selector]) => control(selector).classList.contains('mat-mdc-tooltip-disabled'));

    /** The header's slide: the transitions the host holds on its transform. */
    const slides = () =>
      host().getAnimations().filter((animation): animation is CSSTransition => animation instanceof CSSTransition && animation.transitionProperty === 'transform');

    /**
     * Stops the header's slide half-way and gives two frames, so a reading taken while it runs does not
     * race its 0.3s, and a tooltip opening on a timer of its own has had its turn.
     */
    async function holdSlideHalfWay(): Promise<void> {
      const running = slides();
      expect(running.length).withContext('the slide back, running').toBe(1);
      for (const slide of running) {
        slide.pause();
        slide.currentTime = Number(slide.effect?.getComputedTiming().duration) / 2;
      }
      await afterTwoFrames();
      const { top, bottom } = host().getBoundingClientRect();
      expect(top).withContext("the header's top, its slide held half-way").toBeLessThan(0);
      expect(bottom).withContext("the header's foot, its slide held half-way").toBeGreaterThan(0);
    }

    /**
     * Ends every transition in the page as the clock would, then gives the frames its `transitionend`,
     * the render that answers it and the tooltip's own timer take.
     */
    async function endSlide(): Promise<void> {
      settleAnimations(document);
      await afterTwoFrames();
      await afterTwoFrames();
    }

    /** Reads the one open tooltip against `button`: its surface below the button's foot, and the button on top at its own centre. */
    function expectTooltipBelow(button: HTMLElement, words: string): void {
      expect(tooltips()).withContext('the tooltips open').toEqual([words]);
      const surface = document.querySelector('.mat-mdc-tooltip-surface');
      const box = button.getBoundingClientRect();
      const tip = surface?.getBoundingClientRect();
      expect(box.top).withContext("the button's top, the header back on screen").toBeGreaterThanOrEqual(0);
      expect(tip?.height).withContext("the tooltip's height").toBeGreaterThan(0);
      expect(tip?.top).withContext(`the tooltip's top against its button's foot at ${box.bottom}`).toBeGreaterThanOrEqual(box.bottom);
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      expect(button.contains(hit))
        .withContext(`the element at the button's centre is the button or its content, and it is ${hit?.className}`)
        .toBeTrue();
    }

    beforeEach(async () => {
      fixture.autoDetectChanges();
      await endSlide();
      expect(host().getBoundingClientRect().bottom).withContext("the header's foot, its slide away ended").toBeLessThanOrEqual(0);
    });

    for (const [name, selector, words] of TOOLTIPPED) {
      it(`keeps the tooltip of ${name} shut while the header slides back, and opens it below its button once the slide has ended, the button answering a hit test at its centre`, async () => {
        needsMotion();
        const button = control(selector);
        expect(heldShut()).withContext('the three tooltips disabled, the header away').toEqual([true, true, true]);

        focus(button);
        await holdSlideHalfWay();
        expect(tooltips()).withContext('the tooltips open, the slide held half-way').toEqual([]);
        expect(heldShut()).withContext('the three tooltips disabled, the slide held half-way').toEqual([true, true, true]);

        await endSlide();
        expect(host().getBoundingClientRect().top).withContext("the header's top, its slide ended").toBe(0);
        expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
        expectTooltipBelow(button, words);
      });
    }

    it("opens the tooltip below its button with no slide to wait for when the host's transition is off, and no transitionend comes", async () => {
      host().style.transition = 'none';
      let ends = 0;
      host().addEventListener('transitionend', () => (ends += 1));
      const button = control('.menu-button');
      expect(heldShut()).withContext('the three tooltips disabled, the header away').toEqual([true, true, true]);

      focus(button);
      expect(slides().length).withContext('slides running').toBe(0);
      await afterTwoFrames();
      await afterTwoFrames();

      expect(ends).withContext('transitionend events on the host').toBe(0);
      expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it("opens the tooltip below its button under the app's reduced-motion class, whose 0.01ms slide still comes to rest", async () => {
      needsMotion();
      const root = document.documentElement;
      root.classList.add('reduced-motion');
      try {
        const button = control('.palette-button');
        const seconds = parseFloat(getComputedStyle(host()).transitionDuration);
        expect(seconds).withContext("the host's transition, in seconds, under the reduced-motion class").toBeLessThan(0.001);
        expect(seconds).withContext("the host's transition, in seconds: the app's 0.01ms, a slide that still runs").toBeGreaterThan(0);

        focus(button);
        await afterTwoFrames();
        await afterTwoFrames();

        expect(host().getBoundingClientRect().top).withContext("the header's top, its slide ended").toBe(0);
        expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
        expectTooltipBelow(button, 'palette.title');
      } finally {
        root.classList.remove('reduced-motion');
      }
    });

    it("stays shut for a dispatched transitionend that is not the header's own slide: one from inside the header, for transform or for opacity, or the host's for another property, while the header is away and while it slides back", async () => {
      needsMotion();
      const button = control('.menu-button');
      const ripple = button.querySelector('.mat-mdc-button-persistent-ripple') as HTMLElement;
      const end = (target: Element, propertyName: string) =>
        target.dispatchEvent(new TransitionEvent('transitionend', { propertyName, bubbles: true }));
      expect(ripple).withContext("the button's ripple surface").not.toBeNull();

      end(button, 'transform');
      end(ripple, 'opacity');
      await afterTwoFrames();
      expect(heldShut()).withContext('the three tooltips disabled, the header away').toEqual([true, true, true]);

      focus(button);
      await holdSlideHalfWay();
      end(button, 'transform');
      end(ripple, 'opacity');
      end(host(), 'opacity');
      await afterTwoFrames();
      await afterTwoFrames();
      expect(tooltips()).withContext('the tooltips open, the slide held half-way').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, the slide held half-way').toEqual([true, true, true]);

      await endSlide();
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it('stays shut when the header leaves again before its slide back has ended, through the end of the slide that takes it away', async () => {
      needsMotion();
      const slidesEnded: string[] = [];
      host().addEventListener('transitionend', event => {
        if (event.target === host()) slidesEnded.push(event.propertyName);
      });

      focus(control('.menu-button'));
      await holdSlideHalfWay();
      focus(pageControl);
      scrollTo(400);
      expect(shown()).withContext('focus back on the page, scrolled down to 400').toBeFalse();

      await endSlide();
      expect(slidesEnded).withContext("the host's own transitions that ended").toEqual(['transform']);
      expect(host().getBoundingClientRect().bottom).withContext("the header's foot, its slide away ended").toBeLessThanOrEqual(0);
      expect(tooltips()).withContext('the tooltips open').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, the header away again').toEqual([true, true, true]);
    });

    it('stays shut when the slide that took the header away ends, by a dispatched transitionend, after focus has asked for the header back and before the render that brings it back, as when the app coalesces the change detection an event starts', async () => {
      needsMotion();
      fixture.autoDetectChanges(false);
      const button = control('.menu-button');

      focus(button);
      expect(component.isVisible()).withContext('the header, asked back').toBeTrue();
      expect(host().classList.contains('scrolled-away')).withContext('the off-screen class, the render still to come').toBeTrue();
      host().dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform', bubbles: true }));
      expect(component.tooltipsHeld()).withContext('the tooltips held, the slide away ended and the render still to come').toBeTrue();

      fixture.autoDetectChanges();
      await holdSlideHalfWay();
      expect(tooltips()).withContext('the tooltips open, the slide held half-way').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, the slide held half-way').toEqual([true, true, true]);

      await endSlide();
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it('opens the tooltip below its button when the slide back is cancelled without ending, its transition taken off the host half-way, and no transitionend comes', async () => {
      needsMotion();
      const heard: string[] = [];
      for (const type of ['transitionend', 'transitioncancel'] as const) {
        host().addEventListener(type, event => {
          if (event.target === host()) heard.push(`${type} ${event.propertyName}`);
        });
      }
      const button = control('.menu-button');

      focus(button);
      await holdSlideHalfWay();
      host().style.transition = 'none';
      expect(slides().length).withContext('slides running, the transition taken off').toBe(0);
      await afterTwoFrames();
      await afterTwoFrames();

      expect(heard).withContext("what the host heard of its own slide").toEqual(['transitioncancel transform']);
      expect(host().getBoundingClientRect().top).withContext("the header's top, its slide cancelled").toBe(0);
      expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it('lets the tooltips go when the slide back is cancelled by the header leaving layout half-way, so one opens for the next focus once the header is drawn again', async () => {
      needsMotion();
      const heard: string[] = [];
      for (const type of ['transitionend', 'transitioncancel'] as const) {
        host().addEventListener(type, event => {
          if (event.target === host()) heard.push(`${type} ${event.propertyName}`);
        });
      }
      const button = control('.menu-button');

      focus(button);
      await holdSlideHalfWay();
      host().style.display = 'none';
      expect(slides().length).withContext('slides running, the header out of layout').toBe(0);
      await afterTwoFrames();
      await afterTwoFrames();
      expect(heard).withContext('what the host heard of its own slide').toEqual(['transitioncancel transform']);

      host().style.removeProperty('display');
      await afterTwoFrames();
      expect(host().getBoundingClientRect().top).withContext("the header's top, drawn again").toBe(0);
      expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);

      focus(pageControl);
      focus(button);
      await afterTwoFrames();
      await afterTwoFrames();
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it('stays shut when a return interrupts the slide that takes the header away: the cancel of that slide is heard with the slide back already running, and rests nothing', async () => {
      needsMotion();
      const button = control('.menu-button');
      focus(button);
      await endSlide();
      expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);

      focus(pageControl);
      scrollTo(400);
      expect(shown()).withContext('focus back on the page, scrolled down to 400').toBeFalse();
      const leaving = slides();
      expect(leaving.length).withContext('the slide away, running').toBe(1);
      leaving[0].pause();
      leaving[0].currentTime = Number(leaving[0].effect?.getComputedTiming().duration) / 2;
      await afterTwoFrames();

      const slidesAtCancel: number[] = [];
      host().addEventListener('transitioncancel', event => {
        if (event.target === host() && event.propertyName === 'transform') slidesAtCancel.push(slides().length);
      });
      focus(button);
      await holdSlideHalfWay();
      await afterTwoFrames();

      expect(slidesAtCancel).withContext('slides the host held as each cancel of its own slide was heard').toEqual([1]);
      expect(tooltips()).withContext('the tooltips open, the slide back held half-way').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, the slide back held half-way').toEqual([true, true, true]);

      await endSlide();
      expectTooltipBelow(button, 'common.toggleSidebar');
    });

    it("stays shut for a dispatched transitioncancel that is not the header's own slide, with no slide for the host to report: one from inside the header, for transform or for opacity, or the host's for another property; the host's own for transform then rests it", async () => {
      needsMotion();
      const button = control('.menu-button');
      const ripple = button.querySelector('.mat-mdc-button-persistent-ripple') as HTMLElement;
      const cancel = (target: Element, propertyName: string) =>
        target.dispatchEvent(new TransitionEvent('transitioncancel', { propertyName, bubbles: true }));

      focus(button);
      await holdSlideHalfWay();
      spyOn(host(), 'getAnimations').and.returnValue([]);
      cancel(button, 'transform');
      cancel(ripple, 'opacity');
      cancel(host(), 'opacity');
      await afterTwoFrames();
      expect(tooltips()).withContext('the tooltips open').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, no cancel of the slide heard').toEqual([true, true, true]);

      cancel(host(), 'transform');
      await afterTwoFrames();
      expect(heldShut()).withContext("the three tooltips disabled, the slide's own cancel heard").toEqual([false, false, false]);
    });

    it('stays shut for a cancel heard while the header leaves again, the one of the slide back it interrupts and a dispatched one with no slide for the host to report', async () => {
      needsMotion();
      const cancelled: string[] = [];
      host().addEventListener('transitioncancel', event => {
        if (event.target === host()) cancelled.push(event.propertyName);
      });

      focus(control('.menu-button'));
      await holdSlideHalfWay();
      focus(pageControl);
      scrollTo(400);
      expect(shown()).withContext('focus back on the page, scrolled down to 400').toBeFalse();
      await afterTwoFrames();
      expect(cancelled).withContext("the host's own transitions cancelled, the slide back interrupted").toEqual(['transform']);

      const animations = spyOn(host(), 'getAnimations').and.returnValue([]);
      host().dispatchEvent(new TransitionEvent('transitioncancel', { propertyName: 'transform', bubbles: true }));
      animations.and.callThrough();
      await afterTwoFrames();
      expect(component.tooltipsHeld()).withContext('the tooltips held, the header leaving').toBeTrue();

      await endSlide();
      expect(host().getBoundingClientRect().bottom).withContext("the header's foot, its slide away ended").toBeLessThanOrEqual(0);
      expect(tooltips()).withContext('the tooltips open').toEqual([]);
      expect(heldShut()).withContext('the three tooltips disabled, the header away again').toEqual([true, true, true]);
    });

    it('stops listening for the cancel of a slide once it is destroyed', () => {
      const removed = spyOn(host(), 'removeEventListener').and.callThrough();

      fixture.destroy();

      expect(removed).toHaveBeenCalledWith('transitioncancel', jasmine.any(Function));
    });

    it('stops listening for the end of a slide once it is destroyed', () => {
      const removed = spyOn(host(), 'removeEventListener').and.callThrough();

      fixture.destroy();

      expect(removed).toHaveBeenCalledWith('transitionend', jasmine.any(Function));
    });

    it('opens no tooltip once the header rests for focus a tap handed to a control, which shows no indicator (pin)', async () => {
      focusAsAfterATap(control('.menu-button'));
      await endSlide();

      expect(host().getBoundingClientRect().top).withContext("the header's top, its slide ended").toBe(0);
      expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
      expect(tooltips()).withContext('the tooltips open').toEqual([]);
    });

    describe('and of the control a pointer rests on, the header brought back by an upward scroll', () => {
      /**
       * Stands a pointer on `button`, or on none. Karma moves no real
       * pointer, so no element here ever matches `:hover`; the header reads
       * the hovered button through one method, which this answers for.
       */
      function restPointerOn(button: HTMLElement | null): void {
        spyOn(component as unknown as { hoveredButton(): Element | null }, 'hoveredButton').and.returnValue(button);
      }

      /** Answers `(hover: hover)` for the device and leaves every other query to the browser. */
      function deviceHovers(hovers: boolean): void {
        const real = window.matchMedia.bind(window);
        spyOn(window, 'matchMedia').and.callFake((query: string) =>
          query === '(hover: hover)' ? ({ matches: hovers, media: query } as MediaQueryList) : real(query)
        );
      }

      /** An upward scroll, which brings the header back with focus nowhere inside it, through the end of its slide. */
      async function comeBackByScroll(): Promise<void> {
        scrollTo(120);
        expect(shown()).withContext('an upward scroll brings the header back').toBeTrue();
        await endSlide();
        expect(host().getBoundingClientRect().top).withContext("the header's top, its slide ended").toBe(0);
        expect(heldShut()).withContext('the three tooltips disabled, the header at rest').toEqual([false, false, false]);
      }

      for (const [name, selector, words] of TOOLTIPPED) {
        it(`opens the tooltip of ${name} below its button once the header rests under a pointer standing on it`, async () => {
          deviceHovers(true);
          restPointerOn(control(selector));

          await comeBackByScroll();

          expectTooltipBelow(control(selector), words);
        });
      }

      it('closes that tooltip as the pointer leaves the button', async () => {
        deviceHovers(true);
        const button = control('.palette-button');
        restPointerOn(button);
        await comeBackByScroll();
        expect(tooltips()).withContext('the tooltips open, the pointer resting').toEqual(['palette.title']);

        button.dispatchEvent(new MouseEvent('mouseleave'));
        await endSlide();

        expect(tooltips()).withContext('the tooltips open, the pointer gone').toEqual([]);
      });

      it('keeps that tooltip open as the pointer moves from the button onto the tooltip itself', async () => {
        deviceHovers(true);
        const button = control('.palette-button');
        restPointerOn(button);
        await comeBackByScroll();
        const surface = document.querySelector('.mat-mdc-tooltip-surface');
        expect(surface).withContext('the tooltip, open under the resting pointer').not.toBeNull();

        button.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: surface }));
        await endSlide();

        expect(tooltips()).withContext('the tooltips open, the pointer on the tooltip').toEqual(['palette.title']);
      });

      it('listens once for the pointer leaving a button the header came to rest under twice, and one leaving closes the tooltip', async () => {
        deviceHovers(true);
        const button = control('.palette-button');
        restPointerOn(button);
        const listened = spyOn(button, 'addEventListener').and.callThrough();
        const leaveListeners = () => listened.calls.allArgs().filter(([type]) => type === 'mouseleave').length;

        await comeBackByScroll();
        expect(leaveListeners()).withContext('listeners for mouseleave, the header rested once').toBe(1);

        scrollTo(400);
        expect(shown()).withContext('a downward scroll takes the header away again').toBeFalse();
        await endSlide();
        expect(tooltips()).withContext('the tooltips open, the header away').toEqual([]);
        await comeBackByScroll();

        expect(tooltips()).withContext('the tooltips open, the header rested twice').toEqual(['palette.title']);
        expect(leaveListeners()).withContext('listeners for mouseleave, the header rested twice').toBe(1);

        button.dispatchEvent(new MouseEvent('mouseleave'));
        await endSlide();

        expect(tooltips()).withContext('the tooltips open, the pointer gone').toEqual([]);
      });

      it('opens the tooltip of the button that holds keyboard focus, not the one the pointer rests on, when both exist', async () => {
        deviceHovers(true);
        restPointerOn(control('.palette-button'));
        const focused = control('.menu-button');

        focus(focused);
        await endSlide();

        expectTooltipBelow(focused, 'common.toggleSidebar');
      });

      it('opens nothing on a device whose pointer cannot hover, whatever the header reads as hovered', async () => {
        deviceHovers(false);
        restPointerOn(control('.palette-button'));

        await comeBackByScroll();

        expect(tooltips()).withContext('the tooltips open').toEqual([]);
      });

      it('opens nothing when the pointer rests on none of the three', async () => {
        deviceHovers(true);
        restPointerOn(null);

        await comeBackByScroll();

        expect(tooltips()).withContext('the tooltips open').toEqual([]);
      });

      it('reads the hovered button from the page, which holds none under a test runner that moves no pointer', async () => {
        deviceHovers(true);

        await comeBackByScroll();

        expect(tooltips()).withContext('the tooltips open').toEqual([]);
      });
    });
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

  for (const [name, selector, words] of [
    ['Toggle sidebar', '.menu-button', 'common.toggleSidebar'],
    ['Command Palette', '.palette-button', 'palette.title'],
    ['Smart Search', '[aria-label="aiSearch.title"]', 'aiSearch.title'],
  ] as const) {
    it(`opens the tooltip of ${name} below its button on keyboard focus and on hover, in a header that never left the screen (pin)`, async () => {
      fixture.autoDetectChanges();
      const button = el().querySelector(selector) as HTMLButtonElement;
      const tooltips = () => Array.from(document.querySelectorAll('.mat-mdc-tooltip-surface'), surface => surface.textContent?.trim() ?? '');
      const expectBelow = (door: string) => {
        expect(tooltips()).withContext(`the tooltips open, ${door}`).toEqual([words]);
        const tip = (document.querySelector('.mat-mdc-tooltip-surface') as HTMLElement).getBoundingClientRect();
        expect(tip.height).withContext(`the tooltip's height, ${door}`).toBeGreaterThan(0);
        expect(tip.top).withContext(`the tooltip's top against its button's foot, ${door}`).toBeGreaterThanOrEqual(button.getBoundingClientRect().bottom);
      };
      expect(button.classList.contains('mat-mdc-tooltip-disabled')).withContext('the tooltip disabled').toBeFalse();

      TestBed.inject(FocusMonitor).focusVia(button, 'keyboard');
      await afterTwoFrames();
      await afterTwoFrames();
      expectBelow('on keyboard focus');

      button.blur();
      await afterTwoFrames();
      await afterTwoFrames();
      expect(tooltips()).withContext('the tooltips open, focus gone').toEqual([]);

      button.dispatchEvent(new MouseEvent('mouseenter'));
      await afterTwoFrames();
      await afterTwoFrames();
      expectBelow('on hover');
    });
  }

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

  describe("the icon buttons at the toolbar's end, which stand flush in a row, each wrapped by Material in a 48px touch span", () => {
    keepThePageWhereFound();

    for (const width of [320, 1024]) {
      it(`holds each one's touch span to its 40px box, clear of the next one's, each taking a press across its box, in a ${width}px host whose end stands in the window`, () => {
        const host = el();
        host.style.right = 'auto';
        host.style.width = `${width}px`;
        host.style.left = `${Math.min(0, document.documentElement.clientWidth - width)}px`;
        fixture.detectChanges();

        const box = (node: Element) => node.getBoundingClientRect();
        const span = (button: HTMLElement) => box(button.querySelector('.mat-mdc-button-touch-target')!);
        const toolbar = host.querySelector<HTMLElement>('.header-toolbar')!;
        const buttons = (
          [
            ['the command palette', '.palette-button'],
            ['Smart Search', '[aria-label="aiSearch.title"]'],
            ['the user menu', '.user-menu-button'],
          ] as const
        )
          .map(([name, selector]) => ({ name, button: host.querySelector<HTMLElement>(selector) }))
          .filter((each): each is { name: typeof each.name; button: HTMLElement } => !!each.button && box(each.button).width > 0);
        expect(buttons.map(each => each.name))
          .withContext('the buttons shown at the end')
          .toEqual(['the command palette', 'Smart Search', 'the user menu']);
        expect(box(toolbar).width).withContext("the toolbar's width, px").toBe(width);

        for (const { name, button } of buttons) {
          expect([box(button).width, box(button).height]).withContext(`${name}, px`).toEqual([40, 40]);
          expect([span(button).width, span(button).height]).withContext(`${name}, its touch span, px`).toEqual([40, 40]);
          expect(box(button).right).withContext(`${name}, inside the toolbar`).toBeLessThanOrEqual(box(toolbar).right + 0.5);
        }
        for (let i = 0; i + 1 < buttons.length; i++) {
          expect(span(buttons[i].button).right)
            .withContext(`${buttons[i].name}: its touch span ends where that of ${buttons[i + 1].name} begins, or before`)
            .toBeLessThanOrEqual(span(buttons[i + 1].button).left + 0.5);
        }
        const menu = host.querySelector<HTMLElement>('.menu-button')!;
        expect([span(menu).width, span(menu).height]).withContext('the sidebar toggle, its touch span, px').toEqual([40, 40]);
        for (const { button } of buttons) {
          expectTapsWithin(button, 38);
        }
      });
    }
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
