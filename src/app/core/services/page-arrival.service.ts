import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { ActivatedRouteSnapshot, NavigationEnd, Route, Router } from '@angular/router';
import { filter, take, takeUntil } from 'rxjs';

import { AnnouncerService } from './announcer.service';
import { TranslationService } from './translation.service';
import { FocusContext, focusWhenRendered } from '../../shared/utils/focus-when-rendered';

/** The shell's page heading, which `app-page-header` draws with `tabindex="-1"`. */
const PAGE_HEADING = 'h1.page-title';

/**
 * Says a page's name and puts focus on its heading when the reader arrives
 * at another page, so a screen reader hears where it now is and reads on
 * from the top of the new page rather than from wherever the old one left
 * focus.
 *
 * An arrival is a navigation that ends on a different titled route from the
 * one before: the route that carries the `title` is the page, so the app's
 * first page, a change of query alone and `/household` to one of its
 * households are none, and a navigation that is refused or fails never ends.
 *
 * The name is queued, not a replacement: a page that says its own count on
 * arrival with `'replace'` would otherwise drop it. Focus moves only to the
 * shell's heading, once the page has rendered, so sign-in and the lock screen,
 * whose headings are not that one, keep the focus they place themselves. It
 * stays where it is while a dialog is open or focus is in the overlay
 * container, and when the page has claimed the arrival.
 *
 * A dialog that is closing as the page renders is not one that stays: a
 * control inside it closed it and started the move, and its exit is still
 * playing. Material gives focus back to the dialog's opener when that exit
 * ends, which would leave the reader on the page's toolbar, so the hand-off
 * waits until every dialog has closed and then goes to the heading.
 */
@Injectable({ providedIn: 'root' })
export class PageArrivalService {
  private readonly router = inject(Router);
  private readonly announcer = inject(AnnouncerService);
  private readonly translation = inject(TranslationService);
  private readonly dialog = inject(MatDialog);
  private readonly document = inject(DOCUMENT);
  private readonly focus: FocusContext = {
    host: this.document.body,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
  /** The titled route of the last navigation that ended; undefined before the first. */
  private shown: Route | null | undefined = undefined;
  /** The titled route of a page that places focus itself on this arrival. */
  private claimed: Route | null = null;
  /**
   * The titled route of the page that last claimed, kept while that page is the one shown. `claimed` is
   * spent as the arrival is handled; this one is not, so the shell can still ask after that render.
   */
  private landing: Route | null = null;

  constructor() {
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed(this.focus.destroyRef)
      )
      .subscribe(() => this.arrive());
  }

  /**
   * Leaves focus to the page on its arrival, which the page calls from its
   * constructor or `ngOnInit` when it lands on one of its own sections. The
   * claim is keyed to the titled route the router holds at the call, which
   * is the arriving one whether the page is built before the navigation ends
   * or, on entry to the shell from sign-in or the lock screen, after it. It
   * is read once the page has rendered and is gone with that arrival, so a
   * later arrival focuses its heading as usual.
   */
  claim(): void {
    this.claimed = titledRoute(this.router.routerState.snapshot.root);
    this.landing = this.claimed;
  }

  /**
   * Whether the page now shown claimed its arrival, and so places the reader itself. The shell asks
   * before it scrolls an arrived page to its top a second time, which would undo that landing.
   */
  landsItself(): boolean {
    return this.landing !== null && this.landing === titledRoute(this.router.routerState.snapshot.root);
  }

  private arrive(): void {
    const route = titledRoute(this.router.routerState.snapshot.root);
    const previous = this.shown;
    this.shown = route;
    if (this.landing !== route) this.landing = null;
    if (previous === undefined || route === previous || !route) return;
    if (this.claimed !== route) this.claimed = null;
    this.announcer.announce(this.translation.t(route.title as string), 'polite', 'queue');
    focusWhenRendered(this.focus, PAGE_HEADING, { unless: () => this.leavesFocus(route) });
  }

  /**
   * Whether focus stays where it is as the page arrived at by `route` has
   * rendered: another arrival has since replaced it or the page has claimed
   * this one, a dialog is open, or focus is in the overlay container. When
   * every open dialog is closing, focus stays for now and the hand-off is
   * put off until they have closed; focus is inside the closing dialog then,
   * so where it rests is not asked on this pass.
   */
  private leavesFocus(route: Route): boolean {
    if (this.handled(route)) return true;
    if (!this.dialogsClosing()) return this.held();
    this.focusOnceClosed(route);
    return true;
  }

  /**
   * Whether the arrival at `route` has nothing left to move: another arrival
   * has since replaced it, which moves nothing and leaves the claim to that
   * arrival, or the page has claimed it. The claim is spent here, its arrival
   * handled.
   */
  private handled(route: Route): boolean {
    if (this.shown !== route) return true;
    const claimed = this.claimed === route;
    if (claimed) this.claimed = null;
    return claimed;
  }

  /** Whether a dialog is open or focus is in the overlay container, where it is the reader's to keep. */
  private held(): boolean {
    const active = this.document.activeElement;
    return this.dialog.openDialogs.length > 0 || !!active?.closest('.cdk-overlay-container');
  }

  /** Whether dialogs are open and every one of them is on its way out. */
  private dialogsClosing(): boolean {
    const open = this.dialog.openDialogs;
    return open.length > 0 && open.every(ref => ref.getState() === MatDialogState.CLOSING);
  }

  /**
   * Focuses the heading of the page arrived at by `route` on the render after
   * every dialog has closed. Material returns focus to a dialog's opener
   * before it says all have closed, so the heading is placed after that and
   * keeps it. A dialog opened in the meantime takes the hand-off with it,
   * however it later closes; and the heading is left alone when, by that
   * render, another arrival has taken over, a dialog is open, or focus rests
   * in the overlay container.
   */
  private focusOnceClosed(route: Route): void {
    this.dialog.afterAllClosed
      .pipe(take(1), takeUntil(this.dialog.afterOpened), takeUntilDestroyed(this.focus.destroyRef))
      .subscribe(() => {
        focusWhenRendered(this.focus, PAGE_HEADING, { unless: () => this.handled(route) || this.held() });
      });
  }
}

/** The route config that carries the title of the page `root` leads to: the leaf's, or the nearest ancestor's that has one. */
function titledRoute(root: ActivatedRouteSnapshot): Route | null {
  let leaf = root;
  while (leaf.firstChild) leaf = leaf.firstChild;
  for (let snapshot: ActivatedRouteSnapshot | null = leaf; snapshot; snapshot = snapshot.parent) {
    if (typeof snapshot.routeConfig?.title === 'string') return snapshot.routeConfig;
  }
  return null;
}
