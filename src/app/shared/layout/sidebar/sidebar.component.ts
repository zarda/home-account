import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, inject } from '@angular/core';

import { IsActiveMatchOptions, Router, RouterLink, RouterLinkActive, isActive } from '@angular/router';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';

import { TranslationService } from '../../../core/services/translation.service';
import { NAV_ITEMS } from '../nav-items';

/** How `routerLinkActive` matches a link with `exact` set, which the template sets on Dashboard's alone. */
const EXACT: IsActiveMatchOptions = { paths: 'exact', queryParams: 'exact', fragment: 'ignored', matrixParams: 'ignored' };

/** How `routerLinkActive` matches every other link: the page is the link's or one under it. */
const SUBSET: IsActiveMatchOptions = { paths: 'subset', queryParams: 'subset', fragment: 'ignored', matrixParams: 'ignored' };

/**
 * `[activated]`, which emits each row's aria-current, brings Material's own active row colour with it,
 * so the stylesheet points `--mat-list-active-indicator-color` at the `--surface-active` the active row
 * already paints: one source for the colour, not two rules that agree only by specificity.
 */
@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, MatListModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  private translationService = inject(TranslationService);
  private router = inject(Router);

  @Input() isExpanded = true;

  /**
   * Whether this sidebar stands in the phone's modal drawer, whose focus trap puts focus inside it as it
   * opens. Only there does the sidebar say where that focus goes; docked, it adds nothing to the page's
   * tab order.
   */
  @Input() inDrawer = false;
  @Output() navItemClicked = new EventEmitter<void>();

  navItems = computed(() =>
    NAV_ITEMS.map(item => ({
      ...item,
      label: this.translationService.t(item.labelKey)
    }))
  );

  /** Each link with whether the page is its own, by the match `routerLinkActive` makes for it. */
  private links = NAV_ITEMS.map(item => ({
    route: item.route,
    current: isActive(item.route, this.router, item.route === '/dashboard' ? EXACT : SUBSET),
  }));

  /**
   * The route of the link the page is under, or null on a page no link owns. It is read from the router
   * as the sidebar is first drawn: `routerLinkActive` answers a microtask later, after the drawer's focus
   * trap has looked for where to put focus, so the mark stays its and only the first focus is read here.
   */
  currentRoute = computed(() => this.links.find(link => link.current())?.route ?? null);

  /** Tells this landmark from the bottom nav's, which the phone renders beside it. */
  landmarkLabel = computed(() => this.translationService.t('nav.landmarkMain'));

  onNavClick(): void {
    this.navItemClicked.emit();
  }
}
