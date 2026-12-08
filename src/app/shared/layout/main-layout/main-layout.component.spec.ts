import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Component, NO_ERRORS_SCHEMA, WritableSignal, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { A11yModule } from '@angular/cdk/a11y';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { BreakpointObserver, BreakpointState, Breakpoints } from '@angular/cdk/layout';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { OnboardingService } from '../../../core/services/onboarding.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { MainLayoutComponent } from './main-layout.component';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { createTranslationStub, provideNoMotion } from '../../../core/services/testing';
import { ActionNotice, NotificationService } from '../../../core/services/notification.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';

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
        expect(offlineLine().nextElementSibling).toBe(page());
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
   * The answer to each media query the shell and Material's snack bar ask for. The window is a portrait
   * phone's, so Material's Breakpoints.HandsetPortrait matches and Material marks the notice's pane as a
   * handset's, the mark the bar's pass-through keys on. A window under 600px held sideways shows the bar
   * too, but does not match HandsetPortrait, so its pane carries no such mark; it is not read here.
   */
  const observe = (query: string | readonly string[]) =>
    [query].flat().includes(Breakpoints.HandsetPortrait)
      ? of<BreakpointState>({ matches: true, breakpoints: { [Breakpoints.HandsetPortrait]: true } })
      : breakpoint$.asObservable();

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
    breakpoint$ = new BehaviorSubject<BreakpointState>(state([DESKTOP]));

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

  it("lets a tap on each of the bar's tabs and on Add reach it while a notice with an action stands above the bar on a portrait phone, where Material marks the notice's pane as a handset's, the notice's own Undo still taking one", async () => {
    document.documentElement.style.setProperty('--safe-bottom', '34px');
    let notice: ActionNotice | undefined;
    try {
      fixture.detectChanges();
      breakpoint$.next(state([MOBILE]));
      fixture.detectChanges();
      notice = TestBed.inject(NotificationService).withAction('Deleted Coffee', 'Undo');
      let undone = 0;
      notice.onAction(() => (undone += 1));
      await settled();

      const bar = el().querySelector<HTMLElement>('.bottom-nav-container');
      const container = document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container');
      const parts = Array.from(el().querySelectorAll<HTMLElement>('.bottom-nav .nav-item, .bottom-nav .action-button'));
      expect(bar).withContext("the shell's bottom nav").not.toBeNull();
      expect(container).withContext('the notice').not.toBeNull();
      expect(parts.length).withContext("the bar's four tabs and its Add").toBe(5);
      if (!bar || !container) return;

      expect(container.closest('.cdk-overlay-pane')?.classList.contains('mat-mdc-snack-bar-handset'))
        .withContext("the notice's pane, which Material marks as a handset's on a portrait phone")
        .toBeTrue();
      expect(bar.getBoundingClientRect().top - container.getBoundingClientRect().bottom)
        .withContext("the bar's top edge below the notice's bottom edge, the lift a home indicator's 34px inset gives, as before")
        .toBeCloseTo(8, 0);
      for (const part of parts) {
        const { landsOn, reaches } = tapAtCentre(part);
        expect(reaches)
          .withContext(`a tap at the centre of ${part.getAttribute('aria-label')}, past the notice's pane, which holds the lift's margin over the bar; it lands on ${nameOf(landsOn)}`)
          .toBeTrue();
      }

      const undo = container.querySelector<HTMLElement>('button');
      expect(undo).withContext("the notice's Undo").not.toBeNull();
      if (!undo) return;
      const { landsOn, reaches } = tapAtCentre(undo);
      expect(reaches).withContext(`a tap at the centre of Undo, which lands on ${nameOf(landsOn)}`).toBeTrue();
      (landsOn as HTMLElement | null)?.click();
      await settled();
      expect(undone).withContext('Undo, pressed where the tap landed').toBe(1);
    } finally {
      notice?.dismiss();
      await settled();
      document.documentElement.style.removeProperty('--safe-bottom');
    }
  });
});

