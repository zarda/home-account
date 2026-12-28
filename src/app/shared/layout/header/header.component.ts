import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostBinding, Injector, Input, NgZone, OnDestroy, OnInit, Output, afterNextRender, afterRenderEffect, computed, effect, inject, linkedSignal, signal, untracked, viewChildren } from '@angular/core';

import { Router, RouterLink, NavigationEnd } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltip, MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../../../core/services/auth.service';
import { PageArrivalService } from '../../../core/services/page-arrival.service';
import { PendingDeleteService } from '../../../core/services/pending-delete.service';
import { SmartSearchOpenerService } from '../../../core/services/smart-search-opener.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { TranslationService } from '../../../core/services/translation.service';
import { accountDisplayName } from '../../../core/utils/person-name.utils';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FitTextDirective } from '../../directives/fit-text.directive';
import { filter, map, Subscription } from 'rxjs';
import { swallowed } from '../../../core/utils/swallowed.utils';

/** localStorage key: the '?' hint was retired on this device. */
const SHORTCUTS_HINT_KEY = 'homeaccount.shortcuts-hint-dismissed';

/**
 * The host class of a header a downward scroll took off screen, by which the stylesheet moves it there.
 * It is the header's own word: `hidden` is also the global stylesheet's display utility, which would take
 * the header out of layout wherever that sheet comes after this component's.
 */
const SCROLLED_AWAY = 'scrolled-away';

/**
 * The events only a reader's own scroll raises: a script's or the browser's move of the page raises none
 * of them. A `keydown` counts only for a key that scrolls a page (scrollsThePage).
 */
const READER_SCROLLS = ['wheel', 'touchmove', 'keydown'] as const;

/** The keys a browser scrolls the page by. Enter is not one: it is what followed the link that navigated. */
const SCROLLING_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

/**
 * Where every scrolling key is the control's own and scrolls no page: a field, where it moves the caret,
 * types a space or changes a choice, and the widgets whose arrows, Home, End and page keys move a
 * choice, an option or an item. A press on one of them, or on anything inside it, is not the reader
 * scrolling.
 */
const KEEPS_ITS_KEYS = [
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role^="menu"]',
].join(', ');

/**
 * Where Space, the arrows, Home and End are the control's own and the page keys are not: a button, which
 * Space presses, and a tab, whose arrows, Home and End change the tab. Neither takes Page Up or Page
 * Down, so the browser scrolls the page for them there as anywhere.
 */
const KEEPS_ALL_BUT_THE_PAGE_KEYS = 'button, [role="tab"]';

/** The two keys a button and a tab leave to the page (KEEPS_ALL_BUT_THE_PAGE_KEYS). */
const PAGE_KEYS: ReadonlySet<string> = new Set(['PageUp', 'PageDown']);

/**
 * Whether an event heard between a navigation's two resets is the reader scrolling: any wheel or touch
 * move, and a press of a scrolling key outside a control that keeps the key for itself (KEEPS_ITS_KEYS,
 * and KEEPS_ALL_BUT_THE_PAGE_KEYS for a key that is no page key). A control that keeps every key wins
 * over a button or a tab around or inside it, as a menu's item is a button. With Ctrl or Alt held the
 * key is a shortcut of the browser's or the app's.
 */
function scrollsThePage(event: Event): boolean {
  if (!(event instanceof KeyboardEvent)) return true;
  if (!SCROLLING_KEYS.has(event.key) || event.ctrlKey || event.altKey) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(KEEPS_ITS_KEYS)) return false;
  return PAGE_KEYS.has(event.key) || !target?.closest(KEEPS_ALL_BUT_THE_PAGE_KEYS);
}

/**
 * When the toolbar runs short, the wordmark gives way and never the buttons: search and the account
 * menu have no other way in, and the title is ornament. appFitText scales it down whole, so a longer
 * translation is made smaller rather than cut.
 */
