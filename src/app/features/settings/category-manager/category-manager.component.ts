import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { Subscription } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';

import { AnnouncerService } from '../../../core/services/announcer.service';
import { CategoryService } from '../../../core/services/category.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslationService } from '../../../core/services/translation.service';
import { Category } from '../../../models';
import { CategoryFormDialogComponent } from './category-form-dialog/category-form-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  pageHeadingOf,
} from '../../../shared/utils/focus-when-rendered';
import { dialogSize } from '../../../core/config/dialog.config';

@Component({
  selector: 'app-category-manager',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadFailedComponent,
    LoadingSpinnerComponent,
    CategoryChipComponent,
    CommonModule,
    FormsModule,
    DragDropModule,
    MatIconModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatMenuModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-manager.component.html',
  styleUrl: './category-manager.component.scss',
})
export class CategoryManagerComponent implements OnInit {
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private announcer = inject(AnnouncerService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: this.destroyRef,
  };

  /**
   * The category a Move up or Move down was pressed for, until its save
   * settles. The list comes back from the store in its new order before the
   * save settles, and a row the list moves takes the focus in it away, so
   * each list that arrives meanwhile hands focus left on the page to that
   * row's menu button.
   */
  private movedId: string | null = null;

  /**
   * The category a confirmed delete takes off the list, and its row's place
   * among the rows shown, from the confirm until the list comes back without
   * it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  selectedType: 'expense' | 'income' = 'expense';
  categories = signal<Category[]>([]);
  isLoading = signal(true);

  /**
   * Whether the categories read failed before it answered (#564): the
   * manager says so, with a Retry, above its list and in place of the empty
   * state.
   */
  readonly loadFailed = signal(false);

  private categoriesSub?: Subscription;

