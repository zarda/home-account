import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, inject } from '@angular/core';

import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';

import { TranslationService } from '../../../core/services/translation.service';
import { NAV_ITEMS } from '../nav-items';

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

  @Input() isExpanded = true;
  @Output() navItemClicked = new EventEmitter<void>();

  navItems = computed(() =>
    NAV_ITEMS.map(item => ({
      ...item,
      label: this.translationService.t(item.labelKey)
    }))
  );

  /** Tells this landmark from the bottom nav's, which the phone renders beside it. */
  landmarkLabel = computed(() => this.translationService.t('nav.landmarkMain'));

  onNavClick(): void {
    this.navItemClicked.emit();
  }
}
