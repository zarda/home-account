import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';

import { RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { A11yModule } from '@angular/cdk/a11y';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { map, take } from 'rxjs/operators';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { OnboardingService } from '../../../core/services/onboarding.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { HeaderComponent } from '../header/header.component';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { OfflineLineComponent } from '../offline-line/offline-line.component';
import { StaleLineComponent } from '../stale-line/stale-line.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../utils/focus-when-rendered';
import { swallowed } from '../../../core/utils/swallowed.utils';

/** localStorage key for the user's docked-sidebar collapse preference. */
const SIDEBAR_COLLAPSED_KEY = 'homeaccount.sidebar-collapsed';

/** The body's class while the phone's bottom nav is shown; styles.scss lifts a notice over the bar by it. */
const BOTTOM_NAV_SHOWN = 'bottom-nav-shown';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    A11yModule,
    HeaderComponent,
    SidebarComponent,
    BottomNavComponent,
    OfflineLineComponent,
    StaleLineComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.scss',
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(document:keydown.n)': 'onAddHotkey($event)',
    '(document:keydown.control.k)': 'onPaletteHotkey($event)',
    '(document:keydown.meta.k)': 'onPaletteHotkey($event)',
    '(document:keydown.?)': 'onHelpHotkey($event)',
    '(document:keydown.shift.?)': 'onHelpHotkey($event)',
    '(document:keydown.control.z)': 'onUndoHotkey($event)',
    '(document:keydown.meta.z)': 'onUndoHotkey($event)',
  },
})
export class MainLayoutComponent {
  private breakpointObserver = inject(BreakpointObserver);
  private onboarding = inject(OnboardingService);
  private dialog = inject(MatDialog);
  private keyboardShortcuts = inject(KeyboardShortcutService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * Overlay-drawer open state (tablet/mobile only). Never auto-opens:
   * desktop uses the docked sidebar instead of a modal drawer.
   */
  sidebarOpen = signal(false);

  /** Docked-sidebar collapse preference (desktop only), persisted. */
  sidebarCollapsed = signal(this.readCollapsePreference());

  constructor() {
    effect(() => {
      if (!this.isOverlayMode()) {
        this.sidebarOpen.set(false);
      }
    });

    effect(() => {
      if (this.onboarding.shouldShow()) {
        this.showWelcome();
      }
    });

    const body = inject(DOCUMENT).body;
    effect(onCleanup => {
      body.classList.toggle(BOTTOM_NAV_SHOWN, this.isMobile());
      onCleanup(() => body.classList.remove(BOTTOM_NAV_SHOWN));
    });
  }

  /**
   * The app's one breakpoint scale (core/layout/breakpoints.ts):
   * <600 mobile · 600–1023 tablet (overlay drawer) · ≥1024 docked sidebar.
   */
  private breakpoint$ = this.breakpointObserver.observe([
    APP_BREAKPOINTS.mobile,
    APP_BREAKPOINTS.tablet,
    APP_BREAKPOINTS.desktop,
  ]);

  private breakpointSignal = toSignal(
    this.breakpoint$.pipe(
      map((result) => ({
        isMobile: result.breakpoints[APP_BREAKPOINTS.mobile],
        isTablet: result.breakpoints[APP_BREAKPOINTS.tablet],
        isDesktop: result.breakpoints[APP_BREAKPOINTS.desktop],
      }))
    ),
    { initialValue: { isMobile: false, isTablet: false, isDesktop: true } }
  );

  isMobile = computed(() => this.breakpointSignal().isMobile);
  isTablet = computed(() => this.breakpointSignal().isTablet);
  isDesktop = computed(() => this.breakpointSignal().isDesktop);

  /** Sidebar should be overlay mode on tablet and mobile */
  isOverlayMode = computed(() => this.isMobile() || this.isTablet());

  /** Docked (non-modal) sidebar: desktop width and not collapsed away. */
  showDockedSidebar = computed(() => this.isDesktop() && !this.sidebarCollapsed());

  /** Whether any sidebar surface is currently visible (drives the header icon). */
  sidebarVisible = computed(() => this.showDockedSidebar() || this.sidebarOpen());

  /**
   * Opens the first-run welcome. It opens over a page with nothing focused,
   * so the dialog has nothing to give focus back to as it closes, and focus
   * would rest on the document. Its add and scan exits open another dialog
   * from the same close, so the hand-off waits until every dialog has closed
   * (afterAllClosed answers at once when none is open); when focus has
   * dropped by the render after that, it goes to the page's heading. Focus
   * left anywhere else stays.
   */
  private showWelcome(): void {
    this.onboarding.show()?.afterClosed().subscribe(() => {
      this.dialog.afterAllClosed.pipe(take(1), takeUntilDestroyed(this.focus.destroyRef)).subscribe(() => {
        focusWhenRendered(this.focus, 'h1.page-title', { onlyIfDropped: true });
      });
    });
  }

  toggleSidebar(): void {
    if (this.isOverlayMode()) {
      this.sidebarOpen.update((open) => !open);
      return;
    }

    const collapsed = !this.sidebarCollapsed();
    this.sidebarCollapsed.set(collapsed);
    this.persistCollapsePreference(collapsed);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  onEscape(): void {
    if (this.isOverlayMode() && this.sidebarOpen()) {
      this.closeSidebar();
    }
  }

  /**
   * A host binding's `$event` is typed `Event` however specific the key
   * qualifier is, so these take `Event` and narrow. Declaring KeyboardEvent
   * here compiles under the test tsconfig and fails `ng build`, which is how
   * it got missed the first time.
   */
  onAddHotkey(event: Event): void {
    this.keyboardShortcuts.handleAddHotkey(event as KeyboardEvent);
  }

  onPaletteHotkey(event: Event): void {
    this.keyboardShortcuts.handlePaletteHotkey(event as KeyboardEvent);
  }

  onHelpHotkey(event: Event): void {
    this.keyboardShortcuts.handleHelpHotkey(event as KeyboardEvent);
  }

  /**
   * Ctrl+Z and Cmd+Z, one binding each, since a binding names its modifier
   * and not the platform's. Shift or Alt held with either makes another key
   * name, which neither binding matches.
   */
  onUndoHotkey(event: Event): void {
    this.keyboardShortcuts.handleUndoHotkey(event as KeyboardEvent);
  }

  onNavItemClicked(): void {
    if (this.isOverlayMode()) {
      this.closeSidebar();
    }
  }

  private readCollapsePreference(): boolean {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  /**
   * Remembers whether the sidebar is collapsed. With storage unavailable (private mode) the
   * preference is session-only.
   */
  private persistCollapsePreference(collapsed: boolean): void {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch (error) {
      swallowed(error, 'with storage unavailable the collapse preference lasts for the session only');
    }
  }
}