  constructor() {
    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.filteredCategories.some(category => category.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });
  }

  /**
   * Holds one subscription to the categories for the component's life. The
   * stream is a live snapshot listener, so every add, edit, delete and reorder
   * comes back through it, a rejected write as its rollback, and subscribing
   * again after each change would stack a listener per action and release none.
   *
   * The service ends a stopped read as a completion, and says inside it
   * whether the stop was a failure (lastStopFailed); one that came before
   * the first list is owned up to. Every page's categories read shares that
   * one fact, so it is read here only, in this subscription's own
   * completion, and never once this subscription has answered. `retried`
   * marks the read a Retry opened, whose landing hands focus on.
   */
  private loadCategories(retried = false): void {
    let answered = false;
    this.isLoading.set(true);
    this.categoriesSub = this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => {
          const first = !answered;
          answered = true;
          this.categories.set(categories);
          this.isLoading.set(false);
          this.keepFocusOnMoved();
          if (first && retried) this.focusAfterRetry();
        },
        complete: () => {
          this.loadFailed.set(!answered && !!this.categoryService.lastStopFailed);
          this.isLoading.set(false);
          if (!answered && retried) this.focusAfterRetry();
        }
      });
  }

  ngOnInit(): void {
    this.loadCategories();
  }

  /**
   * The categories read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedCategories = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.categoriesSub?.unsubscribe();
      this.loadCategories(retried);
    },
  });

  /** Opens the categories read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnPanelHeader();
    this.staleReads.reopenStopped(this.failedCategories);
  }

  /**
   * The hold the last Retry made (holdFocusWhenRendered), for the landing
   * after the read to end: null when Retry was not pressed, or the manager
   * is drawn in no panel and on no page.
   */
  private hold: FocusHold | null = null;

  /**
   * Stands focus on the header of the panel the manager is drawn in as the
   * Retry leaves with focus on it, until the read lands and hands focus on
   * (focusAfterRetry). The manager has no heading of its own, and the page's
   * is a screen or more above it on Settings, while the panel's header names
   * it and stands right over it; drawn in no panel, the page's heading
   * stands in. Called before the read is opened: one that answers as it is
   * subscribed to queues both landings for one render, and they run in the
   * order they were queued. The page is not scrolled, and focus the reader
   * holds anywhere else stays there.
   *
   * The header is a tab stop, as a page's heading is not, so a reader who
   * tabs away while the read is out can come back to it, and focus found on
   * it at the landing would be taken for the hold and moved. The hold keeps
   * whose focus it is, as every page's now does: it is let go the first
   * time focus leaves the header, and never stands where the press held
   * focus elsewhere, so whoever is on the header by their own doing stays.
   */
  private holdFocusOnPanelHeader(): void {
    const { host } = this.focus;
    const header = host.closest('mat-expansion-panel')?.querySelector<HTMLElement>('mat-expansion-panel-header');
    const held = header ?? pageHeadingOf(host);
    this.hold?.release();
    this.hold = held && holdFocusWhenRendered(this.focus, held);
  }

  /**
   * Once the read a Retry opened has landed, focus, held on the panel's
   * header meanwhile, goes to the first row's menu button; with no row, to the
   * empty state's Add category; and to the Retry again if the read failed
   * again. Focus the reader has put anywhere else stays there. The hold is
   * let go as the landing is queued, so no later landing moves focus from
   * the header, and a header the reader left meanwhile was let go already:
   * one who came back to it is left on it. A landing out of view is focused
   * where it stands while the place the Retry was pressed from is still in
   * view.
   */
  private focusAfterRetry(): void {
    const held = this.hold;
    this.hold = null;
    focusWhenRendered(
      this.focus,
      ['.categories-list button[aria-haspopup="menu"]', 'app-empty-state button', '.load-failed-landing'],
      { onlyIfDropped: true, held }
    );
  }

  get filteredCategories(): Category[] {
    return this.categories()
      .filter(c => c.type === this.selectedType || c.type === 'both')
      .filter(c => c.isActive)
      .sort((a, b) => a.order - b.order);
  }

  onDrop(event: Pick<CdkDragDrop<Category[]>, 'previousIndex' | 'currentIndex'>): Promise<void> {
    const categories = [...this.filteredCategories];
    moveItemInArray(categories, event.previousIndex, event.currentIndex);

    const ids = categories.map(c => c.id);
    return this.categoryService.reorderCategories(ids).then(() => {
      const message = this.translationService.t('settings.categoriesReordered');
      this.notifications.success(message);
    }).catch((error: unknown) => {
      this.notifications.error(this.failedSave.words(error, this.translationService.t('settings.categoriesReorderFailed')));
    });
  }

  /**
   * Moves a category one place up or down the list shown, saved as a drop of
   * its row there would be: the keys' way to reorder, which the drag handle
   * does not offer.
   *
   * Its new place among the categories shown is announced as it is pressed,
   * as the dashboard layout's rows announce theirs: the menu button that
   * focus goes back to names no position, and the notice a drop raises waits
   * for every category's write. A position is current state, so a later
   * press replaces one still waiting.
   */
  move(category: Category, delta: -1 | 1): void {
    const shown = this.filteredCategories;
    const from = shown.findIndex(c => c.id === category.id);
    this.movedId = category.id;
    void this.onDrop({ previousIndex: from, currentIndex: from + delta }).finally(() => {
      if (this.movedId === category.id) this.movedId = null;
    });
    this.announcer.announce(
      this.translationService.t('settings.categoryMoved', {
        name: this.translationService.t(category.name),
        position: from + delta + 1,
        total: shown.length,
      }),
      'polite',
      'replace'
    );
  }

  private keepFocusOnMoved(): void {
    if (!this.movedId) return;
    focusWhenRendered(this.focus, `[data-category="${CSS.escape(this.movedId)}"] button[aria-haspopup="menu"]`, {
      onlyIfDropped: true,
    });
  }

  openAddDialog(): void {
    const dialogRef = this.dialog.open(CategoryFormDialogComponent, {
      ...dialogSize('compact'),
      data: { type: this.selectedType }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.categoryService.addCategory({
          name: result.name,
          icon: result.icon,
          color: result.color,
          type: this.selectedType,
        }).then(() => {
          const message = this.translationService.t('settings.categoryCreated');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('settings.categoryCreateFailed')));
        });
      }
    });
  }

  /**
   * Opens the form on the name as the list shows it: a built-in category's
   * name is a catalog key such as `categoryNames.groceries`, and a user's own
   * is literal text, which `t()` passes through unchanged.
   */
  openEditDialog(category: Category): void {
    const prefill = { ...category, name: this.translationService.t(category.name) };
    const dialogRef = this.dialog.open(CategoryFormDialogComponent, {
      ...dialogSize('compact'),
      data: { category: prefill, type: this.selectedType }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.categoryService.updateCategory(category.id, {
          name: result.name,
          icon: result.icon,
          color: result.color,
        }).then(() => {
          const message = this.translationService.t('settings.categoryUpdated');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('settings.categoryUpdateFailed')));
        });
      }
    });
  }

  deleteCategory(category: Category): void {
    const data: ConfirmDialogData = {
      title: this.translationService.t('settings.deleteCategory'),
      message: this.translationService.t('settings.deleteCategoryConfirm', { name: this.translationService.t(category.name) }),
      confirmLabel: this.translationService.t('common.delete'),
      cancelLabel: this.translationService.t('common.cancel'),
      confirmColor: 'warn',
    };
    const dialogRef = this.dialog.open(ConfirmDialogComponent, { data });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed) {
        const index = this.filteredCategories.findIndex(shown => shown.id === category.id);
        this.leaving.set({ id: category.id, index });
        this.categoryService.deleteCategory(category.id).then(() => {
          const message = this.translationService.t('settings.categoryDeleted');
          this.notifications.success(message);
        }).catch((error: unknown) => {
          this.notifications.error(this.failedSave.words(error, this.translationService.t('settings.categoryDeleteFailed')));
        });
      }
    });
  }

  /**
   * Hands focus on once a deleted category's row has left the list: to the
   * menu button of the row now in its place, else of the row before it, else
   * to the empty state's Add category. The confirm gives focus back to the
   * row's own menu button, which leaves with the row and drops focus to the
   * document; only then does it move, and focus the reader has put anywhere
   * else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const menuOf = (place: number) => `.categories-list > :nth-child(${place}) button[aria-haspopup="menu"]`;
    focusWhenRendered(this.focus, [menuOf(index + 1), menuOf(index), 'app-empty-state button'], {
      onlyIfDropped: true,
    });
  }
}
