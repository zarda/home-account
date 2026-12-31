import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { EMPTY, firstValueFrom, of, Subject } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { CategoryManagerComponent } from './category-manager.component';
import { CategoryService } from '../../../core/services/category.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { Category } from '../../../models';
import { NotificationService } from '../../../core/services/notification.service';
import { provideAppDialogs } from '../../../core/config/dialog.config';
import {
  accessibleName,
  CATALOGS,
  catalogTranslationStub,
  closeEveryDialog,
  createTranslationStub,
  expectGroupHeldToRow,
  expectPainted,
  headingOutline,
  hoverValue,
  pressMenuEntry,
  provideNoMotion,
  rulesUnder,
  runAxe,
  settleAnimations,
  standOnThePage,
  summarizeViolations,
  tokenValue,
  underRule,
  withTheme,
} from '../../../core/services/testing';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';

const mockCategoryList: Category[] = [
  {
    id: 'cat1',
    userId: 'user1',
    name: 'Food & Drinks',
    icon: 'restaurant',
    color: '#FF5722',
    type: 'expense',
    order: 1,
    isActive: true,
    isDefault: false
  },
  {
    id: 'cat2',
    userId: 'user1',
    name: 'Transportation',
    icon: 'directions_car',
    color: '#2196F3',
    type: 'expense',
    order: 2,
    isActive: true,
    isDefault: false
  },
  {
    id: 'cat3',
    userId: 'user1',
    name: 'Salary',
    icon: 'payments',
    color: '#4CAF50',
    type: 'income',
    order: 1,
    isActive: true,
    isDefault: false
  },
  {
    id: 'cat4',
    userId: 'user1',
    name: 'Inactive Category',
    icon: 'block',
    color: '#9E9E9E',
    type: 'expense',
    order: 3,
    isActive: false,
    isDefault: false
  }
];

