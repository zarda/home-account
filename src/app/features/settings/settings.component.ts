import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatDialog } from '@angular/material/dialog';

import { AuthService } from '../../core/services/auth.service';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { PendingDeleteService } from '../../core/services/pending-delete.service';
import { TranslationService } from '../../core/services/translation.service';
import { accountDisplayName } from '../../core/utils/person-name.utils';
import { sectionFromParam } from '../../core/utils/tab-query-param.utils';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { FocusContext, focusWhenRendered } from '../../shared/utils/focus-when-rendered';
import { landOnSection } from '../../shared/utils/land-on-section';
import { ProfileSettingsComponent } from './profile-settings/profile-settings.component';
import { CategoryManagerComponent } from './category-manager/category-manager.component';
import { DashboardLayoutSettingsComponent } from './dashboard-layout-settings/dashboard-layout-settings.component';

/** The sections a `?section=` link can land on, which the data hub's rows name. */
export const SETTINGS_SECTIONS = ['security-activity'] as const;

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    PageHeaderComponent,
    CommonModule,
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatExpansionModule,
    ProfileSettingsComponent,
    CategoryManagerComponent,
    DashboardLayoutSettingsComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent {
  private authService = inject(AuthService);
  private pendingDelete = inject(PendingDeleteService);
  private translationService = inject(TranslationService);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  userName = computed(() =>
    accountDisplayName(this.authService.currentUser()?.displayName, key => this.translationService.t(key))
  );
  userEmail = computed(() => this.authService.currentUser()?.email || '');
  userPhoto = computed(() => this.authService.currentUser()?.photoURL || '');

  /**
   * Resets to unfailed whenever the photo URL itself changes, so a stale
   * failure never survives a sign-in as a different account.
   */
  avatarFailed = linkedSignal({ source: () => this.userPhoto(), computation: () => false });

  private route = inject(ActivatedRoute);
  private query = this.route.snapshot.queryParamMap;

  /** The ?panel= last read, so only a change of it moves a panel. */
  private panel = this.query.get('panel');

  /**
   * The section a ?section= link lands on, read once at arrival for the landing
   * and left in the URL, as ?panel= is; followPanel reads it again from each
   * address it follows, only to decide whether Preferences stays open.
   * Security activity stands in Preferences, so it
   * opens that panel whatever ?panel= asks for; a value the page does not list
   * is null, and the page keeps its default shape.
   */
  private section = sectionFromParam(this.query.get('section'), SETTINGS_SECTIONS);

  /**
   * Which panels are open: set from the link at arrival, then by the reader and
   * by a later ?panel= (followPanel). The accordion is `multi`, so a ?panel=
   * link closes Preferences rather than opening both: the requested panel has
   * to land near the top of the page to be the answer to the link, and
   * Preferences is long enough to push it off screen.
   *
   * Any other value at arrival leaves the page in its default shape rather than
   * opening nothing, so a stale link still shows something useful.
   */
  readonly categoriesExpanded = signal(this.panel === 'categories');
  readonly dashboardExpanded = signal(this.panel === 'dashboard');
  readonly preferencesExpanded = signal(
    this.section === 'security-activity' || (!this.categoriesExpanded() && !this.dashboardExpanded())
  );

  private preferencesPanel = viewChild('preferences', { read: ElementRef<HTMLElement> });

  private focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  constructor() {
    if (this.section === 'security-activity') {
      inject(PageArrivalService).claim();
      landOnSection(this.focus, '#security-activity-label');
    }
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => this.followPanel(params));
  }

  /**
   * Follows a ?panel= that changes under the open page, as Back and Forward
   * change it: the named panel opens and Preferences closes, unless the address
   * also names Security activity, which stands in Preferences. The other panel
   * is left as the reader has it, and an absent or unlisted value moves
   * nothing. The parameter stays in the address.
   *
   * ?section= is read from the address moved to, not the one arrived at. While
   * it names Security activity, a Preferences the reader closed by hand is not
   * reopened, though a fresh arrival at that address would show it open.
   *
   * Focus in the body of a Preferences that closes goes to the header of the
   * panel that opens. Focus on the Preferences header stays: it does not leave
   * the page. Where focus stood is read before the panels change, and the
   * hand-off is `from:` the closing panel, because Material puts focus on that
   * panel's own header as it closes around it.
   */
  private followPanel(params: ParamMap): void {
    const panel = params.get('panel');
    if (panel === this.panel) return;
    this.panel = panel;
    if (panel !== 'categories' && panel !== 'dashboard') return;
    (panel === 'categories' ? this.categoriesExpanded : this.dashboardExpanded).set(true);
    if (sectionFromParam(params.get('section'), SETTINGS_SECTIONS) === 'security-activity') return;

    const closing = this.preferencesPanel()?.nativeElement;
    const focused = closing?.ownerDocument.activeElement ?? null;
    const inBody =
      !!closing?.contains(focused) && !closing.querySelector('mat-expansion-panel-header')?.contains(focused);
    this.preferencesExpanded.set(false);
    if (inBody) {
      focusWhenRendered(this.focus, `.${panel}-panel > mat-expansion-panel-header`, {
        onlyIfDropped: true,
        from: closing,
      });
    }
  }

  /**
   * Sign Out lives on the profile card (and the header user menu), no longer
   * buried in the destructive Danger Zone alongside delete-all-data.
   */
  signOut(): void {
    const data: ConfirmDialogData = {
      title: this.translationService.t('auth.signOut'),
      message: this.translationService.t('settings.signOutConfirm'),
      confirmLabel: this.translationService.t('auth.signOut'),
      confirmColor: 'primary',
    };
    const dialogRef = this.dialog.open(ConfirmDialogComponent, { data });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed) void this.signOutConfirmed();
    });
  }

  /**
   * Makes a waiting delete real, signs out, and then goes to the sign-in page, as the header menu's
   * Sign Out does, since a guard runs only on a navigation and nothing else moves a signed-out reader.
   * The shell's guard now also runs on every move between its pages, so a link followed from a
   * signed-out Settings lands on the sign-in page too.
   */
  private async signOutConfirmed(): Promise<void> {
    await this.pendingDelete.flushBeforeSignOut();
    await this.authService.signOut();
    await this.router.navigate(['/login']);
  }
}
