import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DOCUMENT } from '@angular/common';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { BudgetService } from '../../core/services/budget.service';
import { CategoryService } from '../../core/services/category.service';
import { StaleReadsService } from '../../core/services/stale-reads.service';
import { TranslationService } from '../../core/services/translation.service';
import { FailedSaveWordsService } from '../../core/services/failed-save-words.service';
import { NotificationService } from '../../core/services/notification.service';
import { Budget, Category } from '../../models';
import { BudgetOverviewComponent } from './budget-overview/budget-overview.component';
import { BudgetFormComponent, BudgetFormDialogData } from './budget-form/budget-form.component';
import { RecurringTransactionsComponent } from './recurring-transactions/recurring-transactions.component';
import { GoalsComponent } from './goals/goals.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../shared/components/load-failed/load-failed.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TabStripScrollDirective } from '../../shared/directives/tab-strip-scroll.directive';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { readFailed } from '../../core/utils/firebase-error.utils';
import { tabIndexFromParam } from '../../core/utils/tab-query-param.utils';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
} from '../../shared/utils/focus-when-rendered';
import { dialogSize } from '../../core/config/dialog.config';

/** The tab strip's sections, in the order the template lays them out. */
export const BUDGET_TABS = ['budgets', 'recurring', 'goals'] as const;

/** The heading focus stands on while the read a Retry opened is out. */
const PAGE_HEADING = 'h1.page-title';

