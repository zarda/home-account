import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { EMPTY, firstValueFrom, of, Subject } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideAppDialogs } from '../../../core/config/dialog.config';

import { RecurringTransactionsComponent } from './recurring-transactions.component';
import { RecurringFormDialogComponent } from './recurring-form-dialog/recurring-form-dialog.component';
import { RecurringService, INVALID_FREQUENCY_ERROR, RULE_ENDED_ERROR } from '../../../core/services/recurring.service';
import { CategoryService } from '../../../core/services/category.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  CATEGORY_FALLBACK_COLOR,
  CATEGORY_PALETTE,
  Category,
  DEFAULT_EXPENSE_GROUPS,
  DEFAULT_INCOME_GROUPS,
  FONT_SCALES,
  RecurringTransaction,
} from '../../../models';
import { NotificationService } from '../../../core/services/notification.service';
import type { Rgb } from '../../../core/utils/color-contrast.utils';
import {
  AUDIT_SCHEMES,
  catalogTranslationStub,
  channels,
  closeEveryDialog,
  createTranslationStub,
  expectPainted,
  expectToken,
  headingOutline,
  hoverValue,
  paintedBackground,
  paintedColor,
  pressMenuEntry,
  provideNoMotion,
  ratio,
  settleAnimations,
  textLines,
  tokenValue,
  withScheme,
  withTheme,
} from '../../../core/services/testing';
import en from '../../../../assets/i18n/en.json';
import ja from '../../../../assets/i18n/ja.json';
import tc from '../../../../assets/i18n/tc.json';
import { dialogSize } from '../../../core/config/dialog.config';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';

