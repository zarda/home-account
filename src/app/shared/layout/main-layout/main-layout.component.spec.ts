import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component, NO_ERRORS_SCHEMA, WritableSignal, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { A11yModule, InteractivityChecker } from '@angular/cdk/a11y';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { BreakpointObserver, BreakpointState, Breakpoints } from '@angular/cdk/layout';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { OnboardingService } from '../../../core/services/onboarding.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { MainLayoutComponent } from './main-layout.component';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { createTranslationStub, expectOneRule, pinToggleFace, provideNoMotion, provideNoPendingDelete, styleRules, textLines, catalogTranslator } from '../../../core/services/testing';
import { quotedTransactionName } from '../../../core/utils/transaction-display.utils';
import { ActionNotice, NotificationService } from '../../../core/services/notification.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { HeaderComponent } from '../header/header.component';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { AuthService } from '../../../core/services/auth.service';
import { User } from '../../../models';

const MOBILE = APP_BREAKPOINTS.mobile;
const TABLET = APP_BREAKPOINTS.tablet;
const DESKTOP = APP_BREAKPOINTS.desktop;

function state(active: string[]): BreakpointState {
  const breakpoints: Record<string, boolean> = {};
  for (const bp of [MOBILE, TABLET, DESKTOP]) {
    breakpoints[bp] = active.includes(bp);
  }
  return { matches: active.length > 0, breakpoints };
}

/** A dialog that opens as the welcome closes, as the add form and the camera do. */
@Component({ selector: 'app-stand-in-dialog', template: '<button type="button">Save</button>' })
class StandInDialogComponent {}

describe('MainLayoutComponent', () => {
  let component: MainLayoutComponent;
  let fixture: ComponentFixture<MainLayoutComponent>;
  let breakpoint$: BehaviorSubject<BreakpointState>;
  let shouldShowOnboarding: WritableSignal<boolean>;
  let onboarding: { shouldShow: WritableSignal<boolean>; show: jasmine.Spy };
  let keyboardShortcuts: jasmine.SpyObj<KeyboardShortcutService>;

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
    breakpoint$ = new BehaviorSubject<BreakpointState>(state([DESKTOP]));
    const observer = { observe: () => breakpoint$.asObservable() };
    shouldShowOnboarding = signal(false);
    onboarding = { shouldShow: shouldShowOnboarding, show: jasmine.createSpy('show') };
    keyboardShortcuts = jasmine.createSpyObj('KeyboardShortcutService', [
      'handleAddHotkey',
      'handlePaletteHotkey',
      'handleHelpHotkey',
      'handleUndoHotkey',
    ]);

    await TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        { provide: BreakpointObserver, useValue: observer },
        { provide: OnboardingService, useValue: onboarding },
        { provide: KeyboardShortcutService, useValue: keyboardShortcuts },
      ],
    })
      .overrideComponent(MainLayoutComponent, { set: { imports: [], template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(MainLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('status-bar band (#426 part 1)', () => {
    it('paints a fixed band sized to --safe-top, one z-index under the header', () => {
      const hostEl = fixture.nativeElement as HTMLElement;
      hostEl.style.setProperty('--safe-top', '44px');
      fixture.detectChanges();

      expect(hostEl.isConnected).toBeTrue();
      const before = getComputedStyle(hostEl, '::before');
      const expectedZIndex = String(
        Number(getComputedStyle(document.documentElement).getPropertyValue('--z-header').trim()) -
          1,
      );

      expect(before.position).toBe('fixed');
      expect(before.height).toBe('44px');
      expect(before.pointerEvents).toBe('none');
      expect(before.top).toBe('0px');
      expect(before.zIndex).toBe(expectedZIndex);
    });

    it('collapses to zero height when --safe-top is unset (web)', () => {
      const hostEl = fixture.nativeElement as HTMLElement;
      hostEl.style.removeProperty('--safe-top');
      fixture.detectChanges();

      const before = getComputedStyle(hostEl, '::before');
      expect(before.height).toBe('0px');
    });
  });

  it('docks the sidebar on desktop without opening a modal drawer', () => {
    expect(component.isDesktop()).toBeTrue();
    expect(component.isOverlayMode()).toBeFalse();
    expect(component.sidebarOpen()).toBeFalse();
    expect(component.showDockedSidebar()).toBeTrue();
    expect(component.sidebarVisible()).toBeTrue();
  });

  it('keeps the overlay drawer closed when switching to mobile', () => {
    breakpoint$.next(state([MOBILE]));
    fixture.detectChanges();
    expect(component.isMobile()).toBeTrue();
    expect(component.isOverlayMode()).toBeTrue();
    expect(component.sidebarOpen()).toBeFalse();
    expect(component.showDockedSidebar()).toBeFalse();
  });

  it('treats tablet breakpoints as overlay mode', () => {
    breakpoint$.next(state([TABLET]));
    fixture.detectChanges();
    expect(component.isTablet()).toBeTrue();
    expect(component.isOverlayMode()).toBeTrue();
  });

  it('closes an open overlay drawer when growing into desktop', () => {
    breakpoint$.next(state([MOBILE]));
    fixture.detectChanges();
    component.toggleSidebar();
    expect(component.sidebarOpen()).toBeTrue();

    breakpoint$.next(state([DESKTOP]));
    fixture.detectChanges();
    expect(component.sidebarOpen()).toBeFalse();
    expect(component.showDockedSidebar()).toBeTrue();
  });

  describe('toggleSidebar', () => {
    it('toggles the overlay drawer in overlay mode', () => {
      breakpoint$.next(state([MOBILE]));
      fixture.detectChanges();

      component.toggleSidebar();
      expect(component.sidebarOpen()).toBeTrue();
      component.toggleSidebar();
      expect(component.sidebarOpen()).toBeFalse();
    });

    it('collapses/expands the docked sidebar on desktop and persists the choice', () => {
      component.toggleSidebar();
      expect(component.sidebarCollapsed()).toBeTrue();
      expect(component.showDockedSidebar()).toBeFalse();
      expect(localStorage.getItem('homeaccount.sidebar-collapsed')).toBe('true');

      component.toggleSidebar();
      expect(component.showDockedSidebar()).toBeTrue();
      expect(localStorage.getItem('homeaccount.sidebar-collapsed')).toBe('false');
    });
  });

  it('restores the persisted collapse preference on creation', () => {
    localStorage.setItem('homeaccount.sidebar-collapsed', 'true');
    const collapsedFixture = TestBed.createComponent(MainLayoutComponent);
    collapsedFixture.detectChanges();

    expect(collapsedFixture.componentInstance.sidebarCollapsed()).toBeTrue();
    expect(collapsedFixture.componentInstance.showDockedSidebar()).toBeFalse();
  });

  it('closeSidebar always closes the overlay drawer', () => {
    breakpoint$.next(state([MOBILE]));
    fixture.detectChanges();
    component.toggleSidebar();
    component.closeSidebar();
    expect(component.sidebarOpen()).toBeFalse();
  });

  it('onEscape closes the overlay drawer but leaves the docked sidebar alone', () => {
    component.onEscape();
    expect(component.showDockedSidebar()).toBeTrue();

    breakpoint$.next(state([MOBILE]));
    fixture.detectChanges();
    component.toggleSidebar();
    component.onEscape();
    expect(component.sidebarOpen()).toBeFalse();
  });

  describe('first-run onboarding', () => {
    it('leaves the welcome closed when the service says not to show it', () => {
      expect(onboarding.show).not.toHaveBeenCalled();
    });

    it('shows the welcome as soon as the service says to', () => {
      shouldShowOnboarding.set(true);
      fixture.detectChanges();

      expect(onboarding.show).toHaveBeenCalledTimes(1);
    });
  });

  it('onNavItemClicked closes the drawer only in overlay mode', () => {
    component.onNavItemClicked();
    expect(component.showDockedSidebar()).toBeTrue();

    breakpoint$.next(state([MOBILE]));
    fixture.detectChanges();
    component.toggleSidebar();
    component.onNavItemClicked();
    expect(component.sidebarOpen()).toBeFalse();
  });

  describe('add-transaction hotkey (#80)', () => {
    it('reaches the keyboard shortcut service on a bare "n" keydown', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).toHaveBeenCalledTimes(1);
    });

    it('does not fire on shift+n (a capital "N" being typed anywhere)', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', shiftKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
    });

    it('does not fire on ctrl+n', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
    });

    it('does not fire on meta+n', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', metaKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
    });
  });

  describe('command palette hotkey (#80)', () => {
    it('reaches the service on ctrl+k', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handlePaletteHotkey).toHaveBeenCalledTimes(1);
    });

    it('reaches the service on meta+k', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handlePaletteHotkey).toHaveBeenCalledTimes(1);
    });

    it('ignores a bare "k" being typed', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handlePaletteHotkey).not.toHaveBeenCalled();
    });

    it('does not reach the add hotkey', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
    });
  });

  describe('shortcuts hotkey (#446)', () => {
    it('reaches the service on "?" typed with Shift', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleHelpHotkey).toHaveBeenCalledTimes(1);
    });

    it('reaches the service on "?" typed without Shift', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleHelpHotkey).toHaveBeenCalledTimes(1);
    });

    it('is not reached by ctrl+k or "n"', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleHelpHotkey).not.toHaveBeenCalled();
    });

    it('reaches neither the add hotkey nor the palette chord', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true }));
      fixture.detectChanges();

      expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
      expect(keyboardShortcuts.handlePaletteHotkey).not.toHaveBeenCalled();
    });
  });

  describe('undo hotkey (#557)', () => {
    const chords: [string, KeyboardEventInit][] = [
      ['ctrl+z', { key: 'z', ctrlKey: true }],
      ['meta+z', { key: 'z', metaKey: true }],
    ];
    for (const [chord, init] of chords) {
      it(`reaches the service on ${chord}, and only that handler`, () => {
        const event = new KeyboardEvent('keydown', init);
        document.dispatchEvent(event);
        fixture.detectChanges();

        expect(keyboardShortcuts.handleUndoHotkey).toHaveBeenCalledOnceWith(event);
        expect(keyboardShortcuts.handleAddHotkey).not.toHaveBeenCalled();
        expect(keyboardShortcuts.handlePaletteHotkey).not.toHaveBeenCalled();
        expect(keyboardShortcuts.handleHelpHotkey).not.toHaveBeenCalled();
      });
    }

    it('is not reached by Shift or Alt held with the chord, nor by a bare "z" being typed', () => {
      for (const init of [
        { key: 'Z', ctrlKey: true, shiftKey: true },
        { key: 'Z', metaKey: true, shiftKey: true },
        { key: 'z', ctrlKey: true, altKey: true },
        { key: 'z' },
      ]) {
        document.dispatchEvent(new KeyboardEvent('keydown', init));
      }
      fixture.detectChanges();

      expect(keyboardShortcuts.handleUndoHotkey).not.toHaveBeenCalled();
    });
  });
});