@Component({
  selector: 'app-budgets',
  standalone: true,
  imports: [
    PageHeaderComponent,
    CommonModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    TabStripScrollDirective,
    BudgetOverviewComponent,
    RecurringTransactionsComponent,
    GoalsComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    LoadFailedComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budgets.component.html',
  styleUrl: './budgets.component.scss',
})
export class BudgetsComponent implements OnInit, OnDestroy {
  private budgetService = inject(BudgetService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private dialog = inject(MatDialog);
  private accessibility = inject(AccessibilityService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * The budget a confirmed delete takes off the page, and its card's place
   * among the cards, from the confirm until the budgets come back without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  /**
   * Set when this page opens the add form on an empty list, until the list
   * holds a budget and the form is out of the way, so that the first budget's
   * arrival, before or after the form closes, is the only thing that moves
   * focus here.
   */
  private readonly awaitingFirst = signal(false);

  private readonly addFormOpen = signal(false);

  budgets = this.budgetService.budgets;
  isLoading = signal(true);

  /**
   * Whether the page's read of the budgets failed before it answered (#564).
   * The tab says so, with a Retry, only while it holds no budget to show:
   * the list is the service's, and another page's read may have filled it.
   */
  readonly loadFailed = signal(false);

  categories = this.categoryService.categories;

  categoriesMap = computed(() => {
    const map = new Map<string, Category>();
    for (const cat of this.categories()) {
      map.set(cat.id, cat);
    }
    return map;
  });

  budgetCount = computed(() => this.budgets().length);

  /**
   * 0ms when the user prefers reduced motion (Material tab slide runs via the
   * Web Animations API, which the global CSS switch can't reach).
   */
  readonly tabAnimationDuration = this.accessibility.tabAnimationDuration;

  /**
   * The tab shown. A ?tab= link sets it, as the page is built and while it
   * is open (a budget alert's link is /budgets?tab=budgets, and the page it
   * is tapped on may be this one, on another tab); after that the tab strip
   * owns it, through `selectedIndexChange`. Without that binding the strip
   * moved on its own and this still held the tab the last link named, so a
   * second link to that tab changed nothing.
   */
  selectedTabIndex = tabIndexFromParam(this.route.snapshot.queryParamMap.get('tab'), BUDGET_TABS);

  private tabStrip = viewChild(MatTabGroup);

  /** The strip's own element, to tell whether focus is on one of its tabs. */
  private tabStripElement = viewChild(MatTabGroup, { read: ElementRef<HTMLElement> });

  private document = inject(DOCUMENT);

  private budgetsSub?: Subscription;
  private categoriesSub?: Subscription;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => this.followTabLink(params));

    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.budgets().some(budget => budget.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });

    effect(() => {
      if (!this.awaitingFirst() || this.addFormOpen() || this.budgets().length === 0) return;
      untracked(() => {
        this.awaitingFirst.set(false);
        focusWhenRendered(this.focus, ['.budget-grid .menu-btn'], { onlyIfDropped: true });
      });
    });
  }

  /**
   * Opens the tab a link names, then takes the name off the URL (as the
   * dashboard does with a reminder's `bill` and `recap`, ADR 0082). It names
   * something to do once: left there, a change of any other parameter would
   * drag the reader back to it, and a second tap on the same alert would be a
   * navigation to the URL the page is already on, which the router ignores.
   * It sets the strip itself too, where it has rendered: the binding writes
   * only a value that differs from the last it wrote, and a link that lands
   * before the strip has reported the reader's own choice finds the field
   * unchanged. The stripped URL comes back through here and does nothing.
   *
   * Focus on one of the strip's tabs goes to the tab the link opens, as on
   * Reports, so the focus indicator, Enter and the arrow keys start where the
   * strip now is: the strip's render moves its key manager to the opened tab
   * without moving focus, so focus moves before that render. Focus inside
   * the body of the tab the link leaves would go with that body, which the
   * strip takes out of the page, so a link that changes the tab hands it to
   * the opened tab once the render has settled, if it has dropped by then
   * or is still inside the strip, in the leaving body Material keeps while
   * its move animates. Where focus was is read before the switch. Focus elsewhere, the page
   * itself included, is not moved, and a link to the tab already shown
   * moves nothing.
   */
  private followTabLink(params: ParamMap): void {
    if (!params.has('tab')) return;
    const index = tabIndexFromParam(params.get('tab'), BUDGET_TABS);
    this.selectedTabIndex = index;
    const strip = this.tabStrip();
    if (strip) {
      const group = this.tabStripElement()?.nativeElement ?? null;
      const leavesBody = index !== strip.selectedIndex && !this.focusIsOnATab() && holdsFocus(group);
      strip.selectedIndex = index;
      if (this.focusIsOnATab()) strip.focusTab(index);
      if (leavesBody) {
        focusWhenRendered(this.focus, '.budget-tabs > mat-tab-header [role="tab"][aria-selected="true"]', {
          onlyIfDropped: true,
          from: group,
        });
      }
    }
    this.cdr.markForCheck();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Whether focus is on a tab of this page's strip, not on a tab of any other strip. */
  private focusIsOnATab(): boolean {
    const tab = this.document.activeElement?.closest('[role="tab"]');
    return !!tab && tab.closest('mat-tab-group') === this.tabStripElement()?.nativeElement;
  }

  ngOnInit(): void {
    if (this.categories().length === 0) {
      this.categoriesSub = this.categoryService.loadCategories().subscribe();
    }

    this.loadBudgets();
  }

  ngOnDestroy(): void {
    this.budgetsSub?.unsubscribe();
    this.categoriesSub?.unsubscribe();
  }

  /**
   * Opens the budgets read. A stop before its first answer that is a failure
   * (readFailed) is owned up to; a refusal or an abort is not, and a stop
   * after an answer leaves the page as it stood. `retried` marks the read a
   * Retry opened, whose landing hands focus on.
   */
  private loadBudgets(retried = false): void {
    let answered = false;
    this.isLoading.set(true);
    this.budgetsSub = this.budgetService.getBudgets().subscribe({
      next: () => {
        const first = !answered;
        answered = true;
        this.isLoading.set(false);
        if (first && retried) this.focusAfterRetry();
      },
      error: (error: unknown) => {
        this.loadFailed.set(!answered && readFailed(error));
        this.isLoading.set(false);
        if (!answered && retried) this.focusAfterRetry();
      }
    });
  }

  /**
   * The budgets read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedBudgets = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.budgetsSub?.unsubscribe();
      this.loadBudgets(retried);
    },
  });

  /** Opens the budgets read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnHeading();
    this.staleReads.reopenStopped(this.failedBudgets);
  }

  /**
   * Stands focus on the page's heading as the Retry leaves the page with
   * focus on it, until the read lands and hands focus on (focusAfterRetry).
   * Called before the read is opened: one that answers as it is subscribed to
   * queues both landings for one render, and they run in the order they were
   * queued. The heading stands above everything the read draws, so the page
   * is not scrolled to it. Focus the reader holds anywhere else stays there.
   */
  private holdFocusOnHeading(): void {
    this.hold = holdFocusWhenRendered(this.focus, PAGE_HEADING, this.hold);
  }

  /**
   * The hold the last Retry made, for the landing of its read to end
   * (focusAfterRetry): it knows whether focus on the heading is still the
   * hold's or the reader's own, and where the press was made.
   */
  private hold: FocusHold | null = null;

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the first card's menu button; with no budget,
   * to the empty state's Add Budget; and to the Retry again if the read
   * failed again. Focus the reader has put anywhere else stays there. Focus on the heading
   * moves on only while it is the hold's: a reader who went to the heading
   * themselves, or left it and came back, stays. A landing out of view is
   * focused where it stands, the page left with the reader, while the place
   * the Retry was pressed from is still in view.
   */
  private focusAfterRetry(): void {
    focusWhenRendered(this.focus, ['.budget-grid .menu-btn', 'app-empty-state button', '.load-failed-landing'], {
      onlyIfDropped: true,
      held: this.hold,
    });
  }

  openAddDialog(): void {
    const dialogRef = this.dialog.open(BudgetFormComponent, {
      disableClose: true,
      data: { mode: 'add' } as BudgetFormDialogData,
    });

    if (this.budgets().length === 0) this.awaitingFirst.set(true);
    this.addFormOpen.set(true);
    dialogRef.afterClosed().subscribe(() => this.addFormOpen.set(false));
  }

  openEditDialog(budget: Budget): void {
    const dialogRef = this.dialog.open(BudgetFormComponent, {
      disableClose: true,
      data: { mode: 'edit', budget } as BudgetFormDialogData,
    });

    dialogRef.afterClosed().subscribe();
  }

  confirmDelete(budget: Budget): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      ...dialogSize('compact'),
      data: {
        title: this.translationService.t('budget.deleteBudget'),
        message: this.translationService.t('budget.deleteConfirmMessage', { name: budget.name }),
        confirmLabel: this.translationService.t('common.delete'),
        cancelLabel: this.translationService.t('common.cancel'),
        confirmColor: 'warn',
        icon: 'delete'
      } as ConfirmDialogData,
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (confirmed) {
        this.leaving.set({ id: budget.id, index: this.budgets().findIndex(each => each.id === budget.id) });
        try {
          await this.budgetService.deleteBudget(budget.id);
          this.notifications.success(this.translationService.t('budget.deleted', { name: budget.name }));
        } catch (error) {
          console.error('[Budgets] Delete failed:', error);
          this.notifications.error(this.failedSave.words(
            error,
            this.translationService.t('budget.deleteFailed', { name: budget.name })
          ));
        }
      }
    });
  }

  /**
   * Hands focus on once a deleted budget's card has left the page: to the
   * menu button of the card now in its place, else of the card before it,
   * else to the empty state's Add Budget. The confirm gives focus back to
   * the card's own menu button, which leaves with the card and drops focus
   * to the document; only then does it move, and focus the reader has put
   * anywhere else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const menuOf = (place: number) => `app-budget-progress-card:nth-of-type(${place}) .menu-btn`;
    focusWhenRendered(this.focus, [menuOf(index + 1), menuOf(index), 'app-empty-state button'], {
      onlyIfDropped: true,
    });
  }
}