describe('RecurringTransactionsComponent', () => {
  let component: RecurringTransactionsComponent;
  let fixture: ComponentFixture<RecurringTransactionsComponent>;
  let mockRecurringService: jasmine.SpyObj<RecurringService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;

  const mockCategories: Category[] = [
    {
      id: 'cat1',
      userId: null,
      name: 'Food & Drinks',
      icon: 'restaurant',
      color: '#FF5722',
      type: 'expense',
      order: 1,
      isActive: true,
      isDefault: true
    }
  ];

  const mockRecurring: RecurringTransaction[] = [
    {
      id: 'rec1',
      userId: 'user1',
      name: 'Monthly Rent',
      type: 'expense',
      amount: 1500,
      currency: 'USD',
      categoryId: 'cat1',
      description: 'Apartment rent',
      frequency: { type: 'monthly', interval: 1, dayOfMonth: 1 },
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      isActive: true,
      lastProcessed: Timestamp.fromDate(new Date(2024, 5, 1)),
      nextOccurrence: Timestamp.fromDate(new Date(2024, 6, 1)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    }
  ];

  beforeEach(async () => {
    mockRecurringService = jasmine.createSpyObj('RecurringService', [
      'getRecurring',
      'createRecurring',
      'updateRecurring',
      'deleteRecurring',
      'pauseRecurring',
      'resumeRecurring',
      'getFrequencyText'
    ]);
    mockRecurringService.getRecurring.and.returnValue(of(mockRecurring));
    mockRecurringService.createRecurring.and.returnValue(Promise.resolve('new-id'));
    mockRecurringService.updateRecurring.and.returnValue(Promise.resolve());
    mockRecurringService.deleteRecurring.and.returnValue(Promise.resolve());
    mockRecurringService.pauseRecurring.and.returnValue(Promise.resolve());
    mockRecurringService.resumeRecurring.and.returnValue(Promise.resolve());
    mockRecurringService.getFrequencyText.and.returnValue('Every month on the 1st');

    mockCategoryService = jasmine.createSpyObj('CategoryService', ['loadCategories']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    mockCategoryService.loadCategories.and.returnValue(of(mockCategories));

    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string, params?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        'settings.recurringPaused': 'Recurring transaction paused',
        'settings.recurringResumed': 'Recurring transaction resumed',
        'settings.recurringCreated': 'Recurring transaction created',
        'settings.recurringUpdated': 'Recurring transaction updated',
        'settings.recurringUpdateFailed': 'Failed to update recurring transaction',
        'settings.recurringResumeFailed': 'Failed to resume recurring transaction',
        'settings.recurringResumeInvalidFrequency':
          "Cannot resume: this rule's schedule cannot advance. Edit the rule, check its interval and day, and save it first.",
        'settings.recurringResumeEnded':
          "Cannot resume: this rule's end date has passed. Edit the end date first.",
        'settings.recurringDeleted': 'Recurring transaction deleted',
        'settings.deleteRecurringTitle': 'Delete Recurring Transaction',
        'settings.deleteRecurringMessage': 'Are you sure?',
        'common.close': 'Close',
        'common.delete': 'Delete',
        'common.moreActionsFor': `More actions for ${params?.['description']}`,
        'common.unknownCategory': '不明',
        'Food & Drinks': 'Food & Drinks'
      };
      return translations[key] || key;
    });

    await TestBed.configureTestingModule({
      imports: [RecurringTransactionsComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: RecurringService, useValue: mockRecurringService },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: MatDialog, useValue: mockDialog },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (amount: number, code: string) => `${code} ${amount.toFixed(2)}`,
          },
        },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(RecurringTransactionsComponent, {
        set: {
          template: '<div></div>',
          providers: [
            { provide: NotificationService, useValue: notifications },
            { provide: TranslationService, useValue: mockTranslationService }
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(RecurringTransactionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load recurring transactions on init', () => {
      expect(mockRecurringService.getRecurring).toHaveBeenCalled();
    });

    it('should load categories on init', () => {
      expect(mockCategoryService.loadCategories).toHaveBeenCalled();
    });

    it('should set isLoading to false after loading', () => {
      expect(component.isLoading()).toBeFalse();
    });

    it('lowers the spinner when the rules read ends before its first list', () => {
      mockRecurringService.getRecurring.and.returnValue(EMPTY);
      const freshFixture = TestBed.createComponent(RecurringTransactionsComponent);
      freshFixture.detectChanges();

      expect(freshFixture.componentInstance.isLoading()).withContext('the spinner').toBeFalse();
      expect(freshFixture.componentInstance.recurringTransactions()).withContext('the list').toEqual([]);
    });

    it('should store loaded recurring transactions', () => {
      expect(component.recurringTransactions().length).toBe(1);
    });
  });

  describe('listener lifecycle', () => {
    it('releases both live streams when the component is destroyed', () => {
      const recurring$ = new Subject<never[]>();
      const categories$ = new Subject<never[]>();
      mockRecurringService.getRecurring.and.returnValue(recurring$);
      mockCategoryService.loadCategories.and.returnValue(categories$);

      const freshFixture = TestBed.createComponent(RecurringTransactionsComponent);
      freshFixture.detectChanges();
      expect(recurring$.observed).toBeTrue();
      expect(categories$.observed).toBeTrue();

      freshFixture.destroy();
      expect(recurring$.observed).toBeFalse();
      expect(categories$.observed).toBeFalse();
    });
  });

  describe('category helpers', () => {
    it('should get category name', () => {
      const name = component.getCategoryName('cat1');
      expect(name).toBe('Food & Drinks');
    });

    it('names a category the catalog lacks in the reader\'s language', () => {
      const name = component.getCategoryName('nonexistent');
      expect(name).toBe('不明');
    });

    it('should get category icon', () => {
      const icon = component.getCategoryIcon('cat1');
      expect(icon).toBe('restaurant');
    });

    it('should return default icon for missing category', () => {
      const icon = component.getCategoryIcon('nonexistent');
      expect(icon).toBe('category');
    });

    it('should get category color', () => {
      const color = component.getCategoryColor('cat1');
      expect(color).toBe('#FF5722');
    });

    it('should return default color for missing category', () => {
      const color = component.getCategoryColor('nonexistent');
      expect(color).toBe('#9E9E9E');
    });
  });

  describe('getFrequencyText', () => {
    it('should call service to get frequency text', () => {
      const text = component.getFrequencyText(mockRecurring[0]);
      expect(mockRecurringService.getFrequencyText).toHaveBeenCalledWith(mockRecurring[0].frequency);
      expect(text).toBe('Every month on the 1st');
    });
  });

  describe('toggleActive', () => {
    it('should pause active recurring transaction', fakeAsync(() => {
      const activeRecurring = { ...mockRecurring[0], isActive: true };

      component.toggleActive(activeRecurring);
      tick();

      expect(mockRecurringService.pauseRecurring).toHaveBeenCalledWith('rec1');
      expect(notifications.success).toHaveBeenCalledWith('Recurring transaction paused');
    }));

    it('should resume paused recurring transaction', fakeAsync(() => {
      const pausedRecurring = { ...mockRecurring[0], isActive: false };

      component.toggleActive(pausedRecurring);
      tick();

      expect(mockRecurringService.resumeRecurring).toHaveBeenCalledWith('rec1');
      expect(notifications.success).toHaveBeenCalledWith('Recurring transaction resumed');
    }));

    it('tells the user when a resume is refused because the schedule cannot advance', fakeAsync(() => {
      const pausedRecurring = { ...mockRecurring[0], isActive: false };
      mockRecurringService.resumeRecurring.and.rejectWith(new Error(INVALID_FREQUENCY_ERROR));

      component.toggleActive(pausedRecurring);
      tick();

      expect(notifications.error).toHaveBeenCalledWith(
        "Cannot resume: this rule's schedule cannot advance. Edit the rule, check its interval and day, and save it first."
      );
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('tells the user when a resume is refused because the rule has ended', fakeAsync(() => {
      const pausedRecurring = { ...mockRecurring[0], isActive: false };
      mockRecurringService.resumeRecurring.and.rejectWith(new Error(RULE_ENDED_ERROR));

      component.toggleActive(pausedRecurring);
      tick();

      expect(notifications.error).toHaveBeenCalledWith(
        "Cannot resume: this rule's end date has passed. Edit the end date first."
      );
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('tells the user when a resume fails for any other reason', fakeAsync(() => {
      const pausedRecurring = { ...mockRecurring[0], isActive: false };
      mockRecurringService.resumeRecurring.and.rejectWith(new Error('x'));

      component.toggleActive(pausedRecurring);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to resume recurring transaction');
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('says to reload when a shut-down client refuses the resume (#675)', fakeAsync(() => {
      mockRecurringService.resumeRecurring.and.rejectWith(new ClientShutDownError());

      component.toggleActive({ ...mockRecurring[0], isActive: false });
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('deleteRecurring', () => {
    it('should open confirm dialog', () => {
      const mockDialogRef = { afterClosed: () => of(false) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteRecurring(mockRecurring[0]);

      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('should delete when confirmed', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(true) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteRecurring(mockRecurring[0]);
      tick();

      expect(mockRecurringService.deleteRecurring).toHaveBeenCalledWith('rec1');
    }));

    it('reports a failed delete instead of stopping at the confirm dialog', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockRecurringService.deleteRecurring.and.rejectWith(new Error('nope'));

      component.deleteRecurring(mockRecurring[0]);
      tick();

      expect(notifications.error).toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('says to reload when a shut-down client refuses the delete (#675)', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      mockRecurringService.deleteRecurring.and.rejectWith(new ClientShutDownError());

      component.deleteRecurring(mockRecurring[0]);
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('should not delete when not confirmed', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(false) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.deleteRecurring(mockRecurring[0]);
      tick();

      expect(mockRecurringService.deleteRecurring).not.toHaveBeenCalled();
    }));
  });

  describe('openAddDialog', () => {
    it('should open add dialog', () => {
      const mockDialogRef = { afterClosed: () => of(null) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openAddDialog();

      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('should create recurring when dialog returns result', fakeAsync(() => {
      const result = {
        name: 'New Recurring',
        type: 'expense' as const,
        amount: 100,
        currency: 'USD',
        categoryId: 'cat1',
        description: 'Test',
        frequency: { type: 'monthly' as const, interval: 1 },
        startDate: new Date()
      };
      const mockDialogRef = { afterClosed: () => of(result) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openAddDialog();
      tick();

      expect(mockRecurringService.createRecurring).toHaveBeenCalledWith(result);
      expect(notifications.success).toHaveBeenCalledWith('Recurring transaction created');
    }));

    it('should announce assertively when creation fails', fakeAsync(() => {
      const result = {
        name: 'New Recurring',
        type: 'expense' as const,
        amount: 100,
        currency: 'USD',
        categoryId: 'cat1',
        description: 'Test',
        frequency: { type: 'monthly' as const, interval: 1 },
        startDate: new Date()
      };
      const mockDialogRef = { afterClosed: () => of(result) };
      mockDialog.open.and.returnValue(mockDialogRef as never);
      mockRecurringService.createRecurring.and.returnValue(Promise.reject(new Error('fail')));

      component.openAddDialog();
      tick();

      expect(notifications.error).toHaveBeenCalledWith('settings.recurringCreateFailed');

      mockRecurringService.createRecurring.and.returnValue(Promise.reject(new ClientShutDownError()));
      component.openAddDialog();
      tick();

      expect(notifications.error.calls.mostRecent().args[0])
        .withContext('refused by a shut-down client').toBe('insights.clientGoneTitle');
    }));
  });

  describe('openEditDialog', () => {
    const editResult = {
      name: 'Updated Rent',
      type: 'expense' as const,
      amount: 1600,
      currency: 'USD',
      categoryId: 'cat1',
      description: 'Updated apartment rent',
      frequency: { type: 'monthly' as const, interval: 1 },
      startDate: new Date()
    };

    it('should open edit dialog with the recurring transaction as data', () => {
      const mockDialogRef = { afterClosed: () => of(undefined) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openEditDialog(mockRecurring[0]);

      expect(mockDialog.open).toHaveBeenCalledWith(RecurringFormDialogComponent, {
        ...dialogSize('form'),
        data: { recurring: mockRecurring[0] }
      });
    });

    it('should update recurring when dialog returns result', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(editResult) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openEditDialog(mockRecurring[0]);
      tick();

      expect(mockRecurringService.updateRecurring).toHaveBeenCalledWith('rec1', editResult);
      expect(notifications.success).toHaveBeenCalledWith('Recurring transaction updated');
    }));

    it('should not update when dialog is dismissed', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(undefined) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      component.openEditDialog(mockRecurring[0]);
      tick();

      expect(mockRecurringService.updateRecurring).not.toHaveBeenCalled();
    }));

    it('should show error snackbar when update fails', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(editResult) };
      mockDialog.open.and.returnValue(mockDialogRef as never);
      mockRecurringService.updateRecurring.and.returnValue(Promise.reject(new Error('fail')));

      component.openEditDialog(mockRecurring[0]);
      tick();

      expect(notifications.error).toHaveBeenCalledWith('Failed to update recurring transaction');
    }));

    it('says to reload when a shut-down client refuses the update (#675)', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(editResult) } as never);
      mockRecurringService.updateRecurring.and.rejectWith(new ClientShutDownError());

      component.openEditDialog(mockRecurring[0]);
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));
  });

  describe('rendered card template', () => {
    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RecurringTransactionsComponent],
        providers: [
        { provide: NotificationService, useValue: notifications },
          { provide: RecurringService, useValue: mockRecurringService },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: MatDialog, useValue: mockDialog },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: AnnouncerService, useValue: mockAnnouncer },
          {
            provide: CurrencyService,
            useValue: {
              formatCurrency: (amount: number, code: string) => `${code} ${amount.toFixed(2)}`,
            },
          },
          provideNoMotion()
        ]
      })
        .overrideComponent(RecurringTransactionsComponent, {
          add: {
            providers: [
              { provide: NotificationService, useValue: notifications },
              { provide: TranslationService, useValue: mockTranslationService }
            ]
          }
        })
        .compileComponents();

      fixture = TestBed.createComponent(RecurringTransactionsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    /** Opens the first card's action menu and returns its items, which render into the overlay only once the menu is open. */
    function openCardMenu(): HTMLElement[] {
      const trigger = (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('.recurring-card .action-btn');
      expect(trigger).withContext('card action menu trigger').toBeTruthy();
      trigger!.click();
      fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]'));
    }

    function findEditItem(items: HTMLElement[]): HTMLElement | undefined {
      return items.find(item => item.textContent?.includes('common.edit'));
    }

    function renderRules(rules: RecurringTransaction[]): HTMLElement {
      mockRecurringService.getRecurring.and.returnValue(of(rules));
      fixture = TestBed.createComponent(RecurringTransactionsComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it("heads the empty state one level under the page's own heading", () => {
      const host = renderRules([]);

      const outline = headingOutline(host);
      expect(outline).toEqual(['h2 settings.noRecurring']);
    });

    it('shows the empty state, not a spinner, when the rules read ends before its first list', () => {
      mockRecurringService.getRecurring.and.returnValue(EMPTY);
      (mockRecurringService as { lastStopFailed: boolean }).lastStopFailed = false;
      fixture = TestBed.createComponent(RecurringTransactionsComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(host.querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(headingOutline(host)).withContext('the empty state').toEqual(['h2 settings.noRecurring']);
    });

    it('shows the failed state, not the empty state, when the rules read ends before its first list as a failure', () => {
      mockRecurringService.getRecurring.and.returnValue(EMPTY);
      (mockRecurringService as { lastStopFailed: boolean }).lastStopFailed = true;
      fixture = TestBed.createComponent(RecurringTransactionsComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(host.querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
        .withContext('the failed state')
        .toBe('settings.recurringLoadFailed');
      expect(host.querySelector('app-empty-state')).withContext('the empty state').toBeNull();
    });

    it("heads each card by its rule's name, one level under the page's own heading, as a budget's and a goal's card are", () => {
      const host = renderRules([mockRecurring[0], { ...mockRecurring[0], id: 'rec2', name: 'Gym Membership' }]);

      expect(headingOutline(host)).toEqual(['h2 Monthly Rent', 'h2 Gym Membership']);
    });

    it("keeps the name's look as a heading: the base size at weight 500, with no margin of its own", () => {
      const name = renderRules(mockRecurring).querySelector('.recurring-name') as HTMLElement;
      expect(name).withContext("the rule's name").toBeTruthy();
      expectToken(name, '--text-base', 'size', 'font-size');
      const style = getComputedStyle(name);

      expect(style.fontWeight).withContext('weight').toBe('500');
      expect([style.marginTop, style.marginBottom]).withContext('margins').toEqual(['0px', '0px']);
    });

    it('shows the next date of a rule whose pointer reads', () => {
      expect(renderRules(mockRecurring).querySelector('.recurring-next')).toBeTruthy();
    });

    it('shows no next date when the stored pointer is not a timestamp', () => {
      const host = renderRules([{
        ...mockRecurring[0],
        nextOccurrence: { seconds: 1, nanoseconds: 0 } as unknown as Timestamp
      }]);

      expect(host.querySelector('.recurring-card')).toBeTruthy();
      expect(host.querySelector('.recurring-next')).toBeNull();
    });

    it("names each card's menu button after its own rule", () => {
      const host = renderRules([mockRecurring[0], { ...mockRecurring[0], id: 'rec2', name: 'Gym Membership' }]);

      const triggers = Array.from(host.querySelectorAll<HTMLElement>('.recurring-card .action-btn'));
      expect(triggers.map(trigger => trigger.getAttribute('aria-label'))).toEqual([
        'More actions for Monthly Rent',
        'More actions for Gym Membership',
      ]);
    });

    describe("each card's menu button, as large as a budget card's w-10 one on the tab beside it, growing with the text", () => {
      afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

      for (const scale of FONT_SCALES) {
        it(`draws it 2.5rem square, ${2.5 * 16 * scale} px, at text size ${scale}`, () => {
          document.documentElement.style.setProperty('--app-font-scale', String(scale));
          const host = renderRules(mockRecurring);
          const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
          expect(root).withContext("the root font, px, at the account's text size").toBeCloseTo(16 * scale, 1);
          const trigger = host.querySelector<HTMLElement>('.recurring-card .action-btn');
          expect(trigger).withContext("the card's menu button").toBeTruthy();
          if (!trigger) return;

          const box = trigger.getBoundingClientRect();
          expect(box.width).withContext('width, px, where 32 px at every size left its 48 px touch target holding the area').toBeCloseTo(2.5 * root, 1);
          expect(box.height).withContext('height, px').toBeCloseTo(2.5 * root, 1);
        });
      }
    });

    it('should offer an Edit action in the card menu', fakeAsync(() => {
      const editItem = findEditItem(openCardMenu());

      expect(editItem).withContext('Edit menu item').toBeTruthy();
      flush();
    }));

    it('should open the edit dialog for that card when Edit is clicked', fakeAsync(() => {
      const mockDialogRef = { afterClosed: () => of(undefined) };
      mockDialog.open.and.returnValue(mockDialogRef as never);

      const editItem = findEditItem(openCardMenu());
      expect(editItem).withContext('Edit menu item').toBeTruthy();
      editItem!.click();
      fixture.detectChanges();
      flush();

      expect(mockDialog.open).toHaveBeenCalledWith(RecurringFormDialogComponent, {
        ...dialogSize('form'),
        data: { recurring: mockRecurring[0] }
      });
    }));

    describe('colours, as painted', () => {
      const THEMES = ['light', 'dark'] as const;
      const el = () => fixture.nativeElement as HTMLElement;
      const part = (selector: string) => el().querySelector(selector) as HTMLElement;

      /** `fill` with the icon button's hover state layer (its `::before`) laid over it. */
      function underHoverLayer(button: HTMLElement, fill: Rgb): Rgb {
        const layer = button.querySelector('.mat-mdc-button-persistent-ripple') as HTMLElement;
        const { rgb } = channels(getComputedStyle(layer, '::before').backgroundColor);
        const probe = document.createElement('span');
        probe.style.opacity = hoverValue(layer, '.mat-mdc-icon-button', 'opacity', '::before');
        layer.appendChild(probe);
        const alpha = Number(getComputedStyle(probe).opacity);
        probe.remove();
        const mix = (i: 0 | 1 | 2) => Math.round(rgb[i] * alpha + fill[i] * (1 - alpha));
        return [mix(0), mix(1), mix(2)];
      }

      beforeEach(() => {
        el().style.backgroundColor = 'var(--surface-background)';
      });

      afterEach(() => {
        document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
      });

      it('reads the description on the page and the meta line on its card and pill at AA or better, in both themes', () => {
        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(paintedBackground(part('.section-description')))
              .withContext(`${theme} the page`)
              .toEqual(channels(tokenValue('--surface-background', 'background-color')).rgb);
            expectPainted(part('.section-description'), '--text-muted', `${theme} description`);
            expectPainted(part('.recurring-meta'), '--text-muted', `${theme} meta`);
            expectPainted(part('.recurring-frequency'), '--text-muted', `${theme} frequency`);
          });
        }
      });

      it('sits each rule on --surface-card behind an edge in --border-primary, its name and category in the text tokens, in both themes', () => {
        const card = getComputedStyle(part('.recurring-card'));
        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(paintedBackground(part('.recurring-card')))
              .withContext(`${theme} card`)
              .toEqual(channels(tokenValue('--surface-card', 'background-color')).rgb);
            expect(card.borderTopStyle).withContext(`${theme} the edge is drawn`).toBe('solid');
            expect(card.borderTopColor).withContext(`${theme} edge`).toBe(tokenValue('--border-primary'));
            expectPainted(part('.recurring-name'), '--text-primary', `${theme} name`);
            expectPainted(part('.recurring-category'), '--text-muted', `${theme} category`);
            expectPainted(part('.recurring-next'), '--color-primary', `${theme} next date`);
          });
        }
      });

      it('paints the menu button in --text-muted at rest and --text-secondary hovered, its glyph at 3:1 or better, in both themes', () => {
        const button = part('.action-btn');
        const glyph = button.querySelector('mat-icon') as HTMLElement;
        const hovered = hoverValue(button, '.action-btn', 'color');
        expect(hovered).withContext('the hover rule').toBe('var(--text-secondary)');

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(glyph, '--text-muted', `${theme} menu glyph at rest`, 3);

            button.style.color = hovered;
            try {
              expect(getComputedStyle(glyph).color)
                .withContext(`${theme} menu glyph hovered`)
                .toBe(tokenValue('--text-secondary'));
              expect(ratio(paintedColor(glyph), underHoverLayer(button, paintedBackground(button))))
                .withContext(`${theme} menu glyph hovered, under the state layer`)
                .toBeGreaterThanOrEqual(3);
            } finally {
              button.style.color = '';
            }
          });
        }
      });

      /**
       * The category glyph in `card`'s header, at AA or better on the tile it
       * is drawn on, and the tile redrawn for `scheme`, so the dark pass is
       * not the light one again.
       */
      function expectGlyphOnTile(card: HTMLElement, scheme: 'light' | 'dark', label: string): void {
        const glyph = card.querySelector('.card-header mat-icon') as HTMLElement;
        expect(glyph).withContext(label).toBeTruthy();
        const tile = paintedBackground(glyph.parentElement as HTMLElement);
        expect(scheme === 'dark' ? Math.max(...tile) < 128 : Math.min(...tile) > 128)
          .withContext(`${label} tile drawn for the scheme`)
          .toBeTrue();
        expect(ratio(paintedColor(glyph), tile))
          .withContext(`${label} glyph on its tile`)
          .toBeGreaterThanOrEqual(4.5);
      }

      it('draws every category glyph at AA or better on its own tile, in both themes', () => {
        const colours = [
          ...new Set(
            [
              ...[...DEFAULT_EXPENSE_GROUPS, ...DEFAULT_INCOME_GROUPS].map(group => group.color),
              ...CATEGORY_PALETTE,
              CATEGORY_FALLBACK_COLOR,
            ].map(color => color.toLowerCase())
          ),
        ];
        expect(colours.length).toBe(31);
        const categories = colours.map((color, i) => ({ ...mockCategories[0], id: `cat${i}`, color }));
        mockCategoryService.loadCategories.and.returnValue(of(categories));
        const host = renderRules(
          categories.map((category, i) => ({ ...mockRecurring[0], id: `rec${i}`, categoryId: category.id }))
        );
        host.style.backgroundColor = 'var(--surface-background)';

        const cards = Array.from(host.querySelectorAll('.recurring-card')) as HTMLElement[];
        expect(cards.length).toBe(colours.length);
        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            cards.forEach((card, i) => expectGlyphOnTile(card, scheme, `${scheme} ${colours[i]}`));
          });
        }
      });

      it('leaves a paused rule unfaded, its category glyph at AA or better on its tile, in both themes', () => {
        mockCategoryService.loadCategories.and.returnValue(of([{ ...mockCategories[0], color: '#FF9800' }]));
        const host = renderRules([{ ...mockRecurring[0], isActive: false }]);
        host.style.backgroundColor = 'var(--surface-background)';
        const card = host.querySelector('.recurring-card') as HTMLElement;
        expect(card.querySelector('.status-chip')).withContext('the rule is shown as paused').toBeTruthy();

        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            settleAnimations(document);
            expect(getComputedStyle(card).opacity).withContext(`${scheme} the paused card`).toBe('1');
            expectGlyphOnTile(card, scheme, `${scheme} paused`);
          });
        }
      });

      it('paints the Paused chip as a warning, --color-warning-text on --color-warning-light at AA or better, in both themes', () => {
        const host = renderRules([{ ...mockRecurring[0], isActive: false }]);
        host.style.backgroundColor = 'var(--surface-background)';
        const label = host.querySelector('.status-chip .mdc-evolution-chip__text-label') as HTMLElement;
        expect(label).withContext('the rule is shown as paused').toBeTruthy();

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(paintedBackground(label))
              .withContext(`${theme} the chip's container`)
              .toEqual(channels(tokenValue('--color-warning-light', 'background-color')).rgb);
            expectPainted(label, '--color-warning-text', `${theme} Paused label`);
          });
        }
      });

      it('paints the delete item of the card menu red, label and icon, at AA or better on the menu, in both themes', fakeAsync(() => {
        const items = openCardMenu();
        expect(items.length).withContext('edit, pause and delete').toBe(3);
        const remove = items[2];
        expect(remove.querySelector('.mat-mdc-menu-item-text')?.textContent?.trim())
          .withContext('the last item deletes')
          .toBe('Delete');

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(remove.querySelector('.mat-mdc-menu-item-text') as HTMLElement, '--color-error-text', `${theme} delete label`);
            expectPainted(remove.querySelector('mat-icon') as HTMLElement, '--color-error-text', `${theme} delete icon`);
            for (const other of items.slice(0, 2)) {
              expect(getComputedStyle(other.querySelector('.mat-mdc-menu-item-text') as HTMLElement).color)
                .withContext(`${theme} ${other.textContent?.trim()} stays as Material paints it`)
                .not.toBe(tokenValue('--color-error-text'));
            }
          });
        }
        flush();
      }));
    });
  });
});