describe('CategoryManagerComponent', () => {
  let component: CategoryManagerComponent;
  let fixture: ComponentFixture<CategoryManagerComponent>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;

  const mockCategories = mockCategoryList;

  beforeEach(async () => {
    mockCategoryService = jasmine.createSpyObj('CategoryService', [
      'loadCategories',
      'addCategory',
      'updateCategory',
      'deleteCategory',
      'reorderCategories'
    ]);
    mockCategoryService.loadCategories.and.returnValue(of(mockCategories));
    mockCategoryService.addCategory.and.returnValue(Promise.resolve('new-id'));
    mockCategoryService.updateCategory.and.returnValue(Promise.resolve());
    mockCategoryService.deleteCategory.and.returnValue(Promise.resolve());
    mockCategoryService.reorderCategories.and.returnValue(Promise.resolve());

    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => {
      const translations: Record<string, string> = {
        'settings.categoryCreated': 'Category created',
        'settings.categoryUpdated': 'Category updated',
        'settings.categoryDeleted': 'Category deleted',
        'settings.categoriesReordered': 'Categories reordered',
        'settings.categoryCreateFailed': 'Failed to create category',
        'settings.categoryUpdateFailed': 'Failed to update category',
        'settings.categoryDeleteFailed': 'Failed to delete category',
        'settings.categoriesReorderFailed': 'Failed to reorder categories',
        'settings.deleteCategory': 'Delete Category',
        'settings.deleteCategoryConfirm': 'Are you sure you want to delete this category?',
        'common.close': 'Close',
        'common.delete': 'Delete'
      };
      return translations[key] || key;
    });

    await TestBed.configureTestingModule({
      imports: [CategoryManagerComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: MatDialog, useValue: mockDialog },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(CategoryManagerComponent, {
        set: {
          template: '<div></div>',
          providers: [
        { provide: NotificationService, useValue: notifications },
            { provide: MatDialog, useValue: mockDialog },
            { provide: MatSnackBar, useValue: mockSnackBar },
            { provide: TranslationService, useValue: mockTranslationService }
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(CategoryManagerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load categories on init', () => {
      expect(mockCategoryService.loadCategories).toHaveBeenCalled();
    });

    it('should set isLoading to false after loading', () => {
      expect(component.isLoading()).toBeFalse();
    });

    it('should store loaded categories', () => {
      expect(component.categories().length).toBe(4);
    });

    it('should default to expense type', () => {
      expect(component.selectedType).toBe('expense');
    });
  });

  describe('category stream lifecycle', () => {
    it('keeps the single live subscription across a full mutate cycle', fakeAsync(() => {
      const formResult = { name: 'X', icon: 'star', color: '#ffffff' };
      mockDialog.open.and.returnValue({ afterClosed: () => of(formResult) } as never);
      component.openAddDialog();
      tick();
      component.openEditDialog(mockCategories[0]);
      tick();
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      component.deleteCategory(mockCategories[0]);
      tick();
      component.onDrop({ previousIndex: 0, currentIndex: 1 } as never);
      tick();

      expect(mockCategoryService.loadCategories).toHaveBeenCalledTimes(1);
    }));

    it('updates the list from later emissions and releases the stream on destroy', () => {
      const stream = new Subject<Category[]>();
      mockCategoryService.loadCategories.and.returnValue(stream);
      const freshFixture = TestBed.createComponent(CategoryManagerComponent);
      freshFixture.detectChanges();
      expect(stream.observed).toBeTrue();

      stream.next([mockCategories[0]]);
      expect(freshFixture.componentInstance.categories()).toEqual([mockCategories[0]]);

      freshFixture.destroy();
      expect(stream.observed).toBeFalse();
    });

    it('lowers the spinner when the read ends before its first list', () => {
      mockCategoryService.loadCategories.and.returnValue(EMPTY);
      const freshFixture = TestBed.createComponent(CategoryManagerComponent);
      freshFixture.detectChanges();

      expect(freshFixture.componentInstance.isLoading()).withContext('the spinner').toBeFalse();
      expect(freshFixture.componentInstance.categories()).withContext('the list').toEqual([]);
    });
  });

  describe('on a client that shut down', () => {
    const SAVES: readonly [string, () => jasmine.Spy, unknown, () => void][] = [
      ['adding a category', () => mockCategoryService.addCategory, { name: 'New' }, () => component.openAddDialog()],
      ['editing one', () => mockCategoryService.updateCategory, { name: 'New' }, () => component.openEditDialog(mockCategories[0])],
      ['deleting one', () => mockCategoryService.deleteCategory, true, () => component.deleteCategory(mockCategories[0])],
      ['a new order', () => mockCategoryService.reorderCategories, null, () => component.onDrop({ previousIndex: 0, currentIndex: 1 } as never)],
    ];
    for (const [what, write, answer, save] of SAVES) {
      it(`says to reload when the client refuses ${what}`, fakeAsync(() => {
        write().and.rejectWith(new ClientShutDownError());
        mockDialog.open.and.returnValue({ afterClosed: () => of(answer) } as never);

        save();
        tick();

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notifications.success).not.toHaveBeenCalled();
      }));
    }
  });

  describe('filteredCategories', () => {
    it('should filter by expense type', () => {
      component.selectedType = 'expense';
      const filtered = component.filteredCategories;

      expect(filtered.every(c => c.type === 'expense' || c.type === 'both')).toBeTrue();
    });

    it('should filter by income type', () => {
      component.selectedType = 'income';
      const filtered = component.filteredCategories;

      expect(filtered.every(c => c.type === 'income' || c.type === 'both')).toBeTrue();
    });

    it('should only include active categories', () => {
      const filtered = component.filteredCategories;
      expect(filtered.every(c => c.isActive)).toBeTrue();
    });

    it('should sort by order', () => {
      component.selectedType = 'expense';
      const filtered = component.filteredCategories;

      for (let i = 1; i < filtered.length; i++) {
        expect(filtered[i].order).toBeGreaterThanOrEqual(filtered[i - 1].order);
      }
    });
  });

  describe('openAddDialog', () => {
    it('should open dialog with type data', () => {
      const mockDialogRef = { afterClosed: () => of(null) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openAddDialog();

      expect(mockDialog.open).toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.objectContaining({
          data: { type: 'expense' }
        })
      );
    });

    it('should add category on dialog close with result', fakeAsync(() => {
      const result = { name: 'New Category', icon: 'star', color: '#FF0000' };
      const mockDialogRef = { afterClosed: () => of(result) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openAddDialog();
      tick();

      expect(mockCategoryService.addCategory).toHaveBeenCalledWith(jasmine.objectContaining({
        name: 'New Category',
        icon: 'star',
        color: '#FF0000',
        type: 'expense'
      }));
    }));

    it('should show snackbar after adding category', fakeAsync(() => {
      const result = { name: 'New Category', icon: 'star', color: '#FF0000' };
      const mockDialogRef = { afterClosed: () => of(result) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openAddDialog();
      tick();

      expect(notifications.success).toHaveBeenCalledWith('Category created');
    }));

    it('reports a failed create instead of closing silently', fakeAsync(() => {
      const result = { name: 'New Category', icon: 'star', color: '#FF0000' };
      mockDialog.open.and.returnValue({ afterClosed: () => of(result) } as never);
      mockCategoryService.addCategory.and.returnValue(Promise.reject(new Error('boom')));

      component.openAddDialog();
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to create category');
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('openEditDialog', () => {
    it('pre-fills the dialog with the translated name for a built-in', () => {
      mockTranslationService.t.and.callFake((key: string) =>
        key === 'categoryNames.groceries' ? 'Groceries' : key);
      mockDialog.open.and.returnValue({ afterClosed: () => of(null) } as never);
      const builtIn = {
        ...mockCategories[0],
        name: 'categoryNames.groceries',
        isDefault: true,
        userId: null,
      } as Category;

      component.openEditDialog(builtIn);

      const data = (mockDialog.open.calls.mostRecent().args[1] as {
        data: { category: Category };
      }).data;
      expect(data.category.name).toBe('Groceries');
    });

    it('should open dialog with category data', () => {
      const mockDialogRef = { afterClosed: () => of(null) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openEditDialog(mockCategories[0]);

      expect(mockDialog.open).toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.objectContaining({
          data: { category: mockCategories[0], type: 'expense' }
        })
      );
    });

    it('should update category on dialog close with result', fakeAsync(() => {
      const result = { name: 'Updated Name', icon: 'star', color: '#FF0000' };
      const mockDialogRef = { afterClosed: () => of(result) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openEditDialog(mockCategories[0]);
      tick();

      expect(mockCategoryService.updateCategory).toHaveBeenCalledWith('cat1', {
        name: 'Updated Name',
        icon: 'star',
        color: '#FF0000'
      });
    }));

    it('reports a failed update instead of closing silently', fakeAsync(() => {
      const result = { name: 'Updated Name', icon: 'star', color: '#FF0000' };
      mockDialog.open.and.returnValue({ afterClosed: () => of(result) } as never);
      mockCategoryService.updateCategory.and.returnValue(Promise.reject(new Error('boom')));

      component.openEditDialog(mockCategories[0]);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to update category');
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('deleteCategory', () => {
    it('should open confirm dialog', () => {
      const mockDialogRef = { afterClosed: () => of(false) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteCategory(mockCategories[0]);

      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('should delete category when confirmed', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(true) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteCategory(mockCategories[0]);
      tick();

      expect(mockCategoryService.deleteCategory).toHaveBeenCalledWith('cat1');
    }));

    it('should not delete category when not confirmed', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(false) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteCategory(mockCategories[0]);
      tick();

      expect(mockCategoryService.deleteCategory).not.toHaveBeenCalled();
    }));

    it('reports a failed delete instead of closing silently', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockCategoryService.deleteCategory.and.returnValue(Promise.reject(new Error('boom')));

      component.deleteCategory(mockCategories[0]);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to delete category');
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('onDrop', () => {
    it('reports a failed reorder instead of leaving the new order unsaved', fakeAsync(() => {
      mockCategoryService.reorderCategories.and.returnValue(Promise.reject(new Error('boom')));

      component.onDrop({ previousIndex: 0, currentIndex: 1 } as never);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to reorder categories');
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });
});

describe('CategoryManagerComponent, through its own template', () => {
  let fixture: ComponentFixture<CategoryManagerComponent>;
  let categories: jasmine.SpyObj<CategoryService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let translation: ReturnType<typeof createTranslationStub>;

  const el = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(el().querySelectorAll('.category-item')) as HTMLElement[];
  const names = () =>
    Array.from(el().querySelectorAll('.category-name')).map(n => n.textContent?.trim());
  const toggle = (value: string) =>
    el().querySelector(`mat-button-toggle[value="${value}"] button`) as HTMLButtonElement;

  /**
   * The overflow menu renders into the CDK overlay, outside the fixture, so
   * a case that opened one closes it again.
   */
  function openMenu(index: number): HTMLElement {
    (rows()[index].querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    return document.querySelector('.mat-mdc-menu-panel') as HTMLElement;
  }
  const menuItem = (panel: HTMLElement, label: string): HTMLButtonElement | undefined =>
    (Array.from(panel.querySelectorAll('button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  function setUp(list: Category[]): void {
    categories.loadCategories.and.returnValue(of(list));
    fixture = TestBed.createComponent(CategoryManagerComponent);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    categories = jasmine.createSpyObj('CategoryService', [
      'loadCategories', 'addCategory', 'updateCategory', 'deleteCategory', 'reorderCategories',
    ]);
    categories.addCategory.and.resolveTo('new-id');
    categories.updateCategory.and.resolveTo();
    categories.deleteCategory.and.resolveTo();
    categories.reorderCategories.and.resolveTo();
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    translation = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [CategoryManagerComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: CategoryService, useValue: categories },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: TranslationService, useValue: translation },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  it('lists the expense categories it starts on, active ones only', () => {
    setUp(mockCategoryList);

    expect(names()).toEqual(['Food & Drinks', 'Transportation']);
    expect(el().querySelector('app-empty-state')).toBeNull();
  });

  it('swaps the list when the income toggle is chosen', () => {
    setUp(mockCategoryList);

    toggle('income').click();
    fixture.detectChanges();

    expect(names()).toEqual(['Salary']);
  });

  describe('its Expenses / Income group', () => {
    const pinned = { en: 'Category type', ja: 'カテゴリの種類', tc: '類別類型' } as const;
    const choices = { en: ['Expense', 'Income'], ja: ['支出', '収入'], tc: ['支出', '收入'] } as const;
    const group =() => el().querySelector('.manager-header mat-button-toggle-group') as HTMLElement;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is a radiogroup named for the category type, in ${locale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        setUp(mockCategoryList);

        expect(group().getAttribute('role')).toBe('radiogroup');
        expect(accessibleName(group())).withContext('the group\'s name').toBe(pinned[locale]);
      });

      it(`offers the kinds of category as its two choices, Expense and Income in the catalog's words, in ${locale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        setUp(mockCategoryList);

        expect([accessibleName(toggle('expense')), accessibleName(toggle('income'))])
          .withContext('the words the transaction form\'s and the recurring rule\'s Type groups read, not a total')
          .toEqual([...choices[locale]]);
      });
    }

    it('leaves the header with nothing for axe to report', async () => {
      Object.assign(translation, catalogTranslationStub('en'));
      setUp(mockCategoryList);
      standOnThePage(el());

      const header = el().querySelector('.manager-header') as HTMLElement;
      expect(summarizeViolations(await runAxe(header))).toEqual([]);
    });
  });

  it('shows the spinner only while the first load is open', () => {
    const pending = new Subject<Category[]>();
    categories.loadCategories.and.returnValue(pending.asObservable());
    fixture = TestBed.createComponent(CategoryManagerComponent);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('app-empty-state')).toBeNull();

    pending.next([]);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).toBeNull();
    expect(el().querySelector('app-empty-state')).not.toBeNull();
  });

  it('offers the add dialog from the header and from the empty state', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    setUp([]);

    (el().querySelector('.manager-header button[mat-flat-button]') as HTMLButtonElement).click();
    expect(dialog.open).toHaveBeenCalledTimes(1);

    (el().querySelector('app-empty-state button') as HTMLButtonElement).click();
    expect(dialog.open).toHaveBeenCalledTimes(2);
  });

  it("heads the empty state one level under the page's own heading", () => {
    setUp([]);

    const outline = headingOutline(el());
    expect(outline).toEqual(['h2 settings.noExpenseCategoriesFound']);
  });

  describe("the empty state's title, whose {{type}} was left unfilled", () => {
    const titles = {
      expense: { en: 'No expense categories found', ja: '支出カテゴリが見つかりません', tc: '找不到支出類別' },
      income: { en: 'No income categories found', ja: '収入カテゴリが見つかりません', tc: '找不到收入類別' },
    } as const;
    const title = (): string => el().querySelector('app-empty-state h2')?.textContent?.trim() ?? '';

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the expense type it shows, in ${locale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        setUp([]);

        expect(title()).toBe(titles.expense[locale]);
      });

      it(`names the income type once the toggle chooses it, in ${locale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        setUp([]);

        toggle('income').click();
        fixture.detectChanges();

        expect(title()).toBe(titles.income[locale]);
      });
    }
  });

  it('badges a default category and refuses to offer its delete', () => {
    setUp([
      mockCategoryList[0],
      { ...mockCategoryList[1], id: 'built-in', name: 'Groceries', isDefault: true },
    ]);

    expect(rows()[0].querySelector('.default-badge')).toBeNull();
    expect(rows()[1].querySelector('.default-badge')?.textContent?.trim()).toBe('settings.default');

    const panel = openMenu(1);
    expect(menuItem(panel, 'common.edit')).toBeDefined();
    expect(menuItem(panel, 'common.delete')).toBeUndefined();
  });

  it('reaches the edit dialog through the row\'s own overflow menu', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    setUp(mockCategoryList);

    menuItem(openMenu(0), 'common.edit')?.click();

    expect(dialog.open).toHaveBeenCalled();
    const data = (dialog.open.calls.mostRecent().args[1] as { data: { category: Category } }).data;
    expect(data.category.id).toBe('cat1');
  });

  it('reaches the delete confirmation through the same menu', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
    setUp(mockCategoryList);

    menuItem(openMenu(0), 'common.delete')?.click();

    expect(dialog.open).toHaveBeenCalled();
  });

  it('names each row\'s menu button after its category', () => {
    setUp(mockCategoryList);

    expect(rows().map(row => row.querySelector('button[aria-haspopup="menu"]')?.getAttribute('aria-label'))).toEqual([
      'common.moreActionsFor:{"description":"Food & Drinks"}',
      'common.moreActionsFor:{"description":"Transportation"}',
    ]);
  });

  it('gives each row a drag handle so the order can be changed at all', () => {
    setUp(mockCategoryList);

    expect(el().querySelectorAll('.drag-handle').length).toBe(2);
    expect(el().querySelector('.categories-list')).not.toBeNull();
  });

  describe("moving a category by its row's menu, since the drag handle takes no focus and CDK's drag reads no key", () => {
    const trigger = (index: number): HTMLButtonElement =>
      rows()[index].querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;

    it("offers Move up and Move down in the first row's menu, Move up off at the top", () => {
      setUp(mockCategoryList);

      const panel = openMenu(0);
      expect(menuItem(panel, 'common.moveUp')?.disabled).withContext('Move up').toBeTrue();
      expect(menuItem(panel, 'common.moveDown')?.disabled).withContext('Move down').toBeFalse();
    });

    it("offers Move up and Move down in the last row's menu, Move down off at the bottom", () => {
      setUp(mockCategoryList);

      const panel = openMenu(1);
      expect(menuItem(panel, 'common.moveUp')?.disabled).withContext('Move up').toBeFalse();
      expect(menuItem(panel, 'common.moveDown')?.disabled).withContext('Move down').toBeTrue();
    });

    it('saves the order a drop of the first row one place down would save, by Move down', () => {
      setUp(mockCategoryList);

      menuItem(openMenu(0), 'common.moveDown')?.click();

      expect(categories.reorderCategories).toHaveBeenCalledOnceWith(['cat2', 'cat1']);
    });

    it('saves the order a drop of the second row one place up would save, by Move up', () => {
      setUp(mockCategoryList);

      menuItem(openMenu(1), 'common.moveUp')?.click();

      expect(categories.reorderCategories).toHaveBeenCalledOnceWith(['cat2', 'cat1']);
    });

    describe("the place a move is announced at, which neither the menu button's name nor the save's later notice says", () => {
      const moved = {
        en: 'Transportation moved to position 1 of 2',
        ja: '「Transportation」を1番目に移動しました（全2件）',
        tc: '已將Transportation移至第1位（共2項）',
      } as const;

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`says where Move up put the category among those shown as it is pressed, the save still open, in ${locale}`, () => {
          const catalog = catalogTranslationStub(locale);
          Object.assign(translation, catalog);
          categories.reorderCategories.and.returnValue(new Promise<void>(() => undefined));
          setUp(mockCategoryList);

          menuItem(openMenu(1), catalog.t('common.moveUp'))?.click();

          expect(TestBed.inject(AnnouncerService).announce).toHaveBeenCalledOnceWith(moved[locale], 'polite', 'replace');
        });
      }
    });

    /**
     * Presses a row's Move item with the save held open, then has the store
     * answer the swapped order, as a snapshot can before the write settles.
     * The list re-renders the swap by moving the second row's element ahead of
     * the first, and an element moved takes the focus in it to the page.
     * Returns what settles the save.
     */
    function moveThenAnswer(label: string, from: number): () => void {
      const list = new Subject<Category[]>();
      let settle!: () => void;
      categories.loadCategories.and.returnValue(list.asObservable());
      categories.reorderCategories.and.returnValue(new Promise<void>(resolve => (settle = resolve)));
      fixture = TestBed.createComponent(CategoryManagerComponent);
      fixture.detectChanges();
      list.next(mockCategoryList);
      fixture.detectChanges();

      trigger(from).focus();
      const panel = openMenu(from);
      tick();
      menuItem(panel, label)?.click();
      fixture.detectChanges();
      tick();
      expect(document.activeElement).withContext('the closed menu hands focus to its button').toBe(trigger(from));

      const [food, transport, ...rest] = mockCategoryList;
      list.next([{ ...food, order: 2 }, { ...transport, order: 1 }, ...rest]);
      fixture.detectChanges();
      TestBed.tick();

      expect(names()).toEqual(['Transportation', 'Food & Drinks']);
      return settle;
    }

    it("hands focus to the moved category's menu button after Move up, whose row the list moves and so drops its focus, when the store answers the new order before the save settles", fakeAsync(() => {
      const settle = moveThenAnswer('common.moveUp', 1);

      expect(trigger(0).getAttribute('aria-label')).toContain('Transportation');
      expect(document.activeElement).withContext("the moved row's menu button").toBe(trigger(0));

      settle();
      tick();
    }));

    it("keeps focus on the moved category's menu button after Move down, whose row the list leaves in place, when the store answers the new order before the save settles", fakeAsync(() => {
      const settle = moveThenAnswer('common.moveDown', 0);

      expect(trigger(1).getAttribute('aria-label')).toContain('Food & Drinks');
      expect(document.activeElement).withContext("the moved row's menu button").toBe(trigger(1));

      settle();
      tick();
    }));
  });

  describe("a row's name beside its Default badge, the row 240px wide as at a 320px window", () => {
    const longDefault: Category = {
      ...mockCategoryList[0], id: 'fees', name: 'Government Fees & Permits', isDefault: true,
    };
    const box = (row: HTMLElement, selector: string): DOMRect =>
      (row.querySelector(selector) as HTMLElement).getBoundingClientRect();

    function layOut(width: number): HTMLElement {
      setUp([longDefault]);
      (el().querySelector('.category-manager') as HTMLElement).style.width = `${width}px`;
      const row = rows()[0];
      expect(row.getBoundingClientRect().width).withContext('the row').toBeCloseTo(width, 0);
      return row;
    }

    it('gives the name the whole width beside the handle, the tile and the menu, with the badge under it', () => {
      const row = layOut(240);
      const info = box(row, '.category-info');
      const name = box(row, '.category-name');
      const badge = box(row, '.default-badge');

      expect(name.width).withContext('the name, against the column it stands in').toBeGreaterThanOrEqual(info.width - 1);
      expect(badge.top).withContext('the badge, against the name').toBeGreaterThanOrEqual(name.bottom - 1);
    });

    it('keeps the badge on the name\'s line where the row has the room', () => {
      const row = layOut(600);
      const name = box(row, '.category-name');
      const badge = box(row, '.default-badge');

      expect(badge.top).withContext('the badge, against the name').toBeLessThan(name.bottom);
      expect(badge.left).withContext('the badge after the name').toBeGreaterThan(name.right);
    });

    describe('the Default badge in the words of each catalog, as the text size grows', () => {
      afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

      for (const locale of ['en', 'ja', 'tc'] as const) {
        for (const scale of [1, 1.3]) {
          it(`keeps the badge and its words inside the name's column at text size ${scale}, in ${locale}`, () => {
            document.documentElement.style.setProperty('--app-font-scale', String(scale));
            Object.assign(translation, catalogTranslationStub(locale));
            const row = layOut(240);
            const info = box(row, '.category-info');
            const badge = row.querySelector('.default-badge') as HTMLElement;
            const drawn = badge.getBoundingClientRect();

            expect(parseFloat(getComputedStyle(badge).fontSize))
              .withContext("the badge's words, at the text size")
              .toBeCloseTo(12 * scale, 1);
            expect(drawn.left).withContext(`the badge's start, against its ${info.width.toFixed(1)}px column`).toBeGreaterThanOrEqual(info.left - 0.5);
            expect(drawn.right)
              .withContext(`the badge, ${drawn.width.toFixed(1)}px wide, against its ${info.width.toFixed(1)}px column`)
              .toBeLessThanOrEqual(info.right + 0.5);
            expect(badge.scrollWidth).withContext("the badge's words, against the badge").toBeLessThanOrEqual(badge.clientWidth + 1);
          });
        }
      }
    });
  });

  describe("a row's words whole, the manager 256px wide as at a 320px window under the phone rule", () => {
    const PHONE = 'max-width: 599.98px';
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    /** A 320px window leaves the shell 280px while the page scrolls, its scrollbar being 8px, and a Settings panel's body pads 12px a side on a phone. */
    const MANAGER_WIDTH = 256;
    /** The row's 12px padding and gaps left the name's column 96px of this manager and 90px at the largest text; 8px gaps leave 116 and 110px, which splits Accommodation in the app's own face. */
    const NAME_COLUMN_FLOOR = 112;
    const keys = Object.keys(CATALOGS.en.categoryNames);
    const defaults: Category[] = keys.map((key, index) => ({
      ...mockCategoryList[0],
      id: `default-${key}`,
      name: `categoryNames.${key}`,
      isDefault: true,
      order: index,
    }));

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    const rowRule = () =>
      rulesUnder(PHONE, (selector) => /\.category-item(?![\w-])/.test(selector) && !/:hover|cdk-drag/.test(selector))[0];

    /** The width of `node`'s text on one line, as a copy of it laid out `nowrap` beside it. */
    function oneLineWidth(node: HTMLElement, text: string): number {
      const probe = node.cloneNode(false) as HTMLElement;
      probe.textContent = text;
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;width:max-content;flex:none';
      node.parentElement?.appendChild(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return width;
    }

    /** How many lines the characters `start` to `end` of `node`'s text are laid out on. */
    function linesOf(node: HTMLElement, start: number, end: number): number {
      const text = node.firstChild as Text;
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      return new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
    }

    /** Each word of `text` a break inside it would split: a spaced word, or a Latin run among CJK characters. */
    function wordsOf(text: string): { word: string; start: number }[] {
      return Array.from(text.matchAll(/[^\s]+/g)).flatMap((match) => {
        const spaced = { word: match[0], start: match.index ?? 0 };
        if (!/[\u3000-\u9fff\uff00-\uffef]/.test(spaced.word)) return [spaced];
        return Array.from(spaced.word.matchAll(/[A-Za-z0-9]+/g)).map((run) => ({
          word: run[0],
          start: spaced.start + (run.index ?? 0),
        }));
      });
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3]) {
        describe(`in ${locale} at text size ${scale}`, () => {
          let broken: string[];
          let badgeBroken: string[];
          let columnWidth: number;

          beforeEach(async () => {
            document.documentElement.style.setProperty('--app-font-scale', String(scale));
            Object.assign(translation, catalogTranslationStub(locale));
            setUp(defaults);
            const manager = el().querySelector('.category-manager') as HTMLElement;
            manager.style.width = `${MANAGER_WIDTH}px`;
            manager.style.fontFamily = FACE;
            for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
              manager.style.setProperty(token, FACE);
            }
            broken = [];
            badgeBroken = [];
            await underRule(rowRule(), rows(), 'the phone rule for a category row', () => {
              columnWidth = (rows()[0].querySelector('.category-info') as HTMLElement).clientWidth;
              for (const row of rows()) {
                const info = row.querySelector('.category-info') as HTMLElement;
                const column = info.clientWidth;
                const name = row.querySelector('.category-name') as HTMLElement;
                const text = name.textContent ?? '';
                for (const { word, start } of wordsOf(text)) {
                  if (oneLineWidth(name, word) > column) continue;
                  if (linesOf(name, start, start + word.length) > 1) broken.push(`${text} / ${word}`);
                }
                const badge = row.querySelector('.default-badge') as HTMLElement;
                const badgeText = badge.textContent ?? '';
                if (oneLineWidth(badge, badgeText) <= column && linesOf(badge, 0, badgeText.length) > 1) {
                  badgeBroken.push(`${text} / ${badgeText}`);
                }
              }
            });
          });

          it("gives the name's column at least 112px of the row", () => {
            expect(columnWidth).withContext("the name's column, px").toBeGreaterThanOrEqual(NAME_COLUMN_FLOOR);
          });

          it('keeps every word of every default name on one line unless the word alone is wider than the column', () => {
            expect(columnWidth).withContext("the name's column, px").toBeGreaterThan(0);
            expect(broken).withContext(`names with a word split inside it, in a ${columnWidth}px column`).toEqual([]);
          });

          it("keeps the Default badge's word on one line whenever it fits the column", () => {
            expect(badgeBroken).withContext(`badges split inside their word, in a ${columnWidth}px column`).toEqual([]);
          });
        });
      }
    }

    it('pads a row 8px with a 6px gap under the phone query', () => {
      setUp(defaults.slice(0, 1));
      const rule = rowRule();
      expect(rule).withContext('the phone rule for a category row').toBeDefined();
      expect(rule?.style.padding).toBe('8px');
      expect(rule?.style.gap).toBe('6px');
    });
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;

    it('paints a row\'s name, its Default badge and its drag handle in the text tokens, at rest and hovered, in both themes', () => {
      setUp([
        mockCategoryList[0],
        { ...mockCategoryList[1], id: 'built-in', name: 'Groceries', isDefault: true },
      ]);
      const row = rows()[1];
      const name = row.querySelector('.category-name') as HTMLElement;
      const badge = row.querySelector('.default-badge') as HTMLElement;
      const handle = row.querySelector('.drag-handle mat-icon') as HTMLElement;
      const hovered = hoverValue(row, '.category-item', 'background');
      expect(hovered).withContext('the hover rule').toBe('var(--surface-muted)');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(name, '--text-primary', `${theme} name`);
          expectPainted(badge, '--text-muted', `${theme} Default badge`);
          expectPainted(handle, '--text-muted', `${theme} drag handle`, 3);

          row.style.background = hovered;
          try {
            expectPainted(name, '--text-primary', `${theme} name, row hovered`);
            expectPainted(handle, '--text-muted', `${theme} drag handle, row hovered`, 3);
          } finally {
            row.style.background = '';
          }
        });
      }
    });

    it('paints the delete item of a row menu red, label and icon, at AA or better on the menu, in both themes', () => {
      setUp(mockCategoryList);
      const panel = openMenu(0);
      const remove = menuItem(panel, 'common.delete') as HTMLElement;
      const edit = menuItem(panel, 'common.edit') as HTMLElement;
      expect(remove).withContext('the delete item').toBeTruthy();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(remove.querySelector('.mat-mdc-menu-item-text') as HTMLElement, '--color-error-text', `${theme} delete label`);
          expectPainted(remove.querySelector('mat-icon') as HTMLElement, '--color-error-text', `${theme} delete icon`);
          expect(getComputedStyle(edit.querySelector('.mat-mdc-menu-item-text') as HTMLElement).color)
            .withContext(`${theme} edit stays as Material paints it`)
            .not.toBe(tokenValue('--color-error-text'));
        });
      }
    });
  });
});

describe("CategoryManagerComponent, focus after a category's Delete, confirmed in the app's own confirm, takes its row and the menu button focus went back to off the list (real template)", () => {
  let fixture: ComponentFixture<CategoryManagerComponent>;
  let stored: Subject<Category[]>;
  let deleteCategory: jasmine.Spy;

  const [food, transport] = mockCategoryList;
  const rent: Category = { ...food, id: 'rent', name: 'Rent', order: 3 };

  const el = () => fixture.nativeElement as HTMLElement;

  /** The list with these categories stored. */
  function render(list: Category[]): void {
    fixture = TestBed.createComponent(CategoryManagerComponent);
    fixture.detectChanges();
    answer(list);
  }

  /** The categories' listener answers with `list`, as Firestore's does at once for a write made here. */
  function answer(list: Category[]): void {
    stored.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** As the store holds a category once its delete is written: kept, and inactive. */
  const deleted = (category: Category): Category => ({ ...category, isActive: false });

  /** The menu button of the category with this id. */
  function menuButtonOf(id: string): HTMLElement {
    const button = el().querySelector<HTMLElement>(`[data-category="${id}"] button[aria-haspopup="menu"]`);
    expect(button).withContext(`the menu button of ${id}`).not.toBeNull();
    return button!;
  }

  /**
   * Chooses Delete from the category's row menu and presses the confirm's
   * Delete. The confirm gives focus back to that row's menu button, past the
   * closed menu, while the row is still listed.
   */
  async function confirmDeleteOf(id: string): Promise<void> {
    const trigger = menuButtonOf(id);
    const ref = await pressMenuEntry(fixture, trigger, '.menu-item-destructive');
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteCategory).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the row's menu button while its row is listed")
      .toBe(trigger);
  }

  beforeEach(async () => {
    stored = new Subject<Category[]>();
    deleteCategory = jasmine.createSpy('deleteCategory').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [CategoryManagerComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: CategoryService, useValue: { loadCategories: () => stored.asObservable(), deleteCategory } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideAppDialogs(),
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the menu button of the row now in its place', async () => {
    render([food, transport, rent]);

    await confirmDeleteOf('cat2');
    answer([food, deleted(transport), rent]);

    expect(document.activeElement).withContext("Rent's menu button").toBe(menuButtonOf('rent'));
  });

  it('hands focus to the menu button of the row before it when the last row goes', async () => {
    render([food, transport, rent]);

    await confirmDeleteOf('rent');
    answer([food, transport, deleted(rent)]);

    expect(document.activeElement).withContext("Transportation's menu button").toBe(menuButtonOf('cat2'));
  });

  it("hands focus to the empty state's Add category when the type's only row goes", async () => {
    render([food]);

    await confirmDeleteOf('cat1');
    answer([deleted(food)]);

    const add = el().querySelector<HTMLElement>('app-empty-state button');
    expect(add?.textContent).withContext("the empty state's button").toContain('settings.addCategory');
    expect(document.activeElement).withContext("the empty state's Add category").toBe(add);
  });

  it('leaves focus the reader has moved on before the row goes where they put it', async () => {
    render([food, transport, rent]);

    await confirmDeleteOf('cat2');
    const add = el().querySelector<HTMLElement>('.manager-header > button')!;
    add.focus();
    answer([food, deleted(transport), rent]);

    expect(document.activeElement).withContext('Add category, where the reader put focus').toBe(add);
  });
});

describe('CategoryManagerComponent, its Expense / Income pair in a 256px row, as at a 320px window', () => {
  const ROW_WIDTH = 256;
  let translation: ReturnType<typeof createTranslationStub>;

  beforeEach(async () => {
    const categories = jasmine.createSpyObj('CategoryService', ['loadCategories']);
    categories.loadCategories.and.returnValue(of(mockCategoryList));
    translation = createTranslationStub();
    await TestBed.configureTestingModule({
      imports: [CategoryManagerComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: CategoryService, useValue: categories },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: TranslationService, useValue: translation },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    for (const scale of [1, 1.3] as const) {
      it(`holds the pair to its row, the Settings panel's 280 - 24 = 256px, with every word whole and the checked one at weight 600, in ${locale} at text size ${scale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        const rendered = TestBed.createComponent(CategoryManagerComponent);
        const host = rendered.nativeElement as HTMLElement;
        document.body.appendChild(host);
        try {
          rendered.detectChanges();
          expectGroupHeldToRow({
            fixture: rendered,
            row: host.querySelector('.manager-header') as HTMLElement,
            width: ROW_WIDTH,
            scale,
            group: host.querySelector('.manager-header mat-button-toggle-group') as HTMLElement,
          });
        } finally {
          host.remove();
        }
      });
    }
  }
});