@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    RouterLink,
    MatToolbarModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
    FitTextDirective,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
  host: {
    '(focusin)': 'showForFocus()',
  },
})
export class HeaderComponent implements OnInit, OnDestroy, AfterViewInit {
  @Input() isSidebarOpen = true;
  @Output() toggleSidebar = new EventEmitter<void>();

  private authService = inject(AuthService);
  private pendingDelete = inject(PendingDeleteService);
  private pageArrival = inject(PageArrivalService);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private ngZone = inject(NgZone);
  private breakpointObserver = inject(BreakpointObserver);
  private smartSearch = inject(SmartSearchOpenerService);
  private keyboardShortcuts = inject(KeyboardShortcutService);
  private translation = inject(TranslationService);
  private lastScrollY = 0;
  private routerSubscription?: Subscription;
  private scrollContainer: HTMLElement | null = null;
  private scrollHandler: (() => void) | null = null;
  private rafPending = false;
  private rafId = 0;
  /** Takes away the listeners of the reset that waits for a render; replaced by each navigation. */
  private stopHearingReader: () => void = () => undefined;

  /** Auto-hide is a mobile pattern; on tablet/desktop the header stays put. */
  private isMobileViewport = toSignal(
    this.breakpointObserver.observe(APP_BREAKPOINTS.mobile).pipe(map((r) => r.matches)),
    { initialValue: false }
  );

  /**
   * The '?' hint speaks to a keyboard, and the docked-desktop width is the
   * one where the app assumes there is one.
   */
  private isDesktopViewport = toSignal(
    this.breakpointObserver.observe(APP_BREAKPOINTS.desktop).pipe(map((r) => r.matches)),
    { initialValue: false }
  );

  /** Per device, not per account: the hint teaches this device's keyboard. */
  private shortcutsHintDismissed = signal(this.readShortcutsHintDismissed());

  /**
   * The one-time '?' hint, at desktop width until it is retired, and only
   * while the account lets '?' act: a hint for a key turned off would teach
   * a key that does nothing. Standing down for the switch retires nothing,
   * so the hint comes back with the keys.
   */
  showShortcutsHint = computed(
    () => this.isDesktopViewport() && !this.shortcutsHintDismissed() && this.keyboardShortcuts.characterShortcuts()
  );

  currentUser = computed(() => this.authService.currentUser());
  isVisible = signal(true);

  /** The name the menu shows, or the catalog's word for an account that gave none. */
  accountName = computed(() =>
    accountDisplayName(this.currentUser()?.displayName, key => this.translation.t(key))
  );

  /**
   * Resets to unfailed whenever the photo URL itself changes, so a stale
   * failure never survives a sign-in as a different account.
   */
  avatarFailed = linkedSignal({ source: () => this.currentUser()?.photoURL, computation: () => false });

  @HostBinding(`class.${SCROLLED_AWAY}`)
  get isHidden(): boolean {
    return !this.isVisible();
  }

  /**
   * The tooltips of Toggle sidebar, Command Palette and Smart Search, in the template's order. A tooltip
   * keeps the element it stands on to itself, so the same three template references are read twice: here
   * for the tooltip, and in `tooltipButtons` for its button.
   */
  private tooltips = viewChildren<MatTooltip>('sidebarTooltip, paletteTooltip, searchTooltip');

  /** The buttons those tooltips stand on, one for one with `tooltips`. */
  private tooltipButtons = viewChildren('sidebarTooltip, paletteTooltip, searchTooltip', { read: ElementRef<HTMLElement> });

  /**
   * Whether the header stands on screen with no slide running. A header that starts on screen does, until
   * it first leaves; after that any change of `isVisible` ends it, the header being away or on its way
   * back, and only `rest` begins it again, once the slide back is over.
   */
  private atRest = linkedSignal<boolean, boolean>({
    source: () => this.isVisible(),
    computation: (visible, previous) => visible && previous === undefined,
  });

