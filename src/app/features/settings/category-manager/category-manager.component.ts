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

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';

import { AnnouncerService } from '../../../core/services/announcer.service';
import { CategoryService } from '../../../core/services/category.service';
import { TranslationService } from '../../../core/services/translation.service';
import { Category } from '../../../models';
import { CategoryFormDialogComponent } from './category-form-dialog/category-form-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { NotificationService } from '../../../core/services/notification.service';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

@Component({
  selector: 'app-category-manager',
  standalone: true,
  imports: [
    EmptyStateComponent,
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
   */
  ngOnInit(): void {
    // One live subscription for the component's lifetime. The stream is an
    // onSnapshot merge, so every add/edit/delete/reorder echoes back through
    // it — the success case via latency compensation, a rules-rejected write
    // via the rollback snapshot. Re-subscribing after each mutation, as this
    // used to, stacked a fresh listener per action and never released any.
    this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => {
          this.categories.set(categories);
          this.isLoading.set(false);
          this.keepFocusOnMoved();
        },
        complete: () => this.isLoading.set(false)
      });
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

    // Update order for all categories
    const ids = categories.map(c => c.id);
    return this.categoryService.reorderCategories(ids).then(() => {
      const message = this.translationService.t('settings.categoriesReordered');
      this.notifications.success(message);
    }).catch(() => {
      // The held live subscription resyncs the list: a rejected write emits
      // the rollback snapshot, so the optimistic order snaps back on its own.
      this.notifications.error(this.translationService.t('settings.categoriesReorderFailed'));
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
      width: 'min(400px, calc(100vw - 32px))',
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
        }).catch(() => {
          this.notifications.error(this.translationService.t('settings.categoryCreateFailed'));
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
    // Built-in names are translation keys; the dialog must pre-fill what the
    // user reads on screen, not `categoryNames.groceries`. User categories
    // hold literal names, which t() passes through unchanged.
    const prefill = { ...category, name: this.translationService.t(category.name) };
    const dialogRef = this.dialog.open(CategoryFormDialogComponent, {
      width: 'min(400px, calc(100vw - 32px))',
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
        }).catch(() => {
          this.notifications.error(this.translationService.t('settings.categoryUpdateFailed'));
        });
      }
    });
  }

  deleteCategory(category: Category): void {
    // Typed as ConfirmDialogData so wrong keys (the old confirmText typo,
    // which silently fell back to a hardcoded English label) fail to compile.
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
        }).catch(() => {
          this.notifications.error(this.translationService.t('settings.categoryDeleteFailed'));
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