describe('MainLayoutComponent, through its own template, its header, sidebar, bottom nav and outlet left unresolved', () => {
  let fixture: ComponentFixture<MainLayoutComponent>;
  let component: MainLayoutComponent;
  let breakpoint$: BehaviorSubject<BreakpointState>;

  const el = () => fixture.nativeElement as HTMLElement;
  const at = (active: string[]) => {
    breakpoint$.next(state(active));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
    breakpoint$ = new BehaviorSubject<BreakpointState>(state([DESKTOP]));

    await TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        { provide: BreakpointObserver, useValue: { observe: () => breakpoint$.asObservable() } },
        {
          provide: OnboardingService,
          useValue: { shouldShow: signal(false), show: jasmine.createSpy('show') },
        },
        {
          provide: KeyboardShortcutService,
          useValue: jasmine.createSpyObj('KeyboardShortcutService', [
            'handleAddHotkey', 'handlePaletteHotkey', 'handleHelpHotkey', 'handleUndoHotkey',
          ]),
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(MainLayoutComponent, {
        set: {
          imports: [A11yModule, TranslatePipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(MainLayoutComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => localStorage.removeItem('homeaccount.sidebar-collapsed'));

  /** Lets the shell render and a notice on Material's real snack bar settle. */
  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** The container of the notice Material's snack bar shows. */
  const noticeContainer = (): HTMLElement =>
    document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container')!;

  describe('the offline line', () => {
    const container = () => el().querySelector('.main-container') as HTMLElement;
    const offlineLine = () => el().querySelector('app-offline-line') as HTMLElement;
    const page = () => el().querySelector('.content-wrapper') as HTMLElement;

    for (const [layout, active] of [
      ['the docked layout', [DESKTOP]],
      ['the overlay layout on a tablet', [TABLET]],
      ['the overlay layout on a phone', [MOBILE]],
    ] as const) {
      it(`stands first in the page's scroller, straight before the routed page, in ${layout}`, () => {
        at([...active]);

        expect(el().querySelectorAll('app-offline-line').length).toBe(1);
        expect(container().firstElementChild).toBe(offlineLine());
        expect(offlineLine().nextElementSibling?.nextElementSibling).toBe(page());
        expect(page().querySelector('router-outlet')).not.toBeNull();
      });
    }

    it("shares the routed page's column: its inline padding, its width cap and its centring", () => {
      at([DESKTOP]);
      const line = getComputedStyle(offlineLine());
      const column = getComputedStyle(page());

      expect(line.display).toBe('block');
      expect(line.paddingLeft).toBe(column.paddingLeft);
      expect(line.paddingRight).toBe(column.paddingRight);
      expect(line.maxWidth).toBe(column.maxWidth);
      expect(offlineLine().getBoundingClientRect().left).toBeCloseTo(page().getBoundingClientRect().left, 1);
      expect(offlineLine().getBoundingClientRect().right).toBeCloseTo(page().getBoundingClientRect().right, 1);
    });

    it('takes no room while it has nothing to say, and stands off the header by the page\'s own padding once it does', () => {
      at([DESKTOP]);
      expect(offlineLine().getBoundingClientRect().height).withContext('online').toBe(0);

      offlineLine().classList.add('offline-line-shown');

      expect(getComputedStyle(offlineLine()).paddingTop).toBe(getComputedStyle(page()).paddingTop);
      expect(getComputedStyle(offlineLine()).paddingBottom).toBe('0px');
    });
  });

  describe('the stale line', () => {
    const container = () => el().querySelector('.main-container') as HTMLElement;
    const offlineLine = () => el().querySelector('app-offline-line') as HTMLElement;
    const staleLine = () => el().querySelector('app-stale-line') as HTMLElement;
    const page = () => el().querySelector('.content-wrapper') as HTMLElement;

    for (const [layout, active] of [
      ['the docked layout', [DESKTOP]],
      ['the overlay layout on a tablet', [TABLET]],
      ['the overlay layout on a phone', [MOBILE]],
    ] as const) {
      it(`stands straight after the offline line and straight before the routed page, in ${layout}`, () => {
        at([...active]);

        expect(el().querySelectorAll('app-stale-line').length).toBe(1);
        expect(staleLine().parentElement).toBe(container());
        expect(offlineLine().nextElementSibling).toBe(staleLine());
        expect(staleLine().nextElementSibling).toBe(page());
      });

      it(`shares the routed page's column, in ${layout}`, () => {
        at([...active]);
        const line = getComputedStyle(staleLine());
        const column = getComputedStyle(page());

        expect(line.display).toBe('block');
        expect(line.paddingLeft).toBe(column.paddingLeft);
        expect(line.paddingRight).toBe(column.paddingRight);
        expect(line.maxWidth).toBe(column.maxWidth);
        expect(staleLine().getBoundingClientRect().left).toBeCloseTo(page().getBoundingClientRect().left, 1);
        expect(staleLine().getBoundingClientRect().right).toBeCloseTo(page().getBoundingClientRect().right, 1);
      });

      it(`takes no room while it has nothing to say, and stands off the header by the page's own padding once it does, in ${layout}`, () => {
        at([...active]);
        expect(staleLine().getBoundingClientRect().height).withContext('nothing marked').toBe(0);

        staleLine().classList.add('stale-line-shown');

        expect(getComputedStyle(staleLine()).paddingTop).toBe(getComputedStyle(page()).paddingTop);
        expect(getComputedStyle(staleLine()).paddingBottom).toBe('0px');
      });
    }
  });

  it('docks the sidebar on desktop and opens no modal drawer', () => {
    fixture.detectChanges();

    expect(el().querySelector('.sidebar-docked')).not.toBeNull();
    expect(el().querySelector('.sidebar-drawer')).toBeNull();
    expect(el().querySelector('.sidebar-backdrop')).toBeNull();
    expect(el().querySelector('.main-container')?.classList).toContain('with-docked-sidebar');
  });

  it('shows no sidebar at all on mobile until one is asked for', () => {
    fixture.detectChanges();
    at([MOBILE]);

    expect(el().querySelector('.sidebar-docked')).toBeNull();
    expect(el().querySelector('.sidebar-drawer')).toBeNull();
    expect(el().querySelector('.main-container')?.classList).not.toContain('with-docked-sidebar');
  });

  it('puts the modal drawer and its backdrop in the document once opened on mobile', () => {
    fixture.detectChanges();
    at([MOBILE]);

    component.toggleSidebar();
    fixture.detectChanges();

    const drawer = el().querySelector('.sidebar-drawer') as HTMLElement;
    expect(drawer).not.toBeNull();
    expect(drawer.getAttribute('role')).toBe('dialog');
    expect(drawer.getAttribute('aria-modal')).toBe('true');
    expect(drawer.getAttribute('aria-label')).toBe('common.navigation');
    expect(drawer.hasAttribute('cdktrapfocus'))
      .withContext('the drawer traps focus: it is modal, so focus may not walk out behind it')
      .toBeTrue();
  });

  it('closes the drawer from its backdrop, by click and by key', () => {
    fixture.detectChanges();
    at([MOBILE]);
    component.toggleSidebar();
    fixture.detectChanges();

    const backdrop = el().querySelector('.sidebar-backdrop') as HTMLElement;
    expect(backdrop.getAttribute('role')).toBe('button');
    expect(backdrop.getAttribute('tabindex')).toBe('0');
    expect(backdrop.getAttribute('aria-label')).toBe('common.closeSidebar');

    backdrop.click();
    fixture.detectChanges();
    expect(el().querySelector('.sidebar-drawer')).toBeNull();

    component.toggleSidebar();
    fixture.detectChanges();
    (el().querySelector('.sidebar-backdrop') as HTMLElement)
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(el().querySelector('.sidebar-drawer')).toBeNull();
  });

  it('makes room for the bottom nav on mobile and not on desktop', () => {
    fixture.detectChanges();
    expect(el().querySelector('.main-container')?.classList).not.toContain('with-bottom-nav');
    expect(el().querySelector('.bottom-nav-container')?.classList).not.toContain('visible');

    at([MOBILE]);
    expect(el().querySelector('.main-container')?.classList).toContain('with-bottom-nav');
    expect(el().querySelector('.bottom-nav-container')?.classList).toContain('visible');
  });

  it("keeps the page's scroll padding at the header's height while the phone header is away, since any upward scroll brings it back over a landing", () => {
    at([MOBILE]);
    const page = el().querySelector<HTMLElement>('.main-container')!;
    const header = el().querySelector<HTMLElement>('app-header')!;
    const standing = getComputedStyle(page).scrollPaddingTop;

    header.classList.add('scrolled-away');
    const away = getComputedStyle(page).scrollPaddingTop;
    header.classList.remove('scrolled-away');

    expect(standing).withContext('with the header on screen: its 64px and the safe area').toBe(getComputedStyle(page).paddingTop);
    expect(parseFloat(standing)).withContext('with the header on screen').toBeGreaterThanOrEqual(64);
    expect(away).withContext('with the header scrolled away').toBe(standing);
  });

  it('marks the body while the bottom nav is shown, and takes the mark away with the shell', () => {
    const marked = () => document.body.classList.contains('bottom-nav-shown');
    fixture.detectChanges();
    expect(marked()).withContext('on desktop').toBeFalse();

    at([MOBILE]);
    expect(marked()).withContext('on a phone').toBeTrue();

    at([DESKTOP]);
    expect(marked()).withContext('back on desktop').toBeFalse();

    at([MOBILE]);
    fixture.destroy();
    expect(marked()).withContext('once the shell is gone').toBeFalse();
  });

  it('opens a notice above its own bottom nav on a phone, and only there', async () => {
    document.documentElement.style.setProperty('--safe-bottom', '34px');
    let notice: ActionNotice | undefined;
    try {
      fixture.detectChanges();
      at([MOBILE]);
      notice = TestBed.inject(NotificationService).withAction('Deleted Coffee', 'Undo');
      await settled();
      const container = noticeContainer();
      const bar = el().querySelector<HTMLElement>('.bottom-nav-container')!;

      expect(bar.getBoundingClientRect().top - container.getBoundingClientRect().bottom)
        .withContext("on a phone with a home indicator's 34px inset, the shell's own bar's top edge below the notice's bottom edge")
        .toBeCloseTo(8, 0);

      at([DESKTOP]);
      expect(document.documentElement.clientHeight - container.getBoundingClientRect().bottom)
        .withContext("on desktop, the window's bottom edge below the notice's: Material's own margin, and no lift")
        .toBeCloseTo(8, 0);
    } finally {
      notice?.dismiss();
      await settled();
      document.documentElement.style.removeProperty('--safe-bottom');
    }
  });

  it('gives its page room at the end on a phone while a notice with an action is up, so the last row scrolls clear of it', async () => {
    document.documentElement.style.setProperty('--safe-bottom', '34px');
    let notice: ActionNotice | undefined;
    const page = (): HTMLElement => el().querySelector<HTMLElement>('.main-container')!;
    try {
      fixture.detectChanges();
      at([MOBILE]);
      const filler = document.createElement('div');
      filler.style.height = `${document.documentElement.clientHeight}px`;
      const last = document.createElement('button');
      last.type = 'button';
      last.textContent = 'Rent';
      last.style.cssText = 'display: block; width: 100%; height: 40px; margin: 0;';
      el().querySelector('.content-wrapper')!.append(filler, last);
      const messages = [
        ['one line', 'Deleted Coffee'],
        ['three lines or more', `Deleted ${'Weekly groceries and household supplies from the market '.repeat(5)}`],
      ] as const;
      for (const [lines, message] of messages) {
        last.blur();
        page().scrollTop = page().scrollHeight;
        notice = TestBed.inject(NotificationService).withAction(message, 'Undo');
        await settled();
        const container = noticeContainer();
        if (lines !== 'one line') {
          expect(container.getBoundingClientRect().height).withContext(`the notice's height, on ${lines}`).toBeGreaterThanOrEqual(88);
        }
        expect(container.getBoundingClientRect().top)
          .withContext(`on ${lines}, the notice's top edge, above the bottom edge of the last row at the page's end`)
          .toBeLessThan(last.getBoundingClientRect().bottom);
        expect(getComputedStyle(page()).paddingBottom)
          .withContext(`on ${lines}, the page's end: the notice's height and 8px`)
          .toBe(`${container.offsetHeight + 8}px`);

        last.focus();

        expect(document.activeElement).withContext('the last row, focused').toBe(last);
        expect(container.getBoundingClientRect().top - last.getBoundingClientRect().bottom)
          .withContext(`on ${lines}, the notice's top edge, below the focused last row's bottom edge`)
          .toBeCloseTo(8, 0);
        notice.dismiss();
        await settled();
      }
    } finally {
      notice?.dismiss();
      await settled();
      document.documentElement.style.removeProperty('--safe-bottom');
    }
    expect(getComputedStyle(page()).paddingBottom).withContext("the page's end, once the notice has gone").toBe('0px');
  });

  it('takes the docked sidebar out of the layout when it is collapsed', () => {
    fixture.detectChanges();
    component.toggleSidebar();
    fixture.detectChanges();

    expect(el().querySelector('.sidebar-docked')).toBeNull();
    expect(el().querySelector('.main-container')?.classList).not.toContain('with-docked-sidebar');
    expect(el().querySelector('.sidebar-drawer'))
      .withContext('the modal drawer, absent: collapsing on desktop opens none')
      .toBeNull();
  });

  it('removes an open drawer from the document when growing into desktop', () => {
    fixture.detectChanges();
    at([MOBILE]);
    component.toggleSidebar();
    fixture.detectChanges();
    expect(el().querySelector('.sidebar-drawer')).not.toBeNull();

    at([DESKTOP]);

    expect(el().querySelector('.sidebar-drawer')).toBeNull();
    expect(el().querySelector('.sidebar-docked')).not.toBeNull();
  });

  describe('as the first-run welcome closes', () => {
    let closed: Subject<void>;
    let heading: HTMLElement;

    beforeEach(() => {
      closed = new Subject<void>();
      const onboarding = TestBed.inject(OnboardingService) as unknown as {
        shouldShow: WritableSignal<boolean>;
        show: jasmine.Spy;
      };
      onboarding.show.and.returnValue({ afterClosed: () => closed.asObservable() });
      onboarding.shouldShow.set(true);
      fixture.detectChanges();
      heading = document.createElement('h1');
      heading.className = 'page-title';
      heading.tabIndex = -1;
      heading.textContent = 'Dashboard';
      el().querySelector('.content-wrapper')!.appendChild(heading);
    });

    afterEach(() => heading.remove());

    async function close(): Promise<void> {
      closed.next();
      closed.complete();
      fixture.detectChanges();
      await fixture.whenStable();
      TestBed.tick();
    }

    it("hands focus that dropped to the page's heading", async () => {
      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).withContext('precondition: nothing focused behind the welcome').toBe(document.body);

      await close();

      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).withContext("the page's heading").toBe(heading);
    });

    it('leaves focus the dialog gave back to the control that opened it', async () => {
      const opener = document.createElement('button');
      opener.textContent = 'Replay';
      el().querySelector('.content-wrapper')!.appendChild(opener);
      try {
        opener.focus();
        expect(document.activeElement).withContext('precondition: focus back on the opener').toBe(opener);

        await close();

        expect(document.activeElement).withContext('the opener').toBe(opener);
      } finally {
        opener.remove();
      }
    });

    it('waits for a dialog the close opened to close before handing dropped focus to the heading', async () => {
      const dialog = TestBed.inject(MatDialog);
      const next = dialog.open(StandInDialogComponent, { autoFocus: false });
      try {
        fixture.detectChanges();
        await fixture.whenStable();
        TestBed.tick();
        (document.activeElement as HTMLElement | null)?.blur();
        expect(document.activeElement).withContext('precondition: focus on the document, as it is before an opening dialog takes it').toBe(document.body);

        await close();

        expect(document.activeElement).withContext('nothing under the open dialog').toBe(document.body);

        next.close();
        fixture.detectChanges();
        await fixture.whenStable();
        TestBed.tick();

        expect(dialog.openDialogs.length).withContext('precondition: every dialog closed').toBe(0);
        expect(document.activeElement).withContext("the page's heading, once every dialog has closed").toBe(heading);
      } finally {
        dialog.closeAll();
      }
    });
  });
});

describe('MainLayoutComponent, its real bottom nav under a notice on a phone', () => {
  let fixture: ComponentFixture<MainLayoutComponent>;
  let breakpoint$: BehaviorSubject<BreakpointState>;

  const el = () => fixture.nativeElement as HTMLElement;

  /**
   * Whether the window is a portrait handset's, which Material's snack bar asks through Breakpoints.HandsetPortrait,
   * `(max-width: 599.98px) and (orientation: portrait)`: only then does it mark the notice's pane
   * `mat-mdc-snack-bar-handset`. A case turns it off for a window under 600px that is wider than it is tall, a small
   * phone held sideways, where the shell shows its bar all the same.
   */
  let handsetPortrait: boolean;

  /**
   * The answer to each media query the shell and Material's snack bar ask for. Material asks for
   * Breakpoints.HandsetPortrait alone and is answered from `handsetPortrait`; the shell asks for the app's own
   * breakpoints, which no orientation is part of, and is answered from `breakpoint$`.
   */
  const observe = (query: string | readonly string[]) =>
    [query].flat().includes(Breakpoints.HandsetPortrait)
      ? of<BreakpointState>({ matches: handsetPortrait, breakpoints: { [Breakpoints.HandsetPortrait]: handsetPortrait } })
      : breakpoint$.asObservable();

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
    breakpoint$ = new BehaviorSubject<BreakpointState>(state([DESKTOP]));
    handsetPortrait = true;

    await TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: BreakpointObserver, useValue: { observe } },
        {
          provide: OnboardingService,
          useValue: { shouldShow: signal(false), show: jasmine.createSpy('show') },
        },
        {
          provide: KeyboardShortcutService,
          useValue: jasmine.createSpyObj('KeyboardShortcutService', [
            'handleAddHotkey', 'handlePaletteHotkey', 'handleHelpHotkey', 'handleUndoHotkey',
          ]),
        },
        {
          provide: QuickAddService,
          useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction', 'openScanReceipt', 'openImportPhotos']),
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(MainLayoutComponent, {
        set: { imports: [A11yModule, TranslatePipe, BottomNavComponent], schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(MainLayoutComponent);
  });

  afterEach(() => localStorage.removeItem('homeaccount.sidebar-collapsed'));

  /** Lets the shell render and a notice on Material's real snack bar settle. */
  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** What a tap at the centre of `target` lands on, and whether that is `target` or inside it. */
  function tapAtCentre(target: Element): { landsOn: Element | null; reaches: boolean } {
    const box = target.getBoundingClientRect();
    const landsOn = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { landsOn, reaches: !!landsOn && target.contains(landsOn) };
  }

  /** An element as a failure names it: its tag and its classes. */
  const nameOf = (node: Element | null) =>
    node ? `${node.tagName.toLowerCase()}${[...node.classList].map(each => `.${each}`).join('')}` : 'nothing';

  /** What a case reads of a notice with an action that stands above the phone's bar. */
  interface RaisedNotice {
    /** The wrapper the overlay lays the notice's pane in, as wide as the window unless a case holds it. */
    wrapper: HTMLElement;
    container: HTMLElement;
    label: HTMLElement;
    undo: HTMLElement;
    bar: HTMLElement;
    /** How many times Undo has been pressed. */
    undone: () => number;
  }

  /**
   * Raises a notice with an action above the phone's bar, over a home indicator's 34px inset, and hands its parts to
   * `read`; the notice and the inset go afterwards, whatever `read` did.
   */
  async function withNotice(message: string, read: (raised: RaisedNotice) => void | Promise<void>, action = 'Undo'): Promise<void> {
    document.documentElement.style.setProperty('--safe-bottom', '34px');
    let notice: ActionNotice | undefined;
    try {
      fixture.detectChanges();
      breakpoint$.next(state([MOBILE]));
      fixture.detectChanges();
      notice = TestBed.inject(NotificationService).withAction(message, action);
      let undone = 0;
      notice.onAction(() => (undone += 1));
      await settled();

      const container = document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container');
      const wrapper = container?.closest<HTMLElement>('.cdk-global-overlay-wrapper');
      const label = container?.querySelector<HTMLElement>('.mdc-snackbar__label');
      const undo = container?.querySelector<HTMLElement>('button');
      const bar = el().querySelector<HTMLElement>('.bottom-nav-container');
      expect(container).withContext('the notice').not.toBeNull();
      expect(wrapper).withContext("the notice's overlay wrapper").toBeTruthy();
      expect(label).withContext("the notice's label").toBeTruthy();
      expect(undo).withContext("the notice's Undo").toBeTruthy();
      expect(bar).withContext("the shell's bottom nav").not.toBeNull();
      if (!container || !wrapper || !label || !undo || !bar) return;
      await read({ wrapper, container, label, undo, bar, undone: () => undone });
    } finally {
      notice?.dismiss();
      await settled();
      document.documentElement.style.removeProperty('--safe-bottom');
    }
  }

  /**
   * Raises a notice with an action above the phone's bar and fails the case unless Material has marked its pane a
   * handset's or left it unmarked, as `handset` says, the bar stands 8px under the notice, a tap at the centre of each
   * of the bar's four tabs and of Add reaches it, and one at the centre of Undo presses it. The pane holds the lift's
   * margin, so it lies over the bar: over the centre of one of its parts at least, or no tap would have a pane to pass.
   */
  async function expectTapsToReachTheBar({ handset }: { handset: boolean }): Promise<void> {
    await withNotice('Deleted Coffee', async ({ container, undo, bar, undone }) => {
      const parts = Array.from(el().querySelectorAll<HTMLElement>('.bottom-nav .nav-item, .bottom-nav .action-button'));
      const pane = container.closest<HTMLElement>('.cdk-overlay-pane');
      expect(parts.length).withContext("the bar's four tabs and its Add").toBe(5);
      expect(pane).withContext("the notice's pane").not.toBeNull();
      if (!pane) return;

      expect(pane.classList.contains('mat-mdc-snack-bar-handset'))
        .withContext("the notice's pane, which Material marks as a handset's on a portrait phone and nowhere else")
        .toBe(handset);
      expect(bar.getBoundingClientRect().top - container.getBoundingClientRect().bottom)
        .withContext("the bar's top edge below the notice's bottom edge, the lift a home indicator's 34px inset gives, as before")
        .toBeCloseTo(8, 0);
      const over = pane.getBoundingClientRect();
      const covered = parts.filter(part => {
        const box = part.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        return over.left <= x && x <= over.right && over.top <= y && y <= over.bottom;
      });
      expect(covered.length).withContext("the bar's parts whose centre the notice's pane lies over").toBeGreaterThan(0);
      for (const part of parts) {
        const { landsOn, reaches } = tapAtCentre(part);
        expect(reaches)
          .withContext(`a tap at the centre of ${part.getAttribute('aria-label')}, past the notice's pane, which holds the lift's margin over the bar; it lands on ${nameOf(landsOn)}`)
          .toBeTrue();
      }

      const { landsOn, reaches } = tapAtCentre(undo);
      expect(reaches).withContext(`a tap at the centre of Undo, which lands on ${nameOf(landsOn)}`).toBeTrue();
      (landsOn as HTMLElement | null)?.click();
      await settled();
      expect(undone()).withContext('Undo, pressed where the tap landed').toBe(1);
    });
  }

  it("lets a tap on each of the bar's tabs and on Add reach it while a notice with an action stands above the bar on a portrait phone, where Material marks the notice's pane as a handset's, the notice's own Undo still taking one", async () => {
    await expectTapsToReachTheBar({ handset: true });
  });

  it("lets a tap on each of the bar's tabs and on Add reach it while a notice with an action stands above the bar in a window under 600px that is wider than it is tall, where Material leaves the notice's pane unmarked, the notice's own Undo still taking one", async () => {
    handsetPortrait = false;

    await expectTapsToReachTheBar({ handset: false });
  });

  /** The name of the long row: a URL whose longest unbroken piece no line of a 320px window's notice holds. */
  const LONG_URL = 'https://example.com/billing/invoices/2026-11/receipt-000184.pdf';

  /** The selector that lowers the floor of a notice's surface, off a handset's pane, which Material floors itself. */
  const SURFACE_FLOOR = '.cdk-overlay-pane:not(.mat-mdc-snack-bar-handset) > .mat-mdc-snack-bar-container .mat-mdc-snackbar-surface';

  /**
   * Holds the notice's overlay wrapper to a 320px window: 320px wide from the window's left edge, and cutting what
   * leaves it, as a window's edge does, so a tap out there reaches nothing. The notice's words take the face a width
   * case pins (docs/testing.md, Karma serves no fonts). Karma's own window stays 756px wide and `vw` still reads it,
   * so what the stylesheet sizes by `vw` is read in a window of that width instead (`inOwnWindow`).
   */
  function holdTo320({ wrapper }: RaisedNotice): void {
    wrapper.style.width = '320px';
    wrapper.style.overflow = 'hidden';
    pinToggleFace(wrapper);
  }

  /**
   * Fails the case unless the notice stands inside the 320px window its wrapper is held to, Material's 8px margin
   * either side of it, with Undo wholly inside the window, the bar 8px under the notice, and a tap at Undo's centre
   * pressing it.
   */
  async function expectWholeInItsWindow({ wrapper, container, undo, bar, undone }: RaisedNotice): Promise<void> {
    const edge = wrapper.getBoundingClientRect();
    const box = container.getBoundingClientRect();
    const action = undo.getBoundingClientRect();
    expect(edge.width).withContext("the window's width, as the wrapper holds it").toBe(320);
    expect(box.left - edge.left).withContext("the notice's left edge, inside the window's by Material's 8px margin").toBeCloseTo(8, 0);
    expect(edge.right - box.right).withContext("the notice's right edge, inside the window's by Material's 8px margin").toBeCloseTo(8, 0);
    expect(action.left).withContext("Undo's left edge, inside the window's").toBeGreaterThanOrEqual(edge.left);
    expect(action.right).withContext("Undo's right edge, inside the window's").toBeLessThanOrEqual(edge.right);
    expect(bar.getBoundingClientRect().top - box.bottom)
      .withContext("the bar's top edge below the notice's bottom edge, the lift")
      .toBeCloseTo(8, 0);

    const { landsOn, reaches } = tapAtCentre(undo);
    expect(reaches).withContext(`a tap at the centre of Undo, which lands on ${nameOf(landsOn)}`).toBeTrue();
    if (!reaches) return;
    (landsOn as HTMLElement).click();
    await settled();
    expect(undone()).withContext('Undo, pressed where the tap landed').toBe(1);
  }

  it('keeps a notice that names a long URL, and its Undo, inside a 320px window: the URL breaks where a line ends, and a tap on Undo presses it', async () => {
    await withNotice(`Deleted “${LONG_URL}”`, async raised => {
      holdTo320(raised);

      expect(getComputedStyle(raised.label).overflowWrap).withContext("the label's overflow-wrap").toBe('anywhere');
      expect(textLines(raised.label)).withContext("the lines the notice's words take").toBeGreaterThan(1);
      await expectWholeInItsWindow(raised);
    });
  });

  it('leaves a short notice in a 320px window as it stood: on one line, as wide as the window less its margins, 8px above the bar', async () => {
    await withNotice('Deleted “Parking garage”', async raised => {
      holdTo320(raised);

      expect(textLines(raised.label)).withContext("the lines the notice's words take").toBe(1);
      await expectWholeInItsWindow(raised);
    });
  });

  for (const [locale, name] of [
    ['ja', 'スターバックス コーヒー 渋谷スクランブルスクエア店'],
    ['tc', '星巴克咖啡 台北車站微風門市'],
  ] as const) {
    it(`keeps the delete notice in ${locale}'s own words, and its action, whole inside a 320px window: the sentence on lines the label holds, the action's words on one line beside it, and a tap on it pressing it (#671)`, async () => {
      const t = catalogTranslator(locale, { strict: true });
      const message = t('transactions.deleted', { description: quotedTransactionName(name, t) });
      const action = t('common.undo');
      expect(message).withContext('the sentence, which quotes the row').toContain(name);

      await withNotice(
        message,
        async raised => {
          holdTo320(raised);

          expect(raised.undo.textContent?.trim()).withContext("the action's words").toBe(action);
          expect(textLines(raised.undo)).withContext("the lines the action's words take").toBe(1);
          expect(raised.label.scrollWidth).withContext("the label's words against its box, across").toBeLessThanOrEqual(raised.label.clientWidth);
          expect(raised.label.getBoundingClientRect().right)
            .withContext("the label's end edge, before the action's start")
            .toBeLessThanOrEqual(raised.undo.getBoundingClientRect().left + 0.5);
          const box = raised.container.getBoundingClientRect();
          const words = raised.label.getBoundingClientRect();
          expect(words.top).withContext("the label's top, inside the notice").toBeGreaterThanOrEqual(box.top - 0.5);
          expect(words.bottom).withContext("the label's foot, inside the notice").toBeLessThanOrEqual(box.bottom + 0.5);
          await expectWholeInItsWindow(raised);
        },
        action
      );
    });
  }

  /** The rules outside any media query whose selector is `selector` and that declare `property`. */
  const declaring = (selector: string, property: string): CSSStyleRule[] =>
    styleRules()
      .filter(({ media, rule }) => media === null && rule.selectorText === selector && rule.style.getPropertyValue(property) !== '')
      .map(({ rule }) => rule);

  /**
   * `value` as the CSSOM writes it back for `property`. Chrome sorts the terms of a sum, so `calc(100vw - 16px)` reads
   * back as `calc(-16px + 100vw)`; a case names a value as the stylesheet spells it and compares what both read as.
   */
  function asWritten(property: string, value: string): string {
    const probe = document.createElement('div');
    probe.style.setProperty(property, value);
    return probe.style.getPropertyValue(property);
  }

  it("declares one cap for a notice's container, the window less Material's two 8px margins, and one floor for its surface off a handset, 344px or that cap where the cap is less", () => {
    const cap = declaring('.mat-mdc-snack-bar-container', 'max-width');
    expectOneRule(cap);
    expect(cap[0]?.style.maxWidth).withContext("the container's max-width").toBe(asWritten('max-width', 'calc(100vw - 16px)'));

    const floor = declaring(SURFACE_FLOOR, 'min-width');
    expectOneRule(floor);
    expect(floor[0]?.style.minWidth)
      .withContext("the surface's min-width")
      .toBe(asWritten('min-width', 'min(344px, calc(100vw - 16px))'));
  });

  /** A copy of the notice now up, in a window of its own that a case sizes. */
  interface NoticeCopy {
    /** The frame's window, where `vw` and a computed style read the frame's own width. */
    view: Window;
    pane: HTMLElement;
    container: HTMLElement;
    surface: HTMLElement;
    undo: HTMLElement;
    /** Sizes the window, and reads back the width it shows. */
    sizeTo: (width: number, height: number) => number;
  }

  /**
   * Hands `read` a copy of `live`, the container of the notice now up, in a window of its own: an inline frame that
   * holds every rule of this page's stylesheets, Material's own for the notice among them, in their order, and a copy
   * of the notice's overlay container. In it `vw` reads the frame's width, as it reads the window's on a phone, which
   * Karma's 756px window never is, so a rule sized by `vw` is read there through the whole cascade. Font faces are
   * left out, so the frame asks the server for none, and the copy's words take the face a width case pins. The test
   * page's own scrollbar (test-page.scss) is taken off the frame's body: a phone's takes no width from its window, and
   * the app's document does not scroll. The frame leaves the page afterwards, whatever `read` did.
   */
  function inOwnWindow(live: HTMLElement, read: (copy: NoticeCopy) => void): void {
    const frame = document.createElement('iframe');
    frame.style.border = '0';
    document.body.appendChild(frame);
    try {
      const view = frame.contentWindow!;
      view.document.open();
      view.document.write('<!DOCTYPE html><html><head></head><body></body></html>');
      view.document.close();
      view.document.body.style.overflow = 'hidden';
      const sheet = view.document.createElement('style');
      sheet.textContent = Array.from(document.styleSheets)
        .flatMap(each => Array.from(each.cssRules))
        .filter(rule => !(rule instanceof CSSFontFaceRule))
        .map(rule => rule.cssText)
        .join('\n');
      view.document.head.appendChild(sheet);
      view.document.body.appendChild(view.document.importNode(live.closest('.cdk-overlay-container')!, true));
      const container = view.document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container')!;
      pinToggleFace(container.closest<HTMLElement>('.cdk-global-overlay-wrapper')!);
      expect(view.document.compatMode).withContext("the frame's document, in standards mode").toBe('CSS1Compat');
      read({
        view,
        pane: container.closest<HTMLElement>('.cdk-overlay-pane')!,
        container,
        surface: container.querySelector<HTMLElement>('.mat-mdc-snackbar-surface')!,
        undo: container.querySelector<HTMLElement>('button')!,
        sizeTo: (width, height) => {
          frame.style.width = `${width}px`;
          frame.style.height = `${height}px`;
          return view.document.documentElement.clientWidth;
        },
      });
    } finally {
      frame.remove();
    }
  }

  for (const { width, height, query, name } of [
    { width: 768, height: 1024, query: TABLET, name: 'tablet' },
    { width: 1440, height: 900, query: DESKTOP, name: 'desktop' },
  ]) {
    it(`leaves the last row of a full ${name} page clear of a notice with an action, read in a window ${width}px wide, and settles back once the notice has gone`, async () => {
      fixture.detectChanges();
      breakpoint$.next(state([query]));
      handsetPortrait = false;
      const filler = document.createElement('div');
      filler.style.height = '2000px';
      const last = document.createElement('div');
      last.className = 'last-row';
      last.style.height = '40px';
      el().querySelector('.content-wrapper')!.append(filler, last);
      const notice = TestBed.inject(NotificationService).withAction('Deleted Coffee', 'Undo');
      await settled();
      try {
        const live = document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container')!;
        inOwnWindow(live, ({ view, container, sizeTo }) => {
          view.document.body.prepend(view.document.importNode(el(), true));
          expect(sizeTo(width, height)).withContext("the width the frame's window shows").toBe(width);
          const page = view.document.querySelector<HTMLElement>('.main-container')!;
          const row = view.document.querySelector<HTMLElement>('.last-row')!;
          const gap = (): number => {
            page.scrollTop = page.scrollHeight;
            return Math.round(container.getBoundingClientRect().top - row.getBoundingClientRect().bottom);
          };
          expect(row.getBoundingClientRect().right).withContext("the row, under the notice's columns").toBeGreaterThan(container.getBoundingClientRect().left);

          expect(gap()).withContext("without the notice's room, from the last row's foot to the notice's top, px").toBe(-32);

          view.document.body.className = document.body.className;
          view.document.body.style.setProperty('--action-notice-height', document.body.style.getPropertyValue('--action-notice-height'));
          expect(gap()).withContext("with the notice's room, from the last row's foot to the notice's top, px").toBeGreaterThanOrEqual(8);
        });
      } finally {
        notice.dismiss();
        await settled();
      }
      expect(getComputedStyle(el().querySelector('.main-container')!).paddingBottom).withContext('the room, once the notice has gone').toBe('0px');
    });
  }

  /** The left and right edges of `node` in its own window, to the px. */
  function edges(node: Element): number[] {
    const box = node.getBoundingClientRect();
    return [Math.round(box.left), Math.round(box.right)];
  }

  it("caps a long-URL notice at the window less Material's two 8px margins in a window 320px wide, read in a window of that width: the notice and its Undo end inside it", async () => {
    await withNotice(`Deleted “${LONG_URL}”`, raised => {
      inOwnWindow(raised.container, ({ view, pane, container, surface, undo, sizeTo }) => {
        expect(sizeTo(320, 568)).withContext("the width the frame's window shows, a portrait phone's").toBe(320);

        expect(pane.classList.contains('mat-mdc-snack-bar-handset')).withContext("the copied pane, a handset's").toBeTrue();
        expect(view.getComputedStyle(container).maxWidth).withContext("the container's cap").toBe('304px');
        expect(view.getComputedStyle(surface).minWidth).withContext("the surface's floor on a handset, Material's own").toBe('0px');
        expect(edges(container)).withContext("the container's left and right edges").toEqual([8, 312]);
        expect(undo.getBoundingClientRect().right).withContext("Undo's right edge, inside the container's").toBeLessThanOrEqual(312);
      });
    });
  });

  it("lowers the 344px floor of a notice's surface to the window less its margins only in a window under 360px, off a handset, read in windows 340px, 360px and 568px wide", async () => {
    handsetPortrait = false;

    await withNotice('Deleted “Parking garage”', raised => {
      inOwnWindow(raised.container, ({ view, pane, container, surface, sizeTo }) => {
        expect(pane.classList.contains('mat-mdc-snack-bar-handset')).withContext("the handset's mark on the copied pane, which Material leaves off here").toBeFalse();
        const floor = (): string => view.getComputedStyle(surface).minWidth;

        expect(sizeTo(340, 300)).withContext("the width the frame's window shows, under 360px and wider than it is tall").toBe(340);
        expect(floor()).withContext("the surface's floor at 340px, the container's cap").toBe('324px');
        expect(edges(container)).withContext("a short notice's left and right edges at 340px, 8px inside the window's").toEqual([8, 332]);

        expect(sizeTo(360, 300)).withContext("the width the frame's window shows").toBe(360);
        expect(floor()).withContext("the surface's floor at 360px, Material's 344px").toBe('344px');
        expect(edges(container)).withContext("a short notice's left and right edges at 360px, 8px inside the window's").toEqual([8, 352]);

        expect(sizeTo(568, 320)).withContext("the width the frame's window shows, a small phone's held sideways").toBe(568);
        expect(floor()).withContext("the surface's floor at 568px, Material's 344px").toBe('344px');
        expect(view.getComputedStyle(container).maxWidth).withContext("the container's cap at 568px").toBe('552px');
        expect(edges(container)).withContext("a short notice's left and right edges at 568px, 344px wide in the window's middle").toEqual([112, 456]);
      });
    });
  });
});


/** Somewhere for the router to land; the drawer is what is under test. */
@Component({ standalone: true, template: '' })
class StubPage {}

describe('MainLayoutComponent, the phone drawer with its real header and sidebar: where focus goes as it opens (#605)', () => {
  let fixture: ComponentFixture<MainLayoutComponent>;

  const el = () => fixture.nativeElement as HTMLElement;
  const drawer = () => el().querySelector<HTMLElement>('.sidebar-drawer');
  const menuButton = () => el().querySelector<HTMLElement>('app-header button.menu-button')!;
  const link = (route: string) => drawer()!.querySelector<HTMLElement>(`a.nav-item[href="${route}"]`)!;

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');

    await TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'transactions', component: StubPage },
          { path: 'import/file', component: StubPage },
        ]),
        { provide: BreakpointObserver, useValue: { observe: () => of(state([MOBILE])) } },
        { provide: OnboardingService, useValue: { shouldShow: signal(false), show: jasmine.createSpy('show') } },
        {
          provide: KeyboardShortcutService,
          useValue: {
            ...jasmine.createSpyObj('KeyboardShortcutService', [
              'handleAddHotkey', 'handlePaletteHotkey', 'handleHelpHotkey', 'handleUndoHotkey', 'openPalette',
            ]),
            paletteOpened: signal(false),
            characterShortcuts: signal(true),
          },
        },
        { provide: AuthService, useValue: { currentUser: signal<User | null>({ id: 'u1', displayName: 'Tester' } as User) } },
        provideNoPendingDelete(),
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(MainLayoutComponent, {
        set: { imports: [A11yModule, TranslatePipe, HeaderComponent, SidebarComponent], schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
  });

  afterEach(() => localStorage.removeItem('homeaccount.sidebar-collapsed'));

  /** The shell on `url` at a phone's width, its drawer opened from the header's menu button, which holds focus. */
  async function openDrawerOn(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(MainLayoutComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(drawer()).withContext('precondition: the drawer, closed').toBeNull();

    menuButton().focus();
    expect(document.activeElement).withContext('precondition: focus on the menu button').toBe(menuButton());
    menuButton().click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(drawer()).withContext('the drawer, open').not.toBeNull();
  }

  it("puts focus on the current page's link on /transactions, and on Dashboard no more", async () => {
    await openDrawerOn('/transactions');

    expect(document.activeElement).toBe(link('/transactions'));

    fixture.detectChanges();
    await fixture.whenStable();
    expect(link('/transactions').getAttribute('aria-current')).withContext('the focused link, which is the marked one').toBe('page');
  });

  it('puts focus on the nav and on no link on /import/file, which no link owns', async () => {
    await openDrawerOn('/import/file');
    const nav = drawer()!.querySelector('nav') as HTMLElement;

    expect(document.activeElement).toBe(nav);
    expect(drawer()!.querySelectorAll('a.nav-item:focus').length).withContext('links holding focus, which Material would tint').toBe(0);
    expect(drawer()!.querySelectorAll('[aria-current], .active, .mdc-list-item--activated').length)
      .withContext('items drawn or announced as the current page')
      .toBe(0);
  });

  it('leaves the first link the next stop of a Tab from the nav', async () => {
    await openDrawerOn('/import/file');
    const nav = drawer()!.querySelector('nav') as HTMLElement;
    const checker = TestBed.inject(InteractivityChecker);
    const stops = Array.from(nav.querySelectorAll<HTMLElement>('*')).filter(node => checker.isTabbable(node));

    expect(checker.isFocusable(nav)).withContext('the nav, focusable').toBeTrue();
    expect(checker.isTabbable(nav)).withContext('the nav, a Tab stop of its own').toBeFalse();
    expect(stops[0]).withContext('the first Tab stop inside the focused nav, in document order').toBe(link('/dashboard'));
    expect(stops.length).withContext('every link, still a Tab stop').toBe(9);
  });

  for (const url of ['/transactions', '/import/file']) {
    it(`returns focus to the menu button when Escape closes the drawer on ${url}`, async () => {
      await openDrawerOn(url);

      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(drawer()).withContext('the drawer, closed').toBeNull();
      expect(document.activeElement).toBe(menuButton());
    });
  }
});
