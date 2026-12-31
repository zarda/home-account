import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { GoalService } from '../../../core/services/goal.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslationService } from '../../../core/services/translation.service';
import { CreateGoalDTO, Goal } from '../../../models';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { GoalFormComponent, GoalFormDialogData } from './goal-form/goal-form.component';
import {
  GoalContributeDialogComponent,
  GoalContributeDialogData
} from './goal-contribute-dialog/goal-contribute-dialog.component';
import { GoalProgressCardComponent } from './goal-progress-card/goal-progress-card.component';
import { dialogSize } from '../../../core/config/dialog.config';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  pageHeadingOf,
} from '../../../shared/utils/focus-when-rendered';

/**
 * The Goals tab on the Budgets page: savings goals and projects, each a
 * progress card. Self-contained like the Recurring tab beside it — the
 * subscription is scoped here and dies with the tab's host page.
 */
@Component({
  selector: 'app-goals',
  standalone: true,
  imports: [
    MatButtonModule,
    MatIconModule,
    EmptyStateComponent,
    LoadFailedComponent,
    LoadingSpinnerComponent,
    GoalProgressCardComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goals.component.html',
  styleUrl: './goals.component.scss'
})
export class GoalsComponent implements OnInit {
  private goalService = inject(GoalService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private translationService = inject(TranslationService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private pendingFilters = inject(PendingFiltersService);
  private router = inject(Router);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: this.destroyRef,
  };

  goals = signal<Goal[]>([]);
  isLoading = signal(true);

  /**
   * Whether the goals read failed before it answered (#564): the tab says
   * so, with a Retry, in place of the empty state.
   */
  readonly loadFailed = signal(false);

  private goalsSub?: Subscription;

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  /**
   * Holds the live goals until the page goes: the stream stays open while its
   * listener lives, so without the destroy hook a closed page would keep its
   * listener for the rest of the session. The spinner falls with the first
   * list, or with a completion that came before one (a listener that
   * stopped). The service ends a stopped read as a completion, and says
   * inside it whether the stop was a failure (lastStopFailed); one that came
   * before the first list is owned up to. `retried` marks the read a Retry
   * opened, whose landing hands focus on.
   */
  private loadGoals(retried = false): void {
    let answered = false;
    this.isLoading.set(true);
    this.goalsSub = this.goalService.getGoals()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: goals => {
          const first = !answered;
          answered = true;
          this.goals.set(goals);
          this.isLoading.set(false);
          if (first && retried) this.focusAfterRetry();
        },
        complete: () => {
          this.loadFailed.set(!answered && !!this.goalService.lastStopFailed);
          this.isLoading.set(false);
          if (!answered && retried) this.focusAfterRetry();
        }
      });
  }

  ngOnInit(): void {
    this.loadGoals();
  }

  /**
   * The goals read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedGoals = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.goalsSub?.unsubscribe();
      this.loadGoals(retried);
    },
  });

  /** Opens the goals read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnPageHeading();
    this.staleReads.reopenStopped(this.failedGoals);
  }

  /**
   * The hold the last Retry made (holdFocusWhenRendered), for the landing
   * after the read to end: it knows whether focus on the heading is still
   * the hold's or the reader's own, and where the press was made. Null when
   * Retry was not pressed, or the tab is
   * drawn outside a page.
   */
  private hold: FocusHold | null = null;

  /**
   * Stands focus on the heading of the page this tab is drawn in as the
   * Retry leaves with focus on it, until the read lands and hands focus on
   * (focusAfterRetry). The tab has no heading of its own. The heading is looked
   * for at the press, not at construction: a tab's body is attached to the
   * page only while its tab is the one shown. Called before the read is
   * opened: one that answers as it is subscribed to queues both landings for
   * one render, and they run in the order they were queued. The page is not
   * scrolled to its heading, and focus the reader holds anywhere else stays
   * there.
   */
  private holdFocusOnPageHeading(): void {
    const heading = pageHeadingOf(this.focus.host);
    this.hold?.release();
    this.hold = heading && holdFocusWhenRendered(this.focus, heading);
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the first card's first button; with no goal, to
   * the empty state's Add goal; and to the Retry again if the read failed
   * again. Focus the reader has put anywhere else stays there, and so does
   * focus the reader put on the heading themselves or came back to it with.
   * The hold is let go as the landing is queued, so no later landing moves
   * focus from the heading. A landing out of view is focused where it
   * stands while the place the Retry was pressed from is still in view.
   */
  private focusAfterRetry(): void {
    const held = this.hold;
    this.hold = null;
    focusWhenRendered(this.focus, ['.goals-grid button', 'app-empty-state button', '.load-failed-landing'], {
      onlyIfDropped: true,
      held,
    });
  }

  openAddDialog(): void {
    const data: GoalFormDialogData = { mode: 'add' };
    this.dialog.open(GoalFormComponent, { ...dialogSize('roomy'), data })
      .afterClosed()
      .subscribe((result: CreateGoalDTO | undefined) => {
        if (!result) return;
        this.goalService.createGoal(result)
          .then(() => this.notifications.success(this.t('goal.created')))
          .catch((error: unknown) => this.notifications.error(this.failedSave.words(error, this.t('goal.createFailed'))));
      });
  }

  openEditDialog(goal: Goal): void {
    const data: GoalFormDialogData = { mode: 'edit', goal };
    this.dialog.open(GoalFormComponent, { ...dialogSize('roomy'), data })
      .afterClosed()
      .subscribe((result: CreateGoalDTO | undefined) => {
        if (!result) return;
        this.goalService.updateGoal(goal.id, result)
          .then(() => this.notifications.success(this.t('goal.updated')))
          .catch((error: unknown) => this.notifications.error(this.failedSave.words(error, this.t('goal.updateFailed'))));
      });
  }

  openContributeDialog(goal: Goal): void {
    const data: GoalContributeDialogData = { goal };
    this.dialog.open(GoalContributeDialogComponent, { ...dialogSize('compact'), data })
      .afterClosed()
      .subscribe((amount: number | undefined) => {
        if (!amount) return;
        this.goalService.contribute(goal.id, amount)
          .then(() => this.notifications.success(this.t('goal.contributionRecorded')))
          .catch((error: unknown) => this.notifications.error(this.failedSave.words(error, this.t('goal.contributionFailed'))));
      });
  }

  deleteGoal(goal: Goal): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('goal.deleteTitle'),
        message: this.t('goal.deleteMessage', { name: goal.name }),
        confirmLabel: this.t('common.delete'),
        confirmColor: 'warn'
      }
    })
      .afterClosed()
      .subscribe(confirmed => {
        if (!confirmed) return;
        this.goalService.deleteGoal(goal.id)
          .then(() => this.notifications.success(this.t('goal.deleted')))
          .catch((error: unknown) => this.notifications.error(this.failedSave.words(error, this.t('goal.deleteFailed'))));
      });
  }

  /**
   * Open the Transactions page showing this goal's linked rows.
   *
   * The filter carries only the goal: replacing the whole filter set is what
   * clears the page's default this-month window, so a link posted in March
   * shows up in August. Handed off through PendingFiltersService — the
   * channel insight drill-downs and smart search already use — rather than a
   * route param, so the page picks it up whether it was already open or is
   * created by this navigation.
   */
  viewTransactions(goal: Goal): void {
    this.pendingFilters.apply({ goalId: goal.id });
    void this.router.navigate(['/transactions']);
  }

  onToggleItem(goal: Goal, event: { index: number; done: boolean }): void {
    this.goalService.toggleItem(goal.id, event.index, event.done)
      .catch((error: unknown) => this.notifications.error(this.failedSave.words(error, this.t('goal.updateFailed'))));
  }
}