  /**
   * Keeps the three tooltips disabled from the moment the header leaves until its slide back has ended.
   * Material places a tooltip once, as it opens, and again on a scroll or a resize; the slide is a
   * transform, which is neither. A tooltip that opened as keyboard focus arrived was placed against a
   * button still off screen, so inside the top of the window, and once the header was back it lay over
   * that button and took its taps.
   */
  tooltipsHeld = computed(() => !this.atRest());

  /**
   * A transition that ended somewhere in the header, heard outside the zone as the scroll is. Only the
   * end of the host's own slide back brings the header to rest: a button's ripple and state layer end
   * transitions of their own, which bubble through the host, and the slide that takes the header away
   * ends here too.
   */
  private slideEnded = (event: TransitionEvent): void => {
    if (!this.ownSlide(event)) return;
    if (this.comingBack()) {
      this.ngZone.run(() => this.rest());
    }
  };

  /**
   * A transition that was cancelled somewhere in the header, heard as `slideEnded` is. A slide back that
   * is cancelled without ending, its transition taken off the host or the host taken out of layout, sends
   * no `transitionend`, and the header would stay held until it next left and came back. It rests only
   * when the header is coming back and holds no slide: when a return interrupts the slide that takes the
   * header away, that slide is cancelled as the slide back starts, the header already asked for, and
   * resting there would let the tooltips go at the start of the slide. The browser sends the cancel in
   * the frame after the style change that replaced the one slide with the other, so the slide back is
   * already among the host's animations when this runs, and `sliding` resolves any pending style itself.
   */
  private slideCancelled = (event: TransitionEvent): void => {
    if (!this.ownSlide(event)) return;
    if (this.comingBack() && !this.sliding()) {
      this.ngZone.run(() => this.rest());
    }
  };

  constructor() {
    effect(() => {
      if (this.keyboardShortcuts.paletteOpened()) {
        untracked(() => this.dismissShortcutsHint());
      }
    });
    afterRenderEffect({
      read: () => {
        if (this.comingBack() && !this.sliding()) {
          untracked(() => this.rest());
        }
      },
    });
    this.ngZone.runOutsideAngular(() => {
      this.host.nativeElement.addEventListener('transitionend', this.slideEnded);
      this.host.nativeElement.addEventListener('transitioncancel', this.slideCancelled);
    });
  }

  ngOnInit(): void {
    this.routerSubscription = this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(() => {
        this.isVisible.set(true);
        this.lastScrollY = 0;
        this.scrollToTop();
        this.scrollToTopOnceRendered();
      });
  }

  /**
   * Puts the page at its top: the content's own scroller, and the document, which is what scrolls where
   * a web view lets the fixed shell move.
   */
  private scrollToTop(): void {
    if (this.scrollContainer) {
      this.scrollContainer.scrollTop = 0;
    }
    const page = document.scrollingElement;
    if (page) {
      page.scrollTop = 0;
    }
  }

  /**
   * Puts the page at its top once more after the arrived page has rendered. At `NavigationEnd` the page
   * has drawn nothing, so an offset the browser gives its content as it arrives comes after the first
   * reset. A page that claimed its arrival lands the reader on a section of its own, and a reader who has
   * scrolled since, by wheel, by touch or by a scrolling key, chose where to be: neither is moved.
   */
  private scrollToTopOnceRendered(): void {
    this.stopHearingReader();
    let readerScrolled = false;
    const heard = (event: Event): void => {
      if (scrollsThePage(event)) readerScrolled = true;
    };
    this.ngZone.runOutsideAngular(() =>
      READER_SCROLLS.forEach(type => document.addEventListener(type, heard, { capture: true, passive: true }))
    );
    const stop = (): void => READER_SCROLLS.forEach(type => document.removeEventListener(type, heard, { capture: true }));
    this.stopHearingReader = stop;
    afterNextRender(
      () => {
        stop();
        if (this.stopHearingReader !== stop) return;
        if (!readerScrolled && !this.pageArrival.landsItself()) {
          this.scrollToTop();
        }
      },
      { injector: this.injector }
    );
  }