describe('settings.recurringResumeInvalidFrequency, the copy of a refused resume', () => {
  const KEY = 'recurringResumeInvalidFrequency';

  it('en names the schedule and its day, and no longer blames the interval alone', () => {
    const copy = en.settings[KEY];

    expect(copy).toContain('schedule');
    expect(copy).toContain('interval and day');
    expect(copy).toContain('save it first');
    expect(copy).not.toContain('interval of at least 1');
  });

  it('ja names the schedule, asks for a save first, and no longer asks only for an interval of 1 or more', () => {
    expect(ja.settings[KEY]).toContain('スケジュール');
    expect(ja.settings[KEY]).toContain('保存してください');
    expect(ja.settings[KEY]).toContain('先に');
    expect(ja.settings[KEY]).not.toContain('1以上');
  });

  it('tc names the schedule, asks for a save first, and no longer asks only for an interval of at least 1', () => {
    expect(tc.settings[KEY]).toContain('排程');
    expect(tc.settings[KEY]).toContain('儲存');
    expect(tc.settings[KEY]).toContain('請先');
    expect(tc.settings[KEY]).not.toContain('至少 1');
  });
});

describe("RecurringTransactionsComponent, focus after a rule's Delete, confirmed in the app's own confirm, takes its card and the menu button focus went back to off the grid (real template)", () => {
  let fixture: ComponentFixture<RecurringTransactionsComponent>;
  let rules: Subject<RecurringTransaction[]>;
  let deleteRecurring: jasmine.Spy;

  /** A monthly expense rule that names `name`. */
  function ruleNamed(id: string, name: string): RecurringTransaction {
    return {
      id,
      userId: 'user1',
      name,
      type: 'expense',
      amount: 20,
      currency: 'USD',
      categoryId: 'cat1',
      description: '',
      frequency: { type: 'monthly', interval: 1, dayOfMonth: 1 },
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      nextOccurrence: Timestamp.fromDate(new Date(2024, 6, 1)),
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  }

  const rent = ruleNamed('rent', 'Rent');
  const gym = ruleNamed('gym', 'Gym');
  const phone = ruleNamed('phone', 'Phone');

  const el = () => fixture.nativeElement as HTMLElement;

  /** The grid with these rules listed. */
  function render(list: RecurringTransaction[]): void {
    fixture = TestBed.createComponent(RecurringTransactionsComponent);
    fixture.detectChanges();
    answer(list);
  }

  /** The rules' listener answers with `list`, as Firestore's does at once for a delete made here. */
  function answer(list: RecurringTransaction[]): void {
    rules.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The menu button of the card that names `name`. */
  function menuButtonOf(name: string): HTMLElement {
    const card = Array.from(el().querySelectorAll<HTMLElement>('.recurring-card'))
      .find(each => each.querySelector('.recurring-name')?.textContent?.trim() === name);
    expect(card).withContext(`the card of ${name}`).toBeDefined();
    return card!.querySelector<HTMLElement>('.action-btn')!;
  }

  /**
   * Chooses Delete from the menu of the card that names `name` and presses
   * the confirm's Delete. The confirm gives focus back to that card's menu
   * button, past the closed menu, while the card is still listed.
   */
  async function confirmDeleteOf(name: string, id: string): Promise<void> {
    const trigger = menuButtonOf(name);
    const ref = await pressMenuEntry(fixture, trigger, '.menu-item-destructive');
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteRecurring).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the card's menu button while its card is listed")
      .toBe(trigger);
  }

  beforeEach(async () => {
    rules = new Subject<RecurringTransaction[]>();
    deleteRecurring = jasmine.createSpy('deleteRecurring').and.resolveTo();
    const recurring = {
      getRecurring: () => rules.asObservable(),
      deleteRecurring,
      getFrequencyText: () => 'Every month on the 1st',
    };

    await TestBed.configureTestingModule({
      imports: [RecurringTransactionsComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: RecurringService, useValue: recurring },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: CurrencyService, useValue: { formatCurrency: (amount: number, code: string) => `${code} ${amount}` } },
        provideAppDialogs(),
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the menu button of the card now in its place', async () => {
    render([rent, gym, phone]);

    await confirmDeleteOf('Gym', 'gym');
    answer([rent, phone]);

    expect(document.activeElement).withContext("the menu button of Phone's card").toBe(menuButtonOf('Phone'));
  });

  it('hands focus to the menu button of the card before it when the last card goes', async () => {
    render([rent, gym, phone]);

    await confirmDeleteOf('Phone', 'phone');
    answer([rent, gym]);

    expect(document.activeElement).withContext("the menu button of Gym's card").toBe(menuButtonOf('Gym'));
  });

  it("hands focus to the empty state's Add recurring when the only card goes", async () => {
    render([rent]);

    await confirmDeleteOf('Rent', 'rent');
    answer([]);

    const add = el().querySelector<HTMLElement>('app-empty-state button');
    expect(add?.textContent).withContext("the empty state's button").toContain('settings.addRecurringShort');
    expect(document.activeElement).withContext("the empty state's Add recurring").toBe(add);
  });

  it('leaves focus the reader has moved on before the card goes where they put it', async () => {
    render([rent, gym, phone]);

    await confirmDeleteOf('Gym', 'gym');
    const add = el().querySelector<HTMLElement>('.add-btn')!;
    add.focus();
    answer([rent, phone]);

    expect(document.activeElement).withContext('Add, where the reader put focus').toBe(add);
  });

  it('names what is loading on the spinner while the rules read is open', () => {
    fixture = TestBed.createComponent(RecurringTransactionsComponent);
    fixture.detectChanges();

    const spinner = el().querySelector('app-loading-spinner mat-spinner');
    expect(spinner?.getAttribute('aria-label')).withContext("the spinner's name").toBe('settings.loadingRecurring');
    expect(el().querySelector('app-loading-spinner')?.textContent?.trim())
      .withContext('the words under the spinner')
      .toBe('settings.loadingRecurring');
  });

  it('names the add one way: the header button and the empty state both say Add recurring', () => {
    render([]);

    const header = el().querySelector<HTMLElement>('.section-header .add-btn');
    const action = el().querySelector<HTMLElement>('app-empty-state button');
    const words = (button: HTMLElement | null) => button?.textContent?.replace('add', '').trim();

    expect(words(header)).withContext('the header button').toBe('settings.addRecurringShort');
    expect(words(action)).withContext("the empty state's button").toBe('settings.addRecurringShort');
  });
});

describe('RecurringTransactionsComponent, its header at a phone width', () => {
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";
  const root = document.documentElement;
  let scaleBefore = '';

  beforeEach(() => {
    scaleBefore = root.style.getPropertyValue('--app-font-scale');
  });

  afterEach(() => {
    if (scaleBefore) root.style.setProperty('--app-font-scale', scaleBefore);
    else root.style.removeProperty('--app-font-scale');
  });

  /** The tab with no rule, `width` px wide: 248px is what a 320px phone leaves it. */
  async function renderAt(locale: 'en' | 'ja' | 'tc', width = 248): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [RecurringTransactionsComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: RecurringService, useValue: { getRecurring: () => of([]) } },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
        { provide: CurrencyService, useValue: { formatCurrency: (amount: number, code: string) => `${code} ${amount}` } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        provideNoMotion(),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(RecurringTransactionsComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = `${width}px`;
    host.style.fontFamily = FACE;
    for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
      host.style.setProperty(token, FACE);
    }
    fixture.detectChanges();
    return host;
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    for (const scale of ['1', '1.3'] as const) {
      it(`keeps Add recurring 40px tall, its label on one line and inside the tab, in ${locale} at scale ${scale}`, async () => {
        root.style.setProperty('--app-font-scale', scale);
        const host = await renderAt(locale);

        const button = host.querySelector<HTMLElement>('.section-header .add-btn');
        const label = button?.querySelector<HTMLElement>('.mdc-button__label') ?? null;
        expect(button).withContext('Add recurring renders in the header').not.toBeNull();
        expect(label).withContext("Add recurring's label").not.toBeNull();
        if (!button || !label) return;

        expect(textLines(label)).withContext(`${locale} at ${scale}: label lines`).toBe(1);
        expect(button.getBoundingClientRect().height).withContext(`${locale} at ${scale}: height, px`).toBe(40);
        expect(button.getBoundingClientRect().left)
          .withContext(`${locale} at ${scale}: Add recurring starts inside the tab`)
          .toBeGreaterThanOrEqual(host.getBoundingClientRect().left - 0.5);
        expect(button.getBoundingClientRect().right)
          .withContext(`${locale} at ${scale}: Add recurring ends inside the tab`)
          .toBeLessThanOrEqual(host.getBoundingClientRect().right + 0.5);
        expect(host.scrollWidth)
          .withContext(`${locale} at ${scale}: nothing runs past the tab`)
          .toBeLessThanOrEqual(Math.ceil(host.getBoundingClientRect().width));
      });

      it(`keeps the header's sentence to three lines at most beside or above Add recurring in ${locale} at scale ${scale}`, async () => {
        root.style.setProperty('--app-font-scale', scale);
        const host = await renderAt(locale);

        const sentence = host.querySelector<HTMLElement>('.section-description');
        expect(sentence).withContext('the sentence renders').not.toBeNull();
        if (!sentence) return;

        expect(textLines(sentence)).withContext(`${locale} at ${scale}: sentence lines`).toBeLessThanOrEqual(3);
      });
    }
  }
});
