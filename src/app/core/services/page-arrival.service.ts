import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRouteSnapshot, NavigationEnd, Route, Router } from '@angular/router';
import { filter } from 'rxjs';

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
  }

  private arrive(): void {
    const route = titledRoute(this.router.routerState.snapshot.root);
    const previous = this.shown;
    this.shown = route;
    if (previous === undefined || route === previous || !route) return;
    if (this.claimed !== route) this.claimed = null;
    this.announcer.announce(this.translation.t(route.title as string), 'polite', 'queue');
    focusWhenRendered(this.focus, PAGE_HEADING, { unless: () => this.leavesFocus(route) });
  }

  /**
   * Whether focus stays where it is as the page arrived at by `route` has
   * rendered: another arrival has since replaced it, which moves nothing and
   * leaves the claim to that arrival, a dialog is open, focus is in the overlay container, or the
   * page has claimed the arrival. The claim is spent here, its arrival
   * handled.
   */
  private leavesFocus(route: Route): boolean {
    if (this.shown !== route) return true;
    const claimed = this.claimed === route;
    if (claimed) this.claimed = null;
    const active = this.document.activeElement;
    return claimed || this.dialog.openDialogs.length > 0 || !!active?.closest('.cdk-overlay-container');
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
