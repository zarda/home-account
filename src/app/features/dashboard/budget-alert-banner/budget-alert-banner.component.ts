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

import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { BudgetService } from '../../../core/services/budget.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { BudgetAlertSeverity } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

/**
 * What a Tab stops on: a link, an enabled field or button, or what a tabindex
 * of 0 or more puts in the order. A tabindex below 0 takes any of them out.
 */
const TAB_STOP = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]',
]
  .map(candidate => `${candidate}:not([tabindex^="-"])`)
  .join(', ');

/**
 * The first Tab stop after the banner among what follows it in its parent,
 * read from that parent: a following element that is one, or one inside it,
 * whichever comes first in the page.
 */
const AFTER_THE_BANNER =
  `:scope > app-budget-alert-banner ~ :is(${TAB_STOP}), :scope > app-budget-alert-banner ~ * :is(${TAB_STOP})`;

/**
 * Dismissible inline banner for budget threshold alerts. Replaces the
 * standing snackbar that permanently covered content: snackbars are for
 * transient feedback, while this banner sits in the page flow, links to
 * the budgets page, and can be dismissed for the rest of the visit.
 */
@Component({
  selector: 'app-budget-alert-banner',
  standalone: true,
  imports: [RouterLink, MatIconModule, MatButtonModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget-alert-banner.component.html',
  styleUrl: './budget-alert-banner.component.scss',
})
export class BudgetAlertBannerComponent {
  private budgetService = inject(BudgetService);
  private translationService = inject(TranslationService);
  private announcer = inject(AnnouncerService);
  private analytics = inject(AnalyticsService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);

  private dismissed = signal(false);
  private announced = false;

  alerts = computed(() => this.budgetService.budgetAlerts());

  visible = computed(() => !this.dismissed() && this.alerts().length > 0);

  /** Worst alert first — the service orders by severity. */
  severity = computed<BudgetAlertSeverity | null>(() => this.alerts()[0]?.severity ?? null);

  message = computed(() => {
    const alerts = this.alerts();
    if (alerts.length === 0) return '';

    const keyBySeverity: Record<BudgetAlertSeverity, string> = {
      exceeded: 'budget.alertSnackbarExceeded',
      critical: 'budget.alertSnackbarCritical',
      warning: 'budget.alertSnackbarWarning',
    };
    const top = alerts[0];
    let message = this.translationService.t(keyBySeverity[top.severity], {
      name: top.budgetName,
      percent: Math.round(top.percentUsed),
    });
    if (alerts.length > 1) {
      message += ` ${this.translationService.t('budget.alertSnackbarMore', {
        count: alerts.length - 1,
      })}`;
    }
    return message;
  });

  /**
   * Announces the alert and reports `budget_exceeded_viewed` once, the first time the banner shows:
   * the effect runs again whenever the alerts change, so an ungated report would fire again for one
   * sighting. The report carries the severity alone, never the message, which holds the budget's
   * name as the account typed it.
   */
  constructor() {
    // Screen readers hear the alert once per appearance; the visual
    // banner itself is role=status so it is not re-announced on CD.
    effect(() => {
      if (this.visible() && !this.announced) {
        this.announced = true;
        this.announcer.announce(this.message());
        // Same once-per-appearance guard, for the same reason: the banner is
        // role=status and re-evaluates on change detection, so an ungated
        // report would fire repeatedly for one sighting.
        //
        // severity, never the message. message() interpolates the budget's
        // name, which is user-entered text that must not reach analytics —
        // the taxonomy would reject it, but the safer habit is not to reach
        // for it at all.
        const severity = this.severity();
        if (severity) {
          this.analytics.trackBudgetExceededViewed({ severity });
        }
      }
    });
  }

  /**
   * Puts the banner away for the rest of the visit. Its close goes with it,
   * and focus would fall to the page, so once the banner has gone, and only
   * if focus did fall, it goes to the control a Tab from the close would have
   * reached: the first Tab stop after the banner in the page, which on the
   * dashboard is in the recap or the cards below. The banner knows nothing
   * of what follows it, so the stop is read from its parent's markup.
   */
  dismiss(): void {
    this.dismissed.set(true);
    const page = this.host.nativeElement.parentElement;
    if (!page) return;
    focusWhenRendered(
      { host: page, injector: this.injector, destroyRef: this.destroyRef },
      AFTER_THE_BANNER,
      { onlyIfDropped: true }
    );
  }
}