  /**
   * Listens to the content's scroll outside the zone, since scroll events fire constantly and must not
   * run app-wide change detection; the zone is entered again only when the header's visibility flips.
   */
  ngAfterViewInit(): void {
    this.scrollContainer = document.querySelector('.main-container');

    if (this.scrollContainer) {
      this.scrollHandler = () => this.scheduleScrollFrame();
      this.ngZone.runOutsideAngular(() => {
        this.scrollContainer!.addEventListener('scroll', this.scrollHandler!, { passive: true });
      });
    }
  }

  private scheduleScrollFrame(): void {
    if (this.rafPending) return;
    this.rafPending = true;
    this.rafId = requestAnimationFrame(() => {
      this.rafPending = false;
      this.evaluateScrollFrame();
    });
  }

  /** One hide/show decision per animation frame (public for the spec). */
  evaluateScrollFrame(): void {
    if (!this.scrollContainer) return;

    const currentScrollY = this.scrollContainer.scrollTop;
    const next = this.computeVisibility(currentScrollY);
    this.lastScrollY = currentScrollY;

    if (next !== this.isVisible()) {
      this.ngZone.run(() => this.isVisible.set(next));
    }
  }

  /**
   * Focus entering the header brings it back on screen, so a Tab, a Shift+Tab or focus handed back to
   * one of its controls never lands where a downward scroll took the header off screen on a phone
   * (WCAG 2.4.7 and 2.4.11).
   */
  showForFocus(): void {
    this.isVisible.set(true);
  }

  /**
   * On a phone a downward scroll past 64px takes the header off screen, and an upward one or the top
   * of the page brings it back. While a control inside it holds focus the browser draws its focus
   * indicator for (a Tab, a Shift+Tab, focus handed back after a key press), the scroll moves nothing,
   * so that control stays on screen. Focus handed back after a tap or a click draws none: Material gives
   * it to the User menu's button each time its menu closes, and the drawer's focus trap to Toggle
   * sidebar as the drawer goes. Then, as once focus has left, the scroll decides.
   */
  private computeVisibility(currentScrollY: number): boolean {
    if (!this.isMobileViewport() || this.keyboardFocus() !== null) {
      return true;
    }
    if (currentScrollY < 10) {
      return true;
    }
    if (currentScrollY > this.lastScrollY && currentScrollY > 64) {
      return false;
    }
    if (currentScrollY < this.lastScrollY) {
      return true;
    }
    return this.isVisible();
  }

  /** The control inside the header that holds focus the browser draws its focus indicator for, or null. */
  private keyboardFocus(): Element | null {
    const active = document.activeElement;
    return active !== null && this.host.nativeElement.contains(active) && active.matches(':focus-visible') ? active : null;
  }

  /**
   * Whether the header is on its way back: asked for, not yet at rest, and its off-screen class taken
   * away by a render. The class is read from the host because the render can come after the asking: the
   * app coalesces the change detection an event starts, and the slide that took the header away may end
   * in between, with the header still off screen.
   */
  private comingBack(): boolean {
    return this.isVisible() && !this.atRest() && !this.host.nativeElement.classList.contains(SCROLLED_AWAY);
  }

  /** Whether a transition event is of the host's own slide: the host's, and for its transform. */
  private ownSlide(event: TransitionEvent): boolean {
    return event.target === this.host.nativeElement && event.propertyName === 'transform';
  }

  /**
   * Whether the host still holds a transition on its transform, its slide. Read after the render that
   * brought the header back: a header whose transition is off, or that a render never moved, slides
   * nowhere, and no `transitionend` will come for it.
   */
  private sliding(): boolean {
    return this.host.nativeElement
      .getAnimations()
      .some(animation => animation instanceof CSSTransition && animation.transitionProperty === 'transform');
  }

  /**
   * The header is back and still. The tooltips are let go, and the one whose button holds keyboard focus
   * is opened, as Material would have opened it when that focus arrived; with no such focus, the one
   * whose button the pointer rests on. `show` does nothing on a disabled tooltip, so it waits for the
   * render that carries the binding to the three.
   */
  private rest(): void {
    this.atRest.set(true);
    afterNextRender(() => this.showFocusedTooltip(), { injector: this.injector });
  }

  /**
   * Opens the tooltip of the button that holds keyboard focus, inside the zone, as Material opens one.
   * When none does, it opens the one the pointer rests on: a disabled tooltip does not open for a
   * pointer that arrived while it was disabled, and no `mouseenter` comes for a pointer that never
   * moved, so the header slid back under it would show nothing until the pointer left and returned.
   * Keyboard focus wins when both exist, as one tooltip is what a reader follows.
   *
   * The pointer's tooltip is opened by handing its button the `mouseenter` the still pointer never sent.
   * Material's own handler answers it: it shows the tooltip after its show delay and begins, once for the
   * button, to listen for the pointer leaving, so the tooltip closes after its hide delay, stays while the
   * pointer crosses onto it, and a second rest under the same pointer adds no listener.
   */
  private showFocusedTooltip(): void {
    if (!this.atRest()) return;
    const focused = this.keyboardFocus();
    const target = focused ?? this.restingPointer();
    this.tooltipButtons().forEach((button, index) => {
      if (button.nativeElement !== target) return;
      this.ngZone.run(() => {
        if (focused !== null) {
          this.tooltips()[index].show();
        } else {
          button.nativeElement.dispatchEvent(new MouseEvent('mouseenter'));
        }
      });
    });
  }

  /**
   * The tooltip button a pointer that can hover rests on, or null. A touch screen answers
   * `(hover: none)`: a finger rests nowhere, and a `:hover` left behind by a tap is no pointer.
   */
  private restingPointer(): Element | null {
    return window.matchMedia('(hover: hover)').matches ? this.hoveredButton() : null;
  }

  /**
   * The tooltip button that matches `:hover`, or null. It stands apart from `restingPointer` so a spec
   * can answer for it: a test runner moves no real pointer, and nothing there ever matches `:hover`.
   */
  protected hoveredButton(): Element | null {
    return this.tooltipButtons().find(button => button.nativeElement.matches(':hover'))?.nativeElement ?? null;
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
    this.stopHearingReader();
    cancelAnimationFrame(this.rafId);
    this.host.nativeElement.removeEventListener('transitionend', this.slideEnded);
    this.host.nativeElement.removeEventListener('transitioncancel', this.slideCancelled);
    if (this.scrollContainer && this.scrollHandler) {
      this.scrollContainer.removeEventListener('scroll', this.scrollHandler);
    }
  }

  openPalette(): void {
    this.keyboardShortcuts.openPalette();
  }

  /**
   * Dismisses the shortcuts hint and remembers it on this device. When storage refuses the write the
   * dismissal lasts only as long as this header, and a lock, which mounts a new one, shows the hint
   * again: storage that reads but will not write is too rare to carry a session-wide flag for.
   */
  dismissShortcutsHint(): void {
    if (this.shortcutsHintDismissed()) return;
    this.shortcutsHintDismissed.set(true);
    try {
      localStorage.setItem(SHORTCUTS_HINT_KEY, 'true');
    } catch (error) {
      swallowed(error, 'when storage refuses the write the dismissal lasts as long as this header');
    }
  }

  private readShortcutsHintDismissed(): boolean {
    try {
      return localStorage.getItem(SHORTCUTS_HINT_KEY) === 'true';
    } catch {
      return true;
    }
  }

  openSearchDialog(): void {
    this.smartSearch.open();
  }

  async logout(): Promise<void> {
    await this.pendingDelete.flushBeforeSignOut();
    await this.authService.signOut();
    this.router.navigate(['/login']);
  }
}
