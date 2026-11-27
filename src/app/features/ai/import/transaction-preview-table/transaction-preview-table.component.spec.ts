import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, NO_ERRORS_SCHEMA, provideCheckNoChangesConfig, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { MatDatepicker } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { FocusMonitor } from '@angular/cdk/a11y';
import { provideNativeDateAdapter } from '@angular/material/core';
import { Subject } from 'rxjs';

import { TransactionPreviewTableComponent } from './transaction-preview-table.component';
import { withEveryCardShown } from './transaction-preview-table.testing';
import { CategorySuggestionComponent } from '../category-suggestion/category-suggestion.component';
import { Category, CategorizedImportTransaction, signedAmountText } from '../../../../models';
import { INTL_LOCALES, type SupportedLocale, TranslationService } from '../../../../core/services/translation.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { CurrencyChoiceSessionService } from '../../../../core/services/currency-choice-session.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { toCreateTransactionDTO } from '../../../../core/utils/import-dto.utils';
import { blankImportRow, joinSentences, needsDateAnswer } from '../../../../core/utils/import-review.utils';
import { UNRESOLVED_CATEGORY_CONFIDENCE } from '../../../../core/utils/categorization.utils';
import { createCategory } from '../../../../core/services/testing/test-data';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  accessibleDescription,
  accessibleName,
  catalogTranslator,
  channels,
  contentWidthPx,
  echoTranslation,
  expectEachContrastScored,
  expectPainted,
  holdsShownWords,
  hoverValue,
  paintedBackground,
  paintedColor,
  placeholderWidthPx,
  pressKey,
  ratio,
  runAxe,
  settleAnimations,
  shownRuns,
  summarizeViolations,
  tokenValue,
  withScheme,
  withTheme,
  provideNoMotion,
} from '../../../../core/services/testing';
import { ThemeService } from '../../../../core/services/theme.service';
import type { Rgb } from '../../../../core/utils/color-contrast.utils';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CurrencyCodeDialogComponent } from '../../../../shared/components/currency-code-dialog/currency-code-dialog.component';

/**
 * The catalogue a flipped row's category is judged against: an entry on each
 * side, each side's catch-all under its shipped name, and one entry serving
 * both sides — no default does, but a category the user made can.
 */
const flipCatalogue = () => [
  createCategory({ id: 'food', name: 'categoryNames.food', type: 'expense' }),
  createCategory({ id: 'salary', name: 'categoryNames.salary', type: 'income' }),
  createCategory({ id: 'shared', name: 'Shared', type: 'both', isDefault: false }),
  createCategory({ id: 'other_expense', name: 'categoryNames.otherExpense', type: 'expense' }),
  createCategory({ id: 'other_income', name: 'categoryNames.otherIncome', type: 'income' }),
];

/**
 * Any quotation mark a catalog writes. None of the card's names or
 * announcements holds one round the stand-in, which in quotes would read
 * as the row's name.
 */
const QUOTATION_MARKS = /["“”「」『』]/;

describe('TransactionPreviewTableComponent', () => {
  let component: TransactionPreviewTableComponent;
  let fixture: ComponentFixture<TransactionPreviewTableComponent>;

  // Built fresh for every test: several tests mutate the transaction objects
  // in place (selected, type, category), so a shared array makes results
  // depend on execution order under Jasmine's random ordering.
  const createMockTransactions = (): CategorizedImportTransaction[] => [
    {
      id: 'txn1',
      description: 'Coffee Shop',
      amount: 5.50,
      currency: 'USD',
      date: new Date('2024-01-15'),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.9,
      isDuplicate: false,
      selected: true
    },
    {
      id: 'txn2',
      description: 'Salary',
      amount: 3000,
      currency: 'USD',
      date: new Date('2024-01-01'),
      type: 'income',
      suggestedCategoryId: 'salary',
      categoryConfidence: 0.95,
      isDuplicate: false,
      selected: true
    },
    {
      id: 'txn3',
      description: 'Duplicate Transaction',
      amount: 100,
      currency: 'USD',
      date: new Date('2024-01-10'),
      type: 'expense',
      suggestedCategoryId: 'other',
      categoryConfidence: 0.5,
      isDuplicate: true,
      selected: false
    }
  ];
  let mockTransactions: CategorizedImportTransaction[];
  let currencySession: jasmine.SpyObj<CurrencyChoiceSessionService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  beforeEach(async () => {
    mockTransactions = createMockTransactions();
    currencySession = jasmine.createSpyObj('CurrencyChoiceSessionService', ['remember', 'current', 'clear']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);

    await TestBed.configureTestingModule({
      imports: [TransactionPreviewTableComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {
          // Echoes the key and its params so tooltip assertions can check the
          // interpolated value without depending on the English wording.
          provide: TranslationService,
          useValue: { t: echoTranslation },
        },
        {
          // Two codes are enough to prove the picker curates: one the row
          // already carries and one to switch to. MXN answers the case the
          // curated list does not carry but the ISO table does.
          provide: CurrencyService,
          useValue: {
            getSupportedCurrencies: () => [
              { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
              { code: 'JPY', nameKey: 'currencies.jpy', symbol: '¥' },
            ],
            getCurrencyInfo: (code: string) =>
              code === 'MXN' ? { code, nameKey: 'currencies.mxn', symbol: '$' } : undefined,
            formatCurrency: (amount: number, code: string) => `${code} ${amount}`,
          },
        },
        { provide: CurrencyChoiceSessionService, useValue: currencySession },
        { provide: NotificationService, useValue: notifications },
        provideNoMotion(),
      ],
    })
      .overrideComponent(TransactionPreviewTableComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(TransactionPreviewTableComponent);
    component = fixture.componentInstance;
  });

  // The template is overridden above, so the badge markup itself is covered
  // by the import-wizard smoke test; these pin the label's photo numbering.
  describe('receiptPhotos', () => {
    it('lists 1-based merge sources for a merged row', () => {
      const row = {
        ...createMockTransactions()[0],
        imageMetadata: {
          imageIndex: 0, imageId: 'image_0',
          confidenceScore: 0.9, receiptId: 2, mergedFromImages: [0, 1],
        },
      };
      expect(component.receiptPhotos(row)).toBe('1–2');
    });

    it('falls back to the row image index when no merge sources exist', () => {
      const row = {
        ...createMockTransactions()[0],
        imageMetadata: {
          imageIndex: 2, imageId: 'image_2',
          confidenceScore: 0.8, receiptId: 1,
        },
      };
      expect(component.receiptPhotos(row)).toBe('3');
    });

    it('tolerates rows without metadata', () => {
      expect(component.receiptPhotos(createMockTransactions()[0])).toBe('1');
    });
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should have empty transactions initially', () => {
      expect(component.transactions).toEqual([]);
    });

    it('should have empty categories initially', () => {
      expect(component.categories).toEqual([]);
    });
  });

  describe('selection logic', () => {
    it('should correctly count selected transactions', () => {
      // Create fresh test data
      const testTransactions = [
        { ...mockTransactions[0], selected: true },
        { ...mockTransactions[1], selected: true },
        { ...mockTransactions[2], selected: false }
      ];
      const selectedCount = testTransactions.filter(t => t.selected).length;
      expect(selectedCount).toBe(2);
    });

    it('should compute allSelected correctly for non-duplicates', () => {
      // Create fresh test data with known state
      const testTransactions = [
        { ...mockTransactions[0], isDuplicate: false, selected: true },
        { ...mockTransactions[1], isDuplicate: false, selected: true },
        { ...mockTransactions[2], isDuplicate: true, selected: false }
      ];
      const nonDuplicates = testTransactions.filter(t => !t.isDuplicate);
      const allSelected = nonDuplicates.length > 0 && nonDuplicates.every(t => t.selected);
      expect(allSelected).toBeTrue();
    });

    it('should return false for allSelected when some non-duplicates are not selected', () => {
      const testTransactions = [
        { ...mockTransactions[0], isDuplicate: false, selected: false },
        { ...mockTransactions[1], isDuplicate: false, selected: true },
        { ...mockTransactions[2], isDuplicate: true, selected: false }
      ];
      const nonDuplicates = testTransactions.filter(t => !t.isDuplicate);
      const allSelected = nonDuplicates.length > 0 && nonDuplicates.every(t => t.selected);
      expect(allSelected).toBeFalse();
    });
  });

  describe('someSelected', () => {
    it('should return true when some transactions are selected', () => {
      component.transactions = mockTransactions;
      fixture.detectChanges();

      expect(component.someSelected()).toBeTrue();
    });

    it('should return false when no transactions are selected', () => {
      component.transactions = mockTransactions.map(t => ({ ...t, selected: false }));
      fixture.detectChanges();

      expect(component.someSelected()).toBeFalse();
    });
  });

  describe('toggleSelectAll', () => {
    beforeEach(() => {
      component.transactions = [...mockTransactions];
      fixture.detectChanges();
    });

    it('should select all non-duplicate transactions when checked', () => {
      // Deselect all first
      component.transactions = component.transactions.map(t => ({ ...t, selected: false }));

      component.toggleSelectAll(true);

      expect(component.transactions.filter(t => !t.isDuplicate && t.selected).length).toBe(2);
    });

    it('should not change duplicate transactions', () => {
      component.toggleSelectAll(true);

      const duplicateTxn = component.transactions.find(t => t.isDuplicate);
      expect(duplicateTxn?.selected).toBeFalse();
    });

    it('should deselect all non-duplicate transactions when unchecked', () => {
      component.toggleSelectAll(false);

      expect(component.transactions.filter(t => !t.isDuplicate && t.selected).length).toBe(0);
    });

    it('should emit transactionsUpdated event', () => {
      spyOn(component.transactionsUpdated, 'emit');

      component.toggleSelectAll(true);

      expect(component.transactionsUpdated.emit).toHaveBeenCalled();
    });

    it('should emit selectionChanged event', () => {
      spyOn(component.selectionChanged, 'emit');

      component.toggleSelectAll(true);

      expect(component.selectionChanged.emit).toHaveBeenCalled();
    });
  });

  describe('toggleSelection', () => {
    beforeEach(() => {
      component.transactions = [...mockTransactions];
      fixture.detectChanges();
    });

    it('should toggle transaction selection', () => {
      component.toggleSelection(component.transactions[0], false);

      expect(component.transactions[0].selected).toBeFalse();
    });

    it('should emit transactionsUpdated event', () => {
      spyOn(component.transactionsUpdated, 'emit');

      component.toggleSelection(component.transactions[0], false);

      expect(component.transactionsUpdated.emit).toHaveBeenCalled();
    });

    it('should emit selectionChanged event with correct ids', () => {
      spyOn(component.selectionChanged, 'emit');

      component.toggleSelection(component.transactions[0], false);

      expect(component.selectionChanged.emit).toHaveBeenCalled();
    });
  });

  describe('toggleType', () => {
    it('should toggle expense to income', () => {
      const transactions = mockTransactions.map(t => ({ ...t }));
      component.transactions = transactions;
      fixture.detectChanges();

      expect(component.transactions[0].type).toBe('expense');

      component.toggleType(component.transactions[0]);

      expect(component.transactions[0].type).toBe('income');
    });

    it('should toggle income to expense', () => {
      const transactions = mockTransactions.map(t => ({ ...t }));
      component.transactions = transactions;
      fixture.detectChanges();

      expect(component.transactions[1].type).toBe('income');

      component.toggleType(component.transactions[1]);

      expect(component.transactions[1].type).toBe('expense');
    });

    it('should emit transactionsUpdated event', () => {
      const transactions = mockTransactions.map(t => ({ ...t }));
      component.transactions = transactions;
      fixture.detectChanges();

      spyOn(component.transactionsUpdated, 'emit');

      component.toggleType(component.transactions[0]);

      expect(component.transactionsUpdated.emit).toHaveBeenCalled();
    });

    // Flips the first mock row, reshaped, against the catalogue, and hands
    // back the row that replaced it.
    const flip = (overrides: Partial<CategorizedImportTransaction>): CategorizedImportTransaction => {
      component.categories = flipCatalogue();
      component.transactions = [{ ...createMockTransactions()[0], ...overrides }];
      component.toggleType(component.transactions[0]);
      return component.transactions[0];
    };
    const filed = (row: CategorizedImportTransaction) =>
      ({ type: row.type, category: row.suggestedCategoryId, grade: row.categoryConfidence });

    it('drops the type grade and keeps the others', () => {
      // The flip answers the question the type's flag asked, and nothing
      // else: the amount and the date are still as doubted as they were.
      expect(flip({ fieldConfidence: { amount: 0.4, date: 0.9, type: 0.5 } }).fieldConfidence)
        .toEqual({ amount: 0.4, date: 0.9 });
      expect(flip({ fieldConfidence: { type: 0.5 } }).fieldConfidence)
        .withContext('nothing left is the ungraded shape, not an empty grade')
        .toBeUndefined();
    });

    it('keeps the type the reader flagged when a flip answers the flag', () => {
      // The flip drops the grade, the only record the reader doubted the row;
      // the mark keeps the side it was flagged on, whichever side that was.
      expect(flip({ type: 'expense', fieldConfidence: { amount: 0.8, type: 0.4 } }))
        .withContext('a purchase whose total printed as a credit')
        .toEqual(jasmine.objectContaining({ type: 'income', typeFlaggedAs: 'expense' }));

      expect(flip({ type: 'income', suggestedCategoryId: 'salary', fieldConfidence: { type: 0.5 } }))
        .withContext('a refund the device read')
        .toEqual(jasmine.objectContaining({ type: 'expense', typeFlaggedAs: 'income' }));
    });

    it('keeps the reader\'s verdict through a second flip', () => {
      // The first answer is the one on record: flipping back does not turn
      // the verdict into the side the row now stands on.
      const away = flip({ fieldConfidence: { amount: 0.8, type: 0.4 } });
      expect(away.typeFlaggedAs).withContext('precondition: the first flip filed the verdict').toBe('expense');

      component.toggleType(away);

      const back = component.transactions[0];
      expect(back.type).withContext('precondition: flipped back').toBe('expense');
      expect(back.typeFlaggedAs).toBe('expense');
      expect(back.fieldConfidence).withContext('the type grade stays gone, the amount\'s stays').toEqual({ amount: 0.8 });

      component.toggleType(back);

      expect(component.transactions[0].typeFlaggedAs).withContext('and through a third').toBe('expense');
    });

    it('marks nothing when the flipped type was never flagged', () => {
      // A pin: a flip on a row nobody doubted is the reviewer's own change,
      // not an answer, so no verdict is filed for the count to read.
      // Mutation: `answerTypeFlag` sets `typeFlaggedAs: row.type` whatever
      // the grade.
      expect(flip({}).typeFlaggedAs).withContext('no grade at all').toBeUndefined();
      expect(flip({ fieldConfidence: { amount: 0.4, date: 0.3 } }).typeFlaggedAs)
        .withContext('other fields doubted, the type not')
        .toBeUndefined();
      expect(flip({ fieldConfidence: { type: 0.7 } }).typeFlaggedAs)
        .withContext('graded at the bar')
        .toBeUndefined();
    });

    it('moves a category the new side cannot hold to that side\'s catch-all, graded as an answer that resolved to nothing', () => {
      // Left where it was, the expense category would be written onto an
      // income row by confirm.
      expect(filed(flip({ suggestedCategoryId: 'food', categoryConfidence: 0.9 })))
        .toEqual({ type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
    });

    it('never grades a moved category above what it had', () => {
      // A catch-all nobody categorized is no better known on the other side.
      expect(filed(flip({ type: 'income', suggestedCategoryId: 'other_income', categoryConfidence: 0.1 })))
        .toEqual({ type: 'expense', category: 'other_expense', grade: 0.1 });
    });

    it('keeps a category that fits both sides, and its grade', () => {
      // A pin: a category the new side can also hold has nothing to be moved
      // from, so it stays with its grade.
      expect(filed(flip({ suggestedCategoryId: 'shared', categoryConfidence: 0.9 })))
        .toEqual({ type: 'income', category: 'shared', grade: 0.9 });
    });

    it('keeps a category the catalogue does not hold, since nothing can show it is on the wrong side', () => {
      // A pin: an id the catalogue does not hold cannot be shown to sit on the
      // wrong side, so the flip leaves it alone.
      expect(filed(flip({ suggestedCategoryId: 'retired', categoryConfidence: 0.7 })))
        .toEqual({ type: 'income', category: 'retired', grade: 0.7 });
    });

    it('brings the category a flip moved back, at its grade, when the row is flipped back', () => {
      // The catch-all the first flip filed the row on was a stand-in, not an
      // answer: a reviewer who flips and flips again is undoing the flip.
      const away = flip({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });
      expect(away.movedCategory)
        .withContext('the flip remembers what it moved')
        .toEqual({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });

      component.toggleType(away);

      const back = component.transactions[0];
      expect(filed(back)).toEqual({ type: 'expense', category: 'food', grade: 0.9 });
      expect(back.movedCategory).withContext('restored, so nothing is left to bring back').toBeUndefined();
    });

    it('takes the source of the grade off a row a flip files on the catch-all, and brings it back with the category', () => {
      // The chip names the source: a catch-all nobody chose must not go on
      // saying the reviewer filed this merchant here before.
      // Mutation: drop `categorySource: undefined` from the third branch.
      const away = flip({ suggestedCategoryId: 'food', categoryConfidence: 0.95, categorySource: 'memory' });
      expect(away.suggestedCategoryId).withContext('precondition: on the catch-all').toBe('other_income');
      expect(away.categorySource)
        .withContext('no source on a catch-all nobody chose, or its chip goes on saying the reviewer filed this merchant here before')
        .toBeUndefined();
      expect(away.movedCategory)
        .toEqual({ suggestedCategoryId: 'food', categoryConfidence: 0.95, categorySource: 'memory' });

      component.toggleType(away);

      const back = component.transactions[0];
      expect(filed(back)).toEqual({ type: 'expense', category: 'food', grade: 0.95 });
      expect(back.categorySource).toBe('memory');
    });

    it('keeps the source on a category the new side can also hold', () => {
      const kept = flip({ suggestedCategoryId: 'shared', categoryConfidence: 0.9, categorySource: 'reader' });
      expect(kept.categorySource).toBe('reader');
    });

    it('marks a pick as the reviewer\'s own, over whatever named the category before', () => {
      component.categories = flipCatalogue();
      component.transactions = [{
        ...createMockTransactions()[0], suggestedCategoryId: 'food', categoryConfidence: 0.95, categorySource: 'memory',
      }];
      component.updateCategory(component.transactions[0], 'shared');

      expect(component.transactions[0].categoryConfidence).toBe(1);
      expect(component.transactions[0].categorySource).toBe('reviewer');
    });

    it('forgets the moved category once the reviewer picks one', () => {
      // A pin: a pick is an answer of the reviewer's own, so the category a
      // flip once moved is not what a flip back should bring back over it.
      // Mutation: drop `movedCategory: undefined` from updateCategory.
      const away = flip({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });
      expect(away.movedCategory).withContext('precondition: the flip marked the row').toBeDefined();

      component.updateCategory(away, 'salary');
      const picked = component.transactions[0];
      expect(picked.movedCategory).withContext('a pick clears the mark').toBeUndefined();

      component.toggleType(picked);

      expect(filed(component.transactions[0]))
        .toEqual({ type: 'expense', category: 'other_expense', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
    });

    it('keeps the mark when the reviewer picks the category the row already holds', () => {
      // A pin: choosing what the chip already shows changes nothing, so it
      // forgets nothing either. Mutation: delete updateCategory's early
      // return, so the same-category pick clears the mark.
      const away = flip({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });
      expect(away.suggestedCategoryId).withContext('precondition: on the catch-all').toBe('other_income');

      component.updateCategory(away, 'other_income');
      const same = component.transactions[0];
      expect(same.movedCategory)
        .withContext('the pick changed nothing')
        .toEqual({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });

      component.toggleType(same);

      expect(filed(component.transactions[0])).toEqual({ type: 'expense', category: 'food', grade: 0.9 });
    });
  });

  describe('updateCategory', () => {
    beforeEach(() => {
      component.transactions = [...mockTransactions];
      fixture.detectChanges();
    });

    it('should update category id', () => {
      component.updateCategory(component.transactions[0], 'salary');

      expect(component.transactions[0].suggestedCategoryId).toBe('salary');
    });

    it('should set confidence to 1.0 (user confirmed)', () => {
      component.updateCategory(component.transactions[0], 'salary');

      expect(component.transactions[0].categoryConfidence).toBe(1.0);
    });

    it('should emit transactionsUpdated event', () => {
      spyOn(component.transactionsUpdated, 'emit');

      component.updateCategory(component.transactions[0], 'salary');

      expect(component.transactionsUpdated.emit).toHaveBeenCalled();
    });
  });

  describe('field verification markers', () => {
    const row = (overrides = {}) => ({
      id: 'r1',
      description: 'Blurry receipt',
      amount: 12.34,
      currency: 'USD',
      date: new Date('2026-06-01'),
      type: 'expense' as const,
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('flags an amount the model was unsure it read', () => {
      const t = row({ fieldConfidence: { amount: 0.4 } });
      expect(component.needsVerification(t, 'amount')).toBeTrue();
    });

    it('leaves a confidently read amount unflagged', () => {
      const t = row({ fieldConfidence: { amount: 0.98 } });
      expect(component.needsVerification(t, 'amount')).toBeFalse();
    });

    it('does not flag a field the source could not report on', () => {
      // CSV and JSON imports have no model to ask. Flagging every one of their
      // rows would train the user to ignore the marker.
      expect(component.needsVerification(row(), 'amount')).toBeFalse();
      expect(component.needsVerification(row({ fieldConfidence: {} }), 'date')).toBeFalse();
    });

    it('flags amount and date independently', () => {
      const t = row({ fieldConfidence: { amount: 0.99, date: 0.3 } });
      expect(component.needsVerification(t, 'amount')).toBeFalse();
      expect(component.needsVerification(t, 'date')).toBeTrue();
    });

    it('reports the confidence as a percentage in the tooltip', () => {
      const t = row({ fieldConfidence: { amount: 0.42 } });
      expect(component.verificationTooltip(t, 'amount')).toContain('42');
    });

    it('names why the app doubts a cloud amount, and quotes no percentage for a grade it stamped itself', () => {
      // Consolidation grades an item sum, and a total far from it, 0.5 so
      // the flag fires. "Only 50% sure" was that policy read as a confidence.
      const summed = row({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'itemSum' } });
      const strayed = row({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'totalDisagrees' } });

      expect(component.needsVerification(summed, 'amount')).withContext('the flag still fires').toBeTrue();
      expect(component.verificationTooltip(summed, 'amount')).toBe('import.verifyAmountItemSum');
      expect(component.verificationTooltip(strayed, 'amount')).toBe('import.verifyAmountTotalDisagrees');
    });

    it('flags a type the reader doubted, and leaves an ungraded type alone', () => {
      // A missing type grade says more than a missing amount grade: the
      // device leaves it out for a purchase nothing on the receipt
      // contradicted, so a row doubted on its other fields is still not asked
      // about its type.
      expect(component.needsVerification(row({ fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }), 'type'))
        .toBeTrue();
      expect(component.needsVerification(row({ fieldConfidence: { amount: 0.4, date: 0.3 } }), 'type')).toBeFalse();
      expect(component.needsVerification(row(), 'type')).toBeFalse();
    });

    it('names the type flag with its own sentence and no percentage, since the grade is the reader\'s policy rather than a reading', () => {
      // Every income verdict the device reaches is graded under the bar so
      // that the reviewer is asked; the grade is policy, not a reading, so a
      // percentage would report a reading nothing took.
      const t = row({ fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } });
      expect(component.verificationTooltip(t, 'type')).toBe('import.verifyType');
    });

    it('names the doubted amount and date of a device reading by the scan, with no percentage, since their grades are the reader\'s policy', () => {
      // The device grades an amount and a date by policy: the text parser's
      // evidence tiers and demotions, the cross-check's agreement and dispute
      // grades. No model reported them, and on the regex lane no model ran at
      // all. A percentage would report a reading nothing took, the type's
      // reason (ADR 0162). The resolver assumes every doubted date, so the
      // date's line guards a row that reached the card some other way.
      const t = row({ readOnDevice: true, fieldConfidence: { amount: 0.6, date: 0.3 } });
      expect(component.verificationTooltip(t, 'amount')).toBe('import.verifyAmountOnDevice');
      expect(component.verificationTooltip(t, 'date'))
        .withContext('a doubted date the resolver did not assume, which only a row reaching the card some other way carries')
        .toBe('import.verifyDateOnDevice');
    });

    it('keeps the type sentence on a row the device read', () => {
      // A pin. Mutation: test readOnDevice ahead of the type's branch.
      const t = row({ readOnDevice: true, fieldConfidence: { amount: 0.6, date: 0.9, type: 0.5 } });
      expect(component.verificationTooltip(t, 'type')).toBe('import.verifyType');
    });

    it('keeps the assumed wording on a device row whose date was replaced with today', () => {
      // A pin. Mutation: test readOnDevice ahead of the assumed date's branch.
      // The date shown is now, not a reading of any kind.
      const t = row({ readOnDevice: true, dateAssumed: true, fieldConfidence: { date: 0 } });
      expect(component.verificationTooltip(t, 'date')).toBe('import.dateAssumedTooltip');
    });
  });

  describe('the date button\'s name', () => {
    const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}) => ({
      ...createMockTransactions()[0],
      ...overrides,
    });
    const formatted = (row: CategorizedImportTransaction) =>
      TestBed.inject(LocaleFormatService).formatDate(row.date);

    it('says only how to change the date on a row nobody doubts', () => {
      // Same shape as currencyChipLabel: the mark leads the name only when
      // there is one, so a plain CSV row is not announced as suspect.
      const row = makeRow();
      expect(component.dateChipLabel(row)).toBe(`import.changeDate:{"date":"${formatted(row)}"}`);
    });

    it('leads with the not-today wording for a receipt row dated another day', () => {
      const row = makeRow({ id: 'receipt', date: new Date(2026, 5, 1) });
      component.dateAttentionIds = new Set(['receipt']);
      expect(component.dateChipLabel(row)).toBe(
        `import.dateNotTodayTooltip:{"date":"${formatted(row)}"}. import.changeDate:{"date":"${formatted(row)}"}`
      );
    });

    it('stays quiet about another day on a row outside the attention set', () => {
      const row = makeRow({ id: 'statement', date: new Date(2026, 5, 1) });
      expect(component.dateNotToday(row)).toBeFalse();
      expect(component.dateChipLabel(row)).toBe(`import.changeDate:{"date":"${formatted(row)}"}`);
    });

    it('keeps the percent wording for a low grade that was not assumed', () => {
      // The resolver assumes every grade under the bar, so this row cannot
      // come out of it — but a row that got here some other way must not
      // wear a blank name.
      const row = makeRow({ fieldConfidence: { date: 0.3 } });
      expect(component.dateTooltip(row))
        .withContext('a low grade the resolver did not assume, which only a row reaching the card some other way carries, is still named')
        .toBe('import.verifyDate:{"percent":30}');
    });

    it('names the keep button by the question its chip shows, then by the reason', () => {
      const row = makeRow({ dateAssumed: true });
      expect(component.keepDateLabel(row)).toBe('import.dateAssumedKeep. import.dateAssumedTooltip');
      expect(component.dateChipText(row)).toBe('import.dateAssumedKeep');
    });

    it('drops the reason\'s own stop before the join adds one, and adds none after a question', () => {
      // The three date tooltips are sentences with a terminator of their
      // own — "." in en, "。" in ja and tc — and the join puts the reader's
      // stop between the reason and the action, so a flagged row's name
      // would end its reason "here.. Change" or "。。日付". dateReviewed and
      // the percent wording carry no stop and keep the plain ". " join the
      // cases above pin; the echoing stub returns bare keys, so these are
      // stood in for with real sentences, and the ja ones with ja's own
      // marks. The keep button's name opens with its chip's question, which
      // keeps its own ？, and ja's stop leaves nothing to add after it.
      const sentences: Record<string, string> = {
        'import.dateAssumedTooltip': 'This row is dated today — keep it or change it here.',
        'import.dateNotTodayTooltip': 'このレシートの日付は今日ではありません。',
        'import.dateNotTodayKeep': '日付は X です — このままにしますか？',
      };
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(
        (key: string, params?: Record<string, string | number>) => sentences[key] ?? echoTranslation(key, params)
      );

      const assumed = makeRow({ dateAssumed: true });
      expect(component.dateChipLabel(assumed))
        .toBe(`This row is dated today — keep it or change it here. import.changeDate:{"date":"${formatted(assumed)}"}`);
      sentences['common.sentenceSeparator'] = '。';
      const receipt = makeRow({ id: 'receipt', date: new Date(2026, 5, 1) });
      component.dateAttentionIds = new Set(['receipt']);
      expect(component.dateChipLabel(receipt))
        .withContext('the date chip: the reason gives up its 。 before the join adds one')
        .toBe(`このレシートの日付は今日ではありません。import.changeDate:{"date":"${formatted(receipt)}"}`);
      expect(component.keepDateLabel(receipt))
        .withContext('the keep button: the question keeps its ？ and nothing follows it')
        .toBe('日付は X です — このままにしますか？このレシートの日付は今日ではありません。');
    });

    it('asks a not-today row to keep the day it is dated, and flags its button', () => {
      const row = makeRow({ id: 'receipt', date: new Date(2026, 5, 1) });
      component.dateAttentionIds = new Set(['receipt']);
      expect(component.dateChipText(row)).toBe(`import.dateNotTodayKeep:{"date":"${formatted(row)}"}`);
      expect(component.dateNotToday(row)).withContext('the class the button wears').toBeTrue();
      expect(component.dateFlagged(row)).withContext('the flag icon the button shows').toBeTrue();
    });
  });

  describe('the bulk date answer', () => {
    // A trip's worth of receipts are all dated on their own days, and the
    // dates are usually right: one Keep for every row still asked, settled
    // exactly the way the single Keep settles a row.
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };
    // Every row is dated deliberately: the fixture's own dates are half of
    // what the count means, and rows that all inherit one stale day would
    // read the same whether the predicate looked at the date or not.
    const rows = (): CategorizedImportTransaction[] => [
      { ...createMockTransactions()[0], id: 'asked', date: yesterday(), fieldConfidence: { amount: 0.5, date: 0.9 } },
      { ...createMockTransactions()[0], id: 'assumed', date: new Date(), dateAssumed: true, dateImplausible: true, fieldConfidence: { date: 0.3 } },
      { ...createMockTransactions()[0], id: 'today', date: new Date() },
      { ...createMockTransactions()[0], id: 'unselected', date: yesterday(), selected: false },
      { ...createMockTransactions()[0], id: 'answered', date: yesterday(), dateReviewed: true },
      { ...createMockTransactions()[0], id: 'outside', date: yesterday() },
    ];

    beforeEach(() => {
      component.transactions = rows();
      component.dateAttentionIds = new Set(['asked', 'assumed', 'today', 'unselected', 'answered']);
    });

    it('counts the selected rows under attention still owing an answer', () => {
      // Two of the three attention rows that are selected and unanswered:
      // the one dated yesterday and the assumed one. The third is dated
      // today and was read, so nobody is being asked about it.
      expect(component.unansweredCount()).toBe(2);
    });

    it('counts nothing outside the attention set', () => {
      // A CSV batch is never asked, so its header offers no bulk Keep.
      component.dateAttentionIds = new Set();
      expect(component.unansweredCount())
        .withContext("nothing asked outside the attention set, so a CSV batch's header offers no bulk Keep")
        .toBe(0);
    });

    it('keeps exactly the rows still asked, and leaves every other row by identity', () => {
      const before = component.transactions;
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.keepAllDates();

      expect(emitted.length).toBe(1);
      const byId = new Map(emitted[0].map(t => [t.id, t]));
      const asked = byId.get('asked')!;
      expect(asked.date).withContext('kept, not moved').toBe(before[0].date);
      expect(asked.dateReviewed).toBeTrue();
      expect(asked.dateAssumed).toBeUndefined();
      expect(asked.dateImplausible).toBeUndefined();
      expect(asked.fieldConfidence).withContext('only the date\'s grade goes').toEqual({ amount: 0.5 });
      const assumed = byId.get('assumed')!;
      expect(assumed.dateReviewed).toBeTrue();
      expect(assumed.dateAssumed).toBeUndefined();
      expect(assumed.dateImplausible).toBeUndefined();
      expect(assumed.fieldConfidence).withContext('the date was the only grade').toBeUndefined();
      // Untouched by identity: dated today, not selected, already answered,
      // outside attention.
      expect(byId.get('today')).toBe(before[2]);
      expect(byId.get('unselected')).toBe(before[3]);
      expect(byId.get('answered')).toBe(before[4]);
      expect(byId.get('outside')).toBe(before[5]);
      expect(component.unansweredCount()).toBe(0);
    });

    it("clears a failed row's reason on every row it answers, and on no other", () => {
      component.transactions = rows().map(t => ({ ...t, importFailure: 'import.rowFailedAmount', importAttempts: 1 }));

      component.keepAllDates();

      const byId = new Map(component.transactions.map(t => [t.id, t]));
      expect(byId.get('asked')!.importFailure).toBeUndefined();
      expect(byId.get('assumed')!.importFailure).toBeUndefined();
      expect(byId.get('outside')!.importFailure)
        .withContext('a row nobody asked about is not a row the answer changed')
        .toBe('import.rowFailedAmount');
    });

    it('takes the date\'s reason off every row it answers, leaves the amount\'s, and touches no other row', () => {
      component.transactions = rows().map(t => ({ ...t, fieldDoubt: { amount: 'itemSum' as const, date: 'unread' as const } }));

      component.keepAllDates();

      const byId = new Map(component.transactions.map(t => [t.id, t]));
      expect(byId.get('asked')!.fieldDoubt).toEqual({ amount: 'itemSum' });
      expect(byId.get('assumed')!.fieldDoubt).toEqual({ amount: 'itemSum' });
      expect(byId.get('outside')!.fieldDoubt)
        .withContext('a row nobody asked about keeps both')
        .toEqual({ amount: 'itemSum', date: 'unread' });
      for (const id of ['today', 'unselected', 'answered']) {
        expect(byId.get(id)!.fieldDoubt)
          .withContext(`${id} is under attention but owes no answer, so it keeps both`)
          .toEqual({ amount: 'itemSum', date: 'unread' });
      }
    });
  });

  describe('row edits', () => {
    const rows = () => [
      {
        id: 'r1', description: 'A', amount: 1, currency: 'USD', date: new Date('2026-06-01'),
        type: 'expense' as const, suggestedCategoryId: 'food', categoryConfidence: 0.5,
        isDuplicate: false, selected: false,
      },
      {
        id: 'r2', description: 'B', amount: 2, currency: 'USD', date: new Date('2026-06-02'),
        type: 'expense' as const, suggestedCategoryId: 'food', categoryConfidence: 0.5,
        isDuplicate: false, selected: false,
      },
    ];

    it('does not mutate the row objects it was given', () => {
      // Edits used to assign onto the @Input objects, which the parent also
      // holds — so a computed() over them would never see the change.
      const original = rows();
      const snapshot = { ...original[0] };
      component.transactions = original;

      component.updateCategory(original[0], 'transport');

      expect(original[0]).toEqual(snapshot);
      expect(component.transactions[0].suggestedCategoryId).toBe('transport');
    });

    it('stamps full confidence when the user picks a category', () => {
      component.transactions = rows();
      component.updateCategory(component.transactions[0], 'transport');
      expect(component.transactions[0].categoryConfidence).toBe(1.0);
    });

    it('emits a new array on every edit', () => {
      component.transactions = rows();
      const emitted: unknown[] = [];
      component.transactionsUpdated.subscribe(v => emitted.push(v));

      component.toggleSelection(component.transactions[0], true);
      component.toggleType(component.transactions[1]);

      expect(emitted.length).toBe(2);
      expect(emitted[0]).not.toBe(emitted[1]);
    });

    it("clears a failed row's reason with the reviewer's edit, and only then", () => {
      const failed = { importFailure: 'import.rowFailedAmount', importAttempts: 1 };
      component.transactions = rows().map(r => ({ ...r, ...failed }));

      // Ticking a row back in is not a change to what failed.
      component.toggleSelection(component.transactions[0], true);
      expect(component.transactions[0].importFailure).toBe('import.rowFailedAmount');

      component.updateCategory(component.transactions[0], 'transport');
      component.toggleType(component.transactions[1]);

      expect(component.transactions.map(t => t.importFailure)).toEqual([undefined, undefined]);
      expect(component.transactions.every(t => t.editedOnCard)).toBeTrue();
    });
  });

  describe('currency edits', () => {
    const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}) => ({
      ...createMockTransactions()[0],
      ...overrides,
    });

    it('replaces the row with the chosen currency and clears the fallen-back mark', () => {
      const row = makeRow({ currency: 'USD', currencyFellBack: true });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.updateCurrency(row, 'JPY');

      expect(emitted[0][0].currency).toBe('JPY');
      expect(emitted[0][0].currencyFellBack).toBeFalse();
      expect(emitted[0][0]).not.toBe(row);
      expect(row.currency).toBe('USD'); // the input object is untouched
    });

    it('applies a currency to the selected rows only', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', selected: true }),
        makeRow({ id: 'b', currency: 'USD', selected: false }),
        makeRow({ id: 'c', currency: 'USD', selected: true }),
      ];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.applyCurrencyToSelected('JPY');

      expect(emitted[0].map(t => t.currency)).toEqual(['JPY', 'USD', 'JPY']);
    });

    it("clears a failed row's reason on every row the bulk switch changes, and on no other", () => {
      const failed = { importFailure: 'import.rowFailedAmount', importAttempts: 1 };
      component.transactions = [
        makeRow({ id: 'switched', currency: 'USD', selected: true, ...failed }),
        makeRow({ id: 'unselected', currency: 'USD', selected: false, ...failed }),
        makeRow({ id: 'already', currency: 'JPY', selected: true, ...failed }),
      ];

      component.applyCurrencyToSelected('JPY');

      expect(component.transactions.map(t => [t.id, t.importFailure])).toEqual([
        ['switched', undefined],
        ['unselected', 'import.rowFailedAmount'],
        ['already', 'import.rowFailedAmount'],
      ]);
    });

    it('lists the row\'s own code when the picker does not curate it', () => {
      expect(component.currencyOptions(makeRow({ currency: 'MXN' })).map(o => o.code)).toContain('MXN');
      expect(component.currencyOptions(makeRow({ currency: 'USD' })).map(o => o.code)).toEqual(['USD', 'JPY']);
    });

    it('formats the amount through CurrencyService, so decimals follow the currency', () => {
      expect(component.formatAmount(makeRow({ amount: 1200, currency: 'JPY' }))).toBe('JPY 1200');
    });

    it('leads the chip\'s name with the mark when nobody read the currency', () => {
      // The chip's aria-label replaces whatever its contents would have said,
      // so a marker icon inside it is announced to no one. Only a row that
      // actually fell back gets the prefix.
      expect(component.currencyChipLabel(makeRow({ currency: 'USD', currencyFellBack: true })))
        .toBe('import.currencyFellBack. import.setCurrency:{"currency":"USD"}');
      expect(component.currencyChipLabel(makeRow({ currency: 'JPY' })))
        .toBe('import.setCurrency:{"currency":"JPY"}');
    });

    it('remembers a currency chosen by hand for a fallen-back row, and drops the offer', () => {
      const row = makeRow({ currency: 'USD', currencyFellBack: true, currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' } });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.updateCurrency(row, 'JPY');

      expect(currencySession.remember).toHaveBeenCalledWith('JPY');
      expect(emitted[0][0].currencySuggestion).toBeUndefined();
    });

    it('does not remember an edit to a currency the source read', () => {
      const row = makeRow({ currency: 'USD' });
      component.transactions = [row];
      component.updateCurrency(row, 'JPY');
      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('keeps remembering a hand-correction after the marker that first earned it has cleared, so the session holds the final answer — not the first (#156)', () => {
      // Mirrors the form's own fix (see transaction-form.component.ts):
      // the visible fell-back marker and the row's eligibility to record a
      // choice are two different things. The first correction clears the
      // marker — the row really is settled, the icon should go — but a
      // second, third, however-many-th hand-correction to the same row has
      // to keep landing in the session, because that is the whole point of
      // remembering a fallen-back row's choice: the next receipt this
      // session should see what the user meant, not what they mis-picked.
      const row = makeRow({ currency: 'USD', currencyFellBack: true });
      component.transactions = [row];

      component.updateCurrency(row, 'JPY');
      const settled = component.transactions[0];
      expect(settled.currencyFellBack).withContext('marker cleared by the first correction').toBeFalse();

      component.updateCurrency(settled, 'KRW');

      expect(currencySession.remember).toHaveBeenCalledTimes(2);
      expect(currencySession.remember.calls.mostRecent().args).toEqual(['KRW']);
    });

    it('remembers the bulk choice and drops every selected row\'s offer', () => {
      component.transactions = [
        makeRow({
          id: 'a',
          currency: 'USD',
          selected: true,
          currencyFellBack: true,
          currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
        }),
        makeRow({ id: 'b', currency: 'USD', selected: false, currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' } }),
      ];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.applyCurrencyToSelected('JPY');

      expect(currencySession.remember).toHaveBeenCalledWith('JPY');
      expect(emitted[0][0].currencySuggestion).toBeUndefined();
      expect(emitted[0][1].currencySuggestion).toBeDefined();
    });

    it('does not remember a bulk choice when none of the selected rows fell back — the memory is documented to hold only that', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', selected: true }),
        makeRow({ id: 'b', currency: 'USD', selected: true }),
      ];

      component.applyCurrencyToSelected('JPY');

      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('remembers a bulk choice for a row already settled by hand this session, even though its own marker is gone', () => {
      // The bulk path has to consult the same persisted eligibility as the
      // per-row edit — gating it on the row's live currencyFellBack flag
      // alone would reproduce the first-answer-only bug through this path
      // the moment a row had already been corrected once by hand (#156).
      const row = makeRow({ id: 'a', currency: 'USD', selected: true, currencyFellBack: true });
      component.transactions = [row];
      component.updateCurrency(row, 'JPY');
      currencySession.remember.calls.reset();

      component.transactions = component.transactions.map(t => ({ ...t, selected: true }));
      component.applyCurrencyToSelected('KRW');

      expect(currencySession.remember).toHaveBeenCalledWith('KRW');
    });

    it('rounds the amount to the new currency\'s unit', () => {
      const usd = makeRow({ currency: 'USD', amount: 12.34 });
      component.transactions = [usd];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.updateCurrency(usd, 'JPY');
      expect(emitted[0][0].amount).toBe(12);

      component.updateCurrency(emitted[0][0], 'USD');
      expect(emitted[1][0].amount).withContext('rounding never restores what it dropped').toBe(12); // rounding never restores what it dropped

      component.transactions = [makeRow({ currency: 'JPY', amount: 12 })];
      component.updateCurrency(component.transactions[0], 'KWD');
      expect(emitted[2][0].amount).toBe(12);
    });

    it('rounds every selected row to the unit it is switched to', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', amount: 12.34, selected: true }),
        makeRow({ id: 'b', currency: 'USD', amount: 0.5, selected: true }),
        makeRow({ id: 'c', currency: 'USD', amount: 12.34, selected: false }),
      ];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.applyCurrencyToSelected('JPY');

      expect(emitted[0].map(t => t.amount)).toEqual([12, 1, 12.34]);
    });

    it('a figure that rounds to nothing leaves the row unfilled', () => {
      const row = makeRow({ currency: 'USD', amount: 0.4 });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.updateCurrency(row, 'JPY');

      expect(emitted[0][0].amount).toBe(0);
      expect(component.amountIsUnfilled(emitted[0][0])).toBeTrue();
    });

    it('says how many rows a bulk switch blanked', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', amount: 0.4, selected: true }),
        makeRow({ id: 'b', currency: 'USD', amount: 0.3, selected: true }),
        makeRow({ id: 'c', currency: 'USD', amount: 12.34, selected: true }),
      ];

      component.applyCurrencyToSelected('JPY');

      expect(notifications.info).toHaveBeenCalledOnceWith(
        'import.bulkCurrencyBlanked:{"count":2,"currency":"JPY"}'
      );
    });

    it('says nothing when a bulk switch blanks no row', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', amount: 12.34, selected: true }),
        makeRow({ id: 'b', currency: 'USD', amount: 5, selected: true }),
      ];

      component.applyCurrencyToSelected('JPY');

      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('does not count a row that was already unfilled', () => {
      component.transactions = [
        makeRow({ id: 'a', currency: 'USD', amount: 0, selected: true }),
        makeRow({ id: 'b', currency: 'USD', amount: 0.4, selected: true }),
      ];

      component.applyCurrencyToSelected('JPY');

      expect(notifications.info).toHaveBeenCalledOnceWith(
        'import.bulkCurrencyBlanked:{"count":1,"currency":"JPY"}'
      );
    });

    it('a per-row currency change that blanks the amount raises the bulk switch\'s message', () => {
      const row = makeRow({ currency: 'USD', amount: 0.4 });
      component.transactions = [row];

      component.updateCurrency(row, 'JPY');

      expect(notifications.info).toHaveBeenCalledOnceWith(
        'import.bulkCurrencyBlanked:{"count":1,"currency":"JPY"}'
      );
    });

    it('a per-row change that does not blank says nothing', () => {
      const row = makeRow({ currency: 'USD', amount: 12.34 });
      component.transactions = [row];

      component.updateCurrency(row, 'JPY');

      expect(notifications.info).not.toHaveBeenCalled();
    });
  });

  describe('suggested fields', () => {
    const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}) => ({
      ...createMockTransactions()[0],
      ...overrides,
    });

    it('removes a suggested location without mutating the row', () => {
      const row = makeRow({ location: { name: 'Shibuya' } });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.removeLocation(row);

      expect(emitted[0][0].location).toBeUndefined();
      expect(row.location).toEqual({ name: 'Shibuya' });
    });

    it('removing a location also forgets the country the receipt claimed', () => {
      // The mapper rebuilds a location from receiptCountry when the row has
      // none, so clearing the slot alone would walk the dismissed country
      // straight back into the document.
      const row = makeRow({ location: { country: 'KR' }, receiptCountry: 'KR' });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.removeLocation(row);

      expect(emitted[0][0].location).toBeUndefined();
      expect(emitted[0][0].receiptCountry).toBeUndefined();
      expect(row.receiptCountry).toBe('KR');
    });

    it('keeps the currency offer after the location is removed', () => {
      // The offer is materialised once at row build, so dropping the country
      // mark afterwards must not take the suggestion with it.
      const row = makeRow({
        location: { country: 'KR' },
        receiptCountry: 'KR',
        currencyFellBack: true,
        currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
      });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.removeLocation(row);

      expect(emitted[0][0].currencySuggestion)
        .withContext('the offer, built once with the row, stays when the country mark it came from goes')
        .toEqual({ code: 'KRW', country: 'KR', reason: 'receipt' });
    });

    it('removes one tag and leaves the others', () => {
      const row = makeRow({ tags: ['coffee', 'work'] });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.removeTag(row, 'work');

      expect(emitted[0][0].tags).toEqual(['coffee']);
    });
  });

  describe('the offered currency', () => {
    const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}) => ({
      ...createMockTransactions()[0],
      ...overrides,
    });
    const offer = { code: 'KRW', country: 'KR', reason: 'receipt' as const };

    it('accepting applies it through the currency edit, clears both marks and remembers it', () => {
      const row = makeRow({ currency: 'USD', currencyFellBack: true, currencySuggestion: offer });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.acceptCurrencySuggestion(row);

      expect(emitted[0][0].currency).toBe('KRW');
      expect(emitted[0][0].currencyFellBack).toBeFalse();
      expect(emitted[0][0].currencySuggestion).toBeUndefined();
      expect(currencySession.remember).toHaveBeenCalledWith('KRW');
      expect(row.currency).toBe('USD'); // the input object is untouched
    });

    it('rounds the amount when the offer is accepted', () => {
      const row = makeRow({ currency: 'USD', amount: 12.34, currencySuggestion: offer });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.acceptCurrencySuggestion(row);

      expect(emitted[0][0].amount).toBe(12);
    });

    it('dismissing drops the offer and nothing else — ADR 0062: offered, never applied', () => {
      const row = makeRow({ currency: 'USD', currencyFellBack: true, currencySuggestion: offer });
      component.transactions = [row];
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));

      component.dismissCurrencySuggestion(row);

      expect(emitted[0][0].currency).toBe('USD');
      expect(emitted[0][0].currencyFellBack).toBeTrue();
      expect(emitted[0][0].currencySuggestion).toBeUndefined();
      expect(currencySession.remember).not.toHaveBeenCalled();
    });

    it('names the country in the chip and the reason in its accessible name', () => {
      // The review card and the form share one namespace for these strings
      // (M7): a chip built here reads the same keys the form's own does.
      const row = makeRow({ currencySuggestion: offer });
      expect(component.currencyOfferText(row)).toBe('import.currencyFromCountry:{"country":"South Korea","currency":"KRW"}');
      expect(component.currencyOfferLabel(row))
        .toBe('import.currencyFromCountry:{"country":"South Korea","currency":"KRW"}. import.currencyReasonReceipt');
      expect(component.currencyOfferText(makeRow({ currencySuggestion: { code: 'THB', reason: 'session' } })))
        .toBe('import.currencySuggested:{"currency":"THB"}');
      expect(component.currencyOfferReason(makeRow({ currencySuggestion: { code: 'THB', reason: 'session' } })))
        .toBe('import.currencyReasonSession');
      expect(component.currencyOfferReason(makeRow({ currencySuggestion: { code: 'JPY', country: 'JP', reason: 'locale' } })))
        .toBe('import.currencyReasonLocale');
    });

    it('gives no reason for a row with no offer, matching currencyOfferText\'s own empty return', () => {
      // Unreachable through the template, which gates the whole strip on
      // row.currencySuggestion — but a helper that invents a "receipt"
      // reason for a row with no offer at all invites a future caller to
      // trust it.
      expect(component.currencyOfferReason(makeRow({ currencySuggestion: undefined }))).toBe('');
    });
  });

  describe('the offered recurring link', () => {
    const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}) => ({
      ...createMockTransactions()[0],
      ...overrides,
    });

    const emissions = (): CategorizedImportTransaction[][] => {
      const emitted: CategorizedImportTransaction[][] = [];
      component.transactionsUpdated.subscribe(t => emitted.push(t));
      return emitted;
    };

    it('links the row to the rule it was offered when accepted', () => {
      const row = makeRow({ recurringMatch: { id: 'rule-1', name: 'Netflix' } });
      component.transactions = [row];
      const emitted = emissions();

      component.toggleRecurringLink(row, true);

      expect(emitted[0][0].recurringId).toBe('rule-1');
      expect(emitted[0][0].isRecurring).toBeTrue();
      expect(row.recurringId).toBeUndefined(); // the input object is untouched
    });

    it('restores what the source said about the row when the link is declined', () => {
      const row = makeRow({
        recurringMatch: { id: 'rule-1', name: 'Netflix', sourceIsRecurring: false },
        recurringId: 'rule-1',
        isRecurring: true,
      });
      component.transactions = [row];
      const emitted = emissions();

      component.toggleRecurringLink(row, false);

      expect(emitted[0][0].recurringId).toBeUndefined();
      expect(emitted[0][0].isRecurring).toBeFalse();
    });

    it('leaves isRecurring unanswered when the source never said', () => {
      // The mapper writes isRecurring only when it is present, so undefined
      // has to survive the undo or a declined link still writes "recurring".
      const row = makeRow({
        recurringMatch: { id: 'rule-1', name: 'Netflix' },
        recurringId: 'rule-1',
        isRecurring: true,
      });
      component.transactions = [row];
      const emitted = emissions();

      component.toggleRecurringLink(row, false);

      expect(emitted[0][0].isRecurring).toBeUndefined();
    });

    it('does nothing for a row that was offered no rule', () => {
      const row = makeRow();
      component.transactions = [row];
      const emitted = emissions();

      component.toggleRecurringLink(row, true);

      expect(emitted.length).toBe(0);
    });
  });
});

/**
 * Every case above overrides the template to `<div></div>`, so none of them
 * would notice a typo'd `(click)` or a broken `@if` gate on the offer chip —
 * they call the methods directly. This is the one place the real template
 * is rendered and its controls actually clicked, the same way a user would
 * reach acceptCurrencySuggestion and dismissCurrencySuggestion.
 */
describe('TransactionPreviewTableComponent, the offer chip through its own template', () => {
  let fixture: ComponentFixture<TransactionPreviewTableComponent>;
  let component: TransactionPreviewTableComponent;
  let currencySession: jasmine.SpyObj<CurrencyChoiceSessionService>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;

  const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
    id: 'txn1',
    description: 'Coffee Shop',
    amount: 5.5,
    currency: 'USD',
    date: new Date('2024-01-15'),
    type: 'expense',
    suggestedCategoryId: 'food',
    categoryConfidence: 0.9,
    isDuplicate: false,
    selected: true,
    ...overrides,
  });

  beforeEach(async () => {
    currencySession = jasmine.createSpyObj('CurrencyChoiceSessionService', ['remember', 'current', 'clear']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    await TestBed.configureTestingModule({
      imports: [TransactionPreviewTableComponent],
      providers: [
        {
          // Echoes the key and its params, as the first describe does, so a
          // label that carries the formatted date can be asserted whole.
          provide: TranslationService,
          useValue: { t: echoTranslation },
        },
        {
          provide: CurrencyService,
          useValue: {
            getSupportedCurrencies: () => [{ code: 'USD', nameKey: 'currencies.usd', symbol: '$' }],
            getCurrencyInfo: () => undefined,
            formatCurrency: (amount: number, code: string) => `${code} ${amount}`,
            // What the code dialog asks before it lets a typed code through;
            // every rate is loaded here, so only the ISO check can refuse.
            /** What the code dialog asks before it lets a typed code through: every rate counts as loaded, so only its ISO check refuses. */
            canRepresentCurrency: () => true,
          },
        },
        { provide: CurrencyChoiceSessionService, useValue: currencySession },
        // No NotificationService mock here: the "one voice" case below needs
        // the real service's own announce call to land on this spy, so a
        // second one from this component's own code would be caught.
        { provide: AnnouncerService, useValue: mockAnnouncer },
        provideNoMotion(),
        provideNativeDateAdapter(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionPreviewTableComponent);
    component = fixture.componentInstance;
  });

  function emissions(): CategorizedImportTransaction[][] {
    const emitted: CategorizedImportTransaction[][] = [];
    component.transactionsUpdated.subscribe(t => emitted.push(t));
    return emitted;
  }

  it('renders a country-only location as the country name', () => {
    // 0064 declined to store a nameless country because "a country alone
    // renders as nothing anywhere". This is that objection answered. The
    // country reads off its own picker rather than the chip's text: since
    // the chip became an editor, `.extra-text` is where the place name goes
    // and nothing else.
    component.transactions = [makeRow({ location: { country: 'KR' } })];
    component.categories = [];
    fixture.detectChanges();

    const chip = fixture.nativeElement.querySelector('.extra-chip .country-name') as HTMLElement;
    expect(chip.textContent?.trim()).toBe('South Korea');
  });

  it('still renders a printed address by its own name', () => {
    component.transactions = [makeRow({ location: { name: 'Myeongdong', country: 'KR' } })];
    component.categories = [];
    fixture.detectChanges();

    const chip = fixture.nativeElement.querySelector('.extra-chip .extra-text') as HTMLElement;
    expect(chip.textContent?.trim()).toBe('Myeongdong');
  });

  it('clicking accept applies the offer, the same way acceptCurrencySuggestion does', () => {
    const row = makeRow({
      currencyFellBack: true,
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
    });
    component.transactions = [row];
    component.categories = [];
    fixture.detectChanges();
    const emitted = emissions();

    (fixture.nativeElement.querySelector('.currency-offer .extra-accept') as HTMLElement).click();

    expect(emitted[0][0].currency).toBe('KRW');
    expect(emitted[0][0].currencyFellBack).toBeFalse();
    expect(emitted[0][0].currencySuggestion).toBeUndefined();
    expect(currencySession.remember).toHaveBeenCalledWith('KRW');
  });

  it('clicking dismiss drops only the offer, the same way dismissCurrencySuggestion does', () => {
    const row = makeRow({
      currencyFellBack: true,
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
    });
    component.transactions = [row];
    component.categories = [];
    fixture.detectChanges();
    const emitted = emissions();

    (fixture.nativeElement.querySelector('.currency-offer .extra-remove') as HTMLElement).click();

    expect(emitted[0][0].currency).toBe('USD');
    expect(emitted[0][0].currencyFellBack).toBeTrue();
    expect(emitted[0][0].currencySuggestion).toBeUndefined();
    expect(currencySession.remember).not.toHaveBeenCalled();
  });

  it('hands focus to the currency chip when the offer is dismissed', () => {
    // The offer chip goes with its own remove button; the currency chip
    // beneath it is unconditional, so no fallback is needed behind it.
    const row = makeRow({
      currencyFellBack: true,
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
    });
    component.transactions = [row];
    component.categories = [];
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.currency-offer .extra-remove') as HTMLElement).click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.currency-chip'));
  });

  it('hands focus to the currency chip when the offer is accepted', () => {
    // Accept goes through updateCurrency, which clears currencySuggestion
    // the same way dismiss does — the same unmount, so the same landing.
    const row = makeRow({
      currencyFellBack: true,
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
    });
    component.transactions = [row];
    component.categories = [];
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.currency-offer .extra-accept') as HTMLElement).click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.currency-chip'));
  });

  /**
   * Lets a tooltip's description land before a case reads it. MatTooltip
   * hands its message to the CDK's AriaDescriber in an afterNextRender write,
   * and the describer points the host's aria-describedby at it unless the
   * message is the host's whole aria-label. fixture.detectChanges() runs no
   * render hook itself, and the zone's own tick at its end runs them only
   * when no microtask is pending, so this ticks the app, then settles the
   * view as settle() does.
   */
  async function settleDescriptions(): Promise<void> {
    TestBed.tick();
    await settle();
  }

  /** The tooltip a rendered element hosts. */
  const tooltipOn = (host: Element): MatTooltip =>
    fixture.debugElement.query(debug => debug.nativeElement === host).injector.get(MatTooltip);

  for (const l of ['en', 'ja'] as const) {
    it(`shows the offered currency's whole name as its tooltip, so a screen reader reads its reason once, in ${l}`, async () => {
      // The name is the question the chip shows, then why it is offered; the
      // order is held under 'a chip that asks is named first by the words it
      // shows'. A tooltip of the reason alone is not the whole name, so the
      // CDK described the button by it, and the reason was read again after
      // the name.
      const words = catalogTranslator(l, { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
      component.transactions = [makeRow({ currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' } })];
      component.categories = [];
      fixture.detectChanges();
      await settleDescriptions();

      const accept = fixture.nativeElement.querySelector('.currency-offer .extra-accept') as HTMLElement | null;
      expect(accept).withContext('the offer renders').not.toBeNull();
      if (!accept) return;
      const name = accessibleName(accept);
      expect(name).withContext('the name says why it is offered').toContain(words('import.currencyReasonReceipt'));
      expect(tooltipOn(accept).message).withContext('a pointer or keyboard focus shows the whole name').toBe(name);
      expect(accessibleDescription(accept)).withContext('nothing the name read is read again').toBe('');
    });
  }

  /**
   * MatIcon sets aria-hidden="true" on itself at construction unless the
   * template carries a *literal* aria-hidden attribute — a bound
   * [attr.aria-hidden] does not count (HostAttributeToken reads the static
   * attribute). So a flag with role="img" and a bound label was silent: the
   * only thing telling a screen-reader user the reading needs checking.
   */
  it('lets a screen reader read the amount verification flag', () => {
    component.transactions = [makeRow({ fieldConfidence: { amount: 0.2 } })];
    component.categories = [];
    fixture.detectChanges();

    const flag = fixture.nativeElement.querySelector('.amount-section .verify-flag') as HTMLElement;
    expect(flag).withContext('the flag should render for a doubted amount').not.toBeNull();
    expect(flag.getAttribute('aria-hidden')).toBe('false');
    expect(flag.getAttribute('aria-label')).toBeTruthy();
  });

  /**
   * Lets the tooltip's show delay pass and the view settle. A tooltip opens
   * after a timer, which no zone count of turns waits on, so this waits in
   * real time.
   */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 10));
    fixture.detectChanges();
  }

  it('puts the amount flag in the tab order and opens its sentence from the keyboard', async () => {
    // An icon takes focus from nothing, and a tooltip opens for a pointer or
    // for keyboard focus: the flag's sentence is the whole reason the figure
    // is marked, so the flag is a tab stop.
    const row = makeRow({ fieldConfidence: { amount: 0.2 } });
    component.transactions = [row];
    component.categories = [];
    fixture.detectChanges();

    const flag = fixture.nativeElement.querySelector('.amount-section .verify-flag') as HTMLElement | null;
    expect(flag).withContext('the flag renders for a doubted amount').not.toBeNull();
    expect(flag!.tabIndex).withContext('the flag is in the tab order').toBe(0);
    const tip = fixture.debugElement.query(By.css('.amount-section .verify-flag')).injector.get(MatTooltip);
    expect(tip._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

    TestBed.inject(FocusMonitor).focusVia(flag!, 'keyboard');
    await settle();

    expect(tip._isTooltipVisible()).withContext('keyboard focus opens the sentence').toBeTrue();
    expect(tip.message).toBe(component.verificationTooltip(row, 'amount'));
  });

  it('names the doubted amount of a device reading by the scan on the flag a screen reader hears', () => {
    // The flag's label is all a screen reader hears of it. A device row's
    // amount grade is the reader's policy, so the label names the scan and
    // quotes no percentage.
    component.transactions = [makeRow({ readOnDevice: true, fieldConfidence: { amount: 0.6, date: 0.9 } })];
    component.categories = [];
    fixture.detectChanges();

    const flag = fixture.nativeElement.querySelector('.amount-section .verify-flag') as HTMLElement | null;
    expect(flag).withContext('the flag renders for a doubted amount').not.toBeNull();
    expect(flag!.getAttribute('aria-label')).toBe('import.verifyAmountOnDevice');
  });

  it('marks a doubted type on its toggle, the mark leading the toggle\'s name and the icon decorative', () => {
    // The date chip's shape (ADR 0146): a button's aria-label replaces the
    // name its content would compute, so the flag's sentence rides on the
    // toggle's own name and the icon is hidden rather than said twice. A
    // refund the device read, and a purchase whose total printed as a credit.
    component.transactions = [
      makeRow({ id: 'refund', type: 'income', fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
      makeRow({ id: 'purchase', fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 } }),
    ];
    component.categories = [];
    fixture.detectChanges();

    const toggles = Array.from(fixture.nativeElement.querySelectorAll('.type-toggle')) as HTMLButtonElement[];
    expect(toggles.map(toggle => toggle.getAttribute('aria-label'))).toEqual([
      'import.verifyType. common.income',
      'import.verifyType. common.expense',
    ]);
    for (const toggle of toggles) {
      const flag = toggle.querySelector('.verify-flag');
      expect(flag).withContext('a doubted type wears the flag').not.toBeNull();
      expect(flag?.getAttribute('aria-hidden')).withContext('but it is decorative').toBe('true');
      // mat-icon's content is the ligature name, with no font here to draw it.
      expect(Array.from(toggle.querySelectorAll('mat-icon')).map(icon => icon.textContent?.trim()))
        .withContext('in the trend icon\'s place, not beside it')
        .toEqual(['error_outline']);
    }
  });

  it('names an unflagged toggle by what it shows alone', () => {
    // The second row's amount and date are doubted, its type is not: the
    // other fields' flags are not the toggle's business.
    component.transactions = [
      makeRow({ id: 'salary', type: 'income', suggestedCategoryId: 'salary' }),
      makeRow({ id: 'purchase', fieldConfidence: { amount: 0.4, date: 0.3 } }),
    ];
    component.categories = [];
    fixture.detectChanges();

    const toggles = Array.from(fixture.nativeElement.querySelectorAll('.type-toggle')) as HTMLButtonElement[];
    expect(toggles.map(toggle => toggle.getAttribute('aria-label'))).toEqual(['common.income', 'common.expense']);
    expect(toggles.map(toggle => toggle.querySelector('.verify-flag'))).toEqual([null, null]);
    expect(toggles.map(toggle => toggle.querySelector('mat-icon')?.textContent?.trim()))
      .toEqual(['trending_up', 'trending_down']);
  });

  it('drops the toggle\'s flag once the reviewer flips the type', () => {
    // The flip is the reviewer's answer to the question the flag asked, so
    // the toggle goes back to naming the type it now shows.
    component.transactions = [makeRow({ fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 } })];
    component.categories = [];
    fixture.detectChanges();
    const toggle = () => fixture.nativeElement.querySelector('.type-toggle') as HTMLButtonElement;
    expect(toggle().querySelector('.verify-flag')).withContext('flagged before the flip').not.toBeNull();

    toggle().click();
    fixture.detectChanges();

    expect(toggle().querySelector('.verify-flag')).toBeNull();
    expect(toggle().querySelector('mat-icon')?.textContent?.trim()).toBe('trending_up');
    expect(toggle().getAttribute('aria-label')).toBe('common.income');
  });

  it('wears no flag after a flip back, though the row still carries the reader\'s verdict', () => {
    // A pin: the verdict is the review's record of what was flagged, not a
    // question still open, so the toggle reads the grade alone.
    // Mutation: `needsVerification` reads `readerFlaggedType`.
    component.transactions = [makeRow({ fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 } })];
    component.categories = [];
    fixture.detectChanges();
    const emitted = emissions();
    const toggle = () => fixture.nativeElement.querySelector('.type-toggle') as HTMLButtonElement;

    toggle().click();
    fixture.detectChanges();
    toggle().click();
    fixture.detectChanges();

    expect(emitted[emitted.length - 1][0].typeFlaggedAs)
      .withContext('precondition: the row still carries the verdict')
      .toBe('expense');
    expect(toggle().querySelector('.verify-flag')).toBeNull();
    expect(toggle().getAttribute('aria-label')).toBe('common.expense');
  });

  it('hands each card\'s category menu its row\'s side, and moves it with a flip', () => {
    // The menu is the picker's own; what the card owes it is the row's type.
    // The @for tracks rows by id, so the flipped row keeps its picker and the
    // side has to follow on that same instance.
    component.transactions = [
      makeRow({ id: 'salary', type: 'income', suggestedCategoryId: 'salary' }),
      makeRow({ id: 'purchase' }),
    ];
    component.categories = flipCatalogue();
    fixture.detectChanges();
    const offered = () => fixture.debugElement.queryAll(By.directive(CategorySuggestionComponent))
      .map(picker => (picker.componentInstance as CategorySuggestionComponent).sortedCategories().map(c => c.id).sort());

    expect(offered()).toEqual([
      ['other_income', 'salary', 'shared'],
      ['food', 'other_expense', 'shared'],
    ]);

    (fixture.nativeElement.querySelectorAll('.type-toggle')[1] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(offered()[1])
      .withContext('the flipped purchase is offered the income side')
      .toEqual(['other_income', 'salary', 'shared']);
  });

  /**
   * ADR 0144: this describe carries the one rendering pass proving a new
   * template branch — a re-offered row's own reason, resolved through the
   * catalog key the wizard stamped onto it (importFailureKey) rather than
   * the raw code or provider text ImportError.message actually carries.
   */
  it('renders a re-offered row\'s own reason under the card', () => {
    component.transactions = [makeRow({ importFailure: 'import.rowFailedAmount' })];
    component.categories = [];
    fixture.detectChanges();

    const reason = fixture.nativeElement.querySelector('.import-failure-reason') as HTMLElement;
    expect(reason).withContext('a failed row explains itself on the card').not.toBeNull();
    expect(reason.getAttribute('role')).toBe('note');
    // Scoped past the icon: mat-icon's own content is the ligature name
    // ("error_outline") with no font loaded here to turn it into a glyph.
    const text = reason.querySelector('span') as HTMLElement;
    expect(text.textContent?.trim()).toBe('import.rowFailedAmount');
  });

  it('renders no reason at all for a row that has not failed', () => {
    component.transactions = [makeRow()];
    component.categories = [];
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.import-failure-reason')).toBeNull();
  });

  it('drops the reason once the reviewer edits the row', () => {
    // The reason describes the row as it was submitted; a row the reviewer
    // has since fixed is not that row, and saying it could not be saved
    // would argue against the fix.
    component.transactions = [makeRow({ importFailure: 'import.rowFailedAmount', importAttempts: 1 })];
    component.categories = [];
    fixture.detectChanges();
    const emitted = emissions();

    (fixture.nativeElement.querySelector('.description-section .inline-edit') as HTMLButtonElement).click();
    fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('.description-input') as HTMLInputElement;
    box.value = 'Kissaten Ueshima';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(emitted.length).toBe(1);
    expect(emitted[0][0].importFailure).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.import-failure-reason'))
      .withContext('a fixed row stops saying it could not be saved')
      .toBeNull();
  });

  /**
   * The touch picker renders in the CDK overlay container, outside the
   * fixture, so a test that opened it closes it again — or the next test
   * finds a stray dialog in the document.
   */
  describe('the date on the card', () => {
    const formatted = (row: CategorizedImportTransaction) =>
      TestBed.inject(LocaleFormatService).formatDate(row.date);
    const dateButton = () => fixture.nativeElement.querySelector('button.date-chip') as HTMLButtonElement;
    const questionChips = () =>
      fixture.nativeElement.querySelectorAll('.extra-chip.date-check') as NodeListOf<HTMLElement>;
    const openDialog = () => document.querySelector('.mat-datepicker-content [role="dialog"]');
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };

    function render(rows: CategorizedImportTransaction[], attention: string[] = []): void {
      component.transactions = rows;
      component.categories = [];
      component.dateAttentionIds = new Set(attention);
      fixture.detectChanges();
    }

    afterEach(() => {
      for (const picker of fixture.debugElement.queryAll(By.directive(MatDatepicker))) {
        (picker.componentInstance as MatDatepicker<Date>).close();
      }
      expect(document.querySelector('.mat-datepicker-content'))
        .withContext('no picker left open in the overlay container, outside the fixture, for the next test to find')
        .toBeNull();
    });

    it('renders the date as a button named by its mark and then by what a tap does', () => {
      // The ordinary assumed row: resolveImportDate marks dateAssumed for the
      // same low reading that trips needsVerification. The flag still
      // renders, but a button's aria-label replaces its content, so the
      // flag is decorative and the wording rides on the name instead.
      const row = makeRow({ id: 'r1', dateAssumed: true, fieldConfidence: { date: 0.3 } });
      render([row]);

      const button = dateButton();
      expect(button.id).toBe('date-chip-r1');
      expect(button.getAttribute('aria-label'))
        .toBe(`import.dateAssumedTooltip. import.changeDate:{"date":"${formatted(row)}"}`);
      const flag = button.querySelector('.verify-flag');
      expect(flag).withContext('the low-confidence flag on the date button still renders').not.toBeNull();
      expect(flag?.getAttribute('aria-hidden')).withContext('but is decorative').toBe('true');
    });

    it('opens the touch picker from the button, and the dialog is named after the button', () => {
      render([makeRow({ id: 'r1' })]);

      dateButton().click();
      fixture.detectChanges();

      const dialog = openDialog();
      expect(dialog).withContext('the touch dialog is in the document').not.toBeNull();
      // The dialog takes its name from the anchor input's own aria-labelledby;
      // a bare input outside a form field has no other label to hand it.
      expect(dialog?.getAttribute('aria-labelledby')).toBe('date-chip-r1');
    });

    it('names a reviewed row\'s button by the check, shows the check, and asks nothing', () => {
      const row = makeRow({ dateReviewed: true });
      render([row]);

      expect(dateButton().getAttribute('aria-label'))
        .toBe(`import.dateReviewed. import.changeDate:{"date":"${formatted(row)}"}`);
      expect(dateButton().querySelector('mat-icon')?.textContent?.trim()).toBe('check');
      expect(questionChips().length).toBe(0);
    });

    it('picking a day emits a new row dated that day, with the marks and the date grade gone', () => {
      const row = makeRow({ dateAssumed: true, dateImplausible: true, fieldConfidence: { amount: 0.5, date: 0.3 } });
      render([row]);
      const emitted = emissions();
      const picked = new Date(2026, 5, 3);

      component.updateDate(row, picked);

      const next = emitted[0][0];
      expect(next).not.toBe(row);
      expect(next.date).toBe(picked);
      expect(next.dateReviewed).toBeTrue();
      expect(next.dateAssumed).toBeUndefined();
      expect(next.dateImplausible).toBeUndefined();
      expect(next.fieldConfidence).withContext('the amount grade stays; the object is exactly what remains').toEqual({ amount: 0.5 });
    });

    it('drops the grade altogether when the date was the only field graded', () => {
      const row = makeRow({ dateAssumed: true, fieldConfidence: { date: 0.3 } });
      render([row]);
      const emitted = emissions();

      component.updateDate(row, new Date(2026, 5, 3));

      expect(emitted[0][0].fieldConfidence).toBeUndefined();
    });

    it('picking a day takes the reason for the date\'s doubt with its grade, and leaves the amount\'s', () => {
      const row = makeRow({
        dateAssumed: true,
        fieldConfidence: { amount: 0.5, date: 0 },
        fieldDoubt: { amount: 'itemSum', date: 'unread' },
      });
      render([row]);
      const emitted = emissions();

      component.updateDate(row, new Date(2026, 5, 3));

      expect(emitted[0][0].fieldDoubt)
        .withContext('the amount nobody touched keeps its reason')
        .toEqual({ amount: 'itemSum' });
    });

    it('keeping the date takes its reason too, and leaves none once it was the only one', () => {
      const row = makeRow({ dateAssumed: true, fieldConfidence: { date: 0 }, fieldDoubt: { date: 'unread' } });
      render([row]);
      const emitted = emissions();

      component.keepDate(row);

      expect(emitted[0][0].fieldDoubt).toBeUndefined();
    });

    it('ignores a cleared picker', () => {
      // The input emits null when its text is cleared; a row cannot be dated nothing.
      const row = makeRow();
      render([row]);
      const emitted = emissions();

      component.updateDate(row, null);

      expect(emitted.length).toBe(0);
    });

    it('keeping the date answers the question without changing the date', () => {
      const row = makeRow({ dateAssumed: true, dateImplausible: true, fieldConfidence: { amount: 0.5, date: 0.3 } });
      render([row]);
      const emitted = emissions();

      component.keepDate(row);

      const next = emitted[0][0];
      expect(next.date).toBe(row.date);
      expect(next.dateReviewed).toBeTrue();
      expect(next.dateAssumed).toBeUndefined();
      expect(next.dateImplausible).toBeUndefined();
      expect(next.fieldConfidence).toEqual({ amount: 0.5 });
    });

    it('asks about an assumed date on any batch, and about another day only for a receipt row', () => {
      render([makeRow({ id: 'assumed', dateAssumed: true }), makeRow({ id: 'old', date: yesterday() })]);
      expect(questionChips().length).withContext('attention off: only the assumed row is asked').toBe(1);

      // Through setInput, the way the wizard's binding reaches it: the
      // component is OnPush, and a property assigned on the instance does
      // not mark its view, so detectChanges alone would leave the DOM as is.
      fixture.componentRef.setInput('dateAttentionIds', new Set(['old']));
      fixture.detectChanges();
      expect(questionChips().length).withContext('attention on: the not-today row is asked too').toBe(2);
    });

    it('names the keep button and the date chip of a ja row dated another day in ja\'s own marks: nothing after the keep\'s ？, one 。 after the date chip\'s reason', () => {
      // ja ends a sentence with 。 and puts no space after it. The keep's
      // question ends in its own ？, after which the join adds nothing. The
      // date chip's not-today reason ends in its own 。, which the join gives
      // up before adding the reader's, so the reason and the action read as
      // two ja sentences.
      const ja = catalogTranslator('ja');
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(ja);
      const row = makeRow({ id: 'old', date: yesterday() });
      render([row], ['old']);

      const date = formatted(row);
      const reason = ja('import.dateNotTodayTooltip', { date });
      const keep = fixture.nativeElement.querySelector('.extra-chip.date-check .extra-accept') as HTMLElement | null;
      expect(keep).withContext('the not-today row is asked').not.toBeNull();
      expect(keep?.getAttribute('aria-label')).not.toContain('. ');
      expect(keep?.getAttribute('aria-label')).not.toContain('？。');
      expect(keep?.getAttribute('aria-label')).toBe(`${ja('import.dateNotTodayKeep', { date })}${reason}`);
      expect(dateButton().getAttribute('aria-label')).not.toContain('. ');
      expect(dateButton().getAttribute('aria-label')).toBe(`${reason}${ja('import.changeDate', { date })}`);
    });

    for (const l of ['en', 'ja'] as const) {
      it(`shows the keep button's whole name as its tooltip, so a screen reader reads its reason once, in ${l}`, async () => {
        // The name is the question the chip shows, then why the row is
        // asked; the order is held under 'a chip that asks is named first by
        // the words it shows'. A tooltip of the reason alone was read again
        // after the name. Both reasons a row is asked: an assumed date, and
        // a receipt dated another day, one long past so that no run
        // straddles today.
        const words = catalogTranslator(l, { strict: true });
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
        const assumed = makeRow({ id: 'assumed', dateAssumed: true });
        const old = makeRow({ id: 'old' });
        render([assumed, old], ['old']);
        await settleDescriptions();

        const asked = [
          { row: assumed, reason: words('import.dateAssumedTooltip') },
          { row: old, reason: words('import.dateNotTodayTooltip', { date: formatted(old) }) },
        ];
        for (const { row, reason } of asked) {
          const keep = fixture.nativeElement
            .querySelector(`[data-row-id="${row.id}"] .date-check .extra-accept`) as HTMLElement | null;
          expect(keep).withContext(`${row.id}: the row is asked`).not.toBeNull();
          if (!keep) continue;
          const name = accessibleName(keep);
          expect(name).withContext(`${row.id}: the name says why the row is asked`).toContain(reason);
          expect(tooltipOn(keep).message).withContext(`${row.id}: a pointer or keyboard focus shows the whole name`).toBe(name);
          expect(accessibleDescription(keep)).withContext(`${row.id}: nothing the name read is read again`).toBe('');
        }
      });
    }

    it('renders the question only while the row carries the mark', () => {
      render([makeRow({ id: 'marked', dateAssumed: true }), makeRow({ id: 'unmarked' })]);

      expect(questionChips().length).toBe(1);
    });

    it('renders the keep button with the words its chip shows and the reason in its name', () => {
      const row = makeRow({ dateAssumed: true });
      render([row]);

      const keep = fixture.nativeElement.querySelector('.extra-chip.date-check .extra-accept') as HTMLElement;
      // The chip's words, then the reason: two parts of one name, so `toContain` each.
      expect(keep.getAttribute('aria-label')).toContain(component.dateAssumedTooltip(row));
      expect(keep.getAttribute('aria-label')).toContain('import.dateAssumedKeep');
    });

    it('an implausible row is asked with the implausible wording and wears no verify flag', () => {
      // Graded 0.9 — well clear of the verify threshold — because that is
      // exactly the case the window exists for: needsVerification stays
      // quiet, so the question chip is the only surface this row gets.
      const row = makeRow({ dateAssumed: true, dateImplausible: true, fieldConfidence: { date: 0.9 } });
      render([row]);

      const keep = fixture.nativeElement.querySelector('.extra-chip.date-check .extra-accept') as HTMLElement;
      expect(keep.getAttribute('aria-label')).toContain(component.dateAssumedTooltip(row));
      expect(component.dateAssumedTooltip(row)).toBe('import.dateImplausibleTooltip');
      expect(dateButton().querySelector('.verify-flag'))
        .withContext('grade clears the threshold, so the date button wears no flag')
        .toBeNull();
      expect(dateButton().getAttribute('aria-label'))
        .withContext('the mark still rides on the button name')
        .toMatch(/^import\.dateImplausibleTooltip\. /);
    });

    it('clicking keep answers through keepDate, and the question goes', () => {
      const row = makeRow({ dateAssumed: true });
      render([row]);
      const emitted = emissions();

      (fixture.nativeElement.querySelector('.date-check .extra-accept') as HTMLElement).click();
      fixture.detectChanges();

      expect(emitted[0][0].dateReviewed).toBeTrue();
      expect(questionChips().length).toBe(0);
      expect(dateButton().querySelector('mat-icon')?.textContent?.trim()).toBe('check');
    });

    it('hands focus to the date button when Keep takes the question away', () => {
      // Keep is the most-tapped control in the review and it removes the
      // chip it sits on. A focused element that leaves the DOM drops focus
      // at the document root, so a reviewer answering a batch of receipts
      // from the keyboard is thrown out of the list on every answer — the
      // same fall closeEdit was fixed for. The date button is where the
      // answer landed and it names the day as it now stands.
      render([makeRow({ id: 'r1', dateAssumed: true })]);
      const keep = fixture.nativeElement.querySelector('.date-check .extra-accept') as HTMLElement;
      keep.focus();

      keep.click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#date-chip-r1'));
    });

    it('hands focus to the date button when a day is picked from the question', () => {
      // The picker restores focus to whatever held it when the dialog
      // opened — here the question's own calendar button, which the answer
      // unmounts a moment later, so the restore lands on a detached node.
      render([makeRow({ id: 'r1', date: new Date(2026, 5, 10), dateAssumed: true })]);
      const change = fixture.nativeElement.querySelector('.date-check .extra-change') as HTMLElement;
      change.focus();
      change.click();
      fixture.detectChanges();

      const third = Array.from(document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell'))
        .find(cell => cell.querySelector('.mat-calendar-body-cell-content')?.textContent?.trim() === '3')!;
      third.click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#date-chip-r1'));
    });

    it('marks exactly the asked rows that are dated another day, and no others', () => {
      // The mark and the question are one predicate: needsDateAnswer, plus
      // "and not today" for the rows it asks about because the date is
      // assumed. Spelling the conjuncts out a second time is what let the
      // `selected` guard go missing from one of them once already, so what
      // is pinned here is the agreement, not the wording.
      const rows = [
        makeRow({ id: 'asked', date: yesterday() }),
        makeRow({ id: 'unselected', date: yesterday(), selected: false }),
        makeRow({ id: 'answered', date: yesterday(), dateReviewed: true }),
        makeRow({ id: 'assumed', date: new Date(), dateAssumed: true }),
        makeRow({ id: 'today', date: new Date() }),
        makeRow({ id: 'outside', date: yesterday() }),
      ];
      const attention = new Set(['asked', 'unselected', 'answered', 'assumed', 'today']);
      render(rows, [...attention]);

      expect(rows.filter(row => component.dateNotToday(row)).map(row => row.id))
        .withContext('only the selected, unanswered, attended row dated another day')
        .toEqual(['asked']);
      for (const row of rows) {
        expect(component.dateNotToday(row) && !needsDateAnswer(row, attention.has(row.id)))
          .withContext(`${row.id} is marked but not asked`)
          .toBeFalse();
      }
    });

    it('the change button on the question opens the same picker', () => {
      render([makeRow({ id: 'r1', dateAssumed: true })]);

      (fixture.nativeElement.querySelector('.date-check .extra-change') as HTMLElement).click();
      fixture.detectChanges();

      expect(openDialog()?.getAttribute('aria-labelledby')).toBe('date-chip-r1');
    });

    it('says the question\'s change button opens a dialog, as the date button does', () => {
      render([makeRow({ id: 'r1', dateAssumed: true })]);

      const change = fixture.nativeElement.querySelector('.date-check .extra-change') as HTMLElement;
      expect(change.getAttribute('aria-haspopup')).toBe('dialog');
    });

    it('opens the picker on the row\'s own day, and a picked day comes back through dateChange', () => {
      // The anchor's [value] is what the calendar opens on; without it the
      // dialog opens on today's month, and a June receipt corrected in
      // September starts three months from its own day. June 2026 is a
      // month no later run can be in, so a today cell showing would mean
      // the calendar ignored the row. The emission is the (dateChange) wire
      // to updateDate, which every other case here calls directly.
      const row = makeRow({
        id: 'r1',
        date: new Date(2026, 5, 10),
        dateAssumed: true,
        dateImplausible: true,
        fieldConfidence: { amount: 0.5, date: 0.3 },
      });
      render([row]);
      const emitted = emissions();
      const dayOf = (cell: Element | null) =>
        cell?.querySelector('.mat-calendar-body-cell-content')?.textContent?.trim();

      dateButton().click();
      fixture.detectChanges();

      expect(dayOf(document.querySelector('.mat-calendar-body-active')))
        .withContext('the calendar opens on the row\'s own day')
        .toBe('10');
      expect(document.querySelector('.mat-calendar-body-today'))
        .withContext('and on the row\'s own month, not this one')
        .toBeNull();

      const third = Array.from(document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell'))
        .find(cell => dayOf(cell) === '3') as HTMLElement;
      third.click();
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      const next = emitted[0][0];
      expect(next.date).toEqual(new Date(2026, 5, 3));
      expect(next.dateReviewed).toBeTrue();
      expect(next.dateAssumed).toBeUndefined();
      expect(next.dateImplausible).toBeUndefined();
      expect(next.fieldConfidence).toEqual({ amount: 0.5 });
      expect(openDialog()).withContext('a touch dialog with no actions closes on the pick').toBeNull();
    });

    it('says it opens a dialog rather than wearing a menu caret', () => {
      // A caret says "menu": the currency chip is one and keeps it, the
      // date opens a modal dialog and says so on aria-haspopup.
      render([makeRow()]);

      expect(dateButton().getAttribute('aria-haspopup')).toBe('dialog');
      expect(dateButton().querySelector('.chip-caret')).withContext('no caret on the date').toBeNull();
      expect(fixture.nativeElement.querySelector('.currency-chip .chip-caret'))
        .withContext('the menu keeps its caret')
        .not.toBeNull();
    });

    it('asks about another day only on a row that will be imported', () => {
      // An unselected row is not a question: nothing about it reaches the
      // import, and needsDateAnswer already keeps the chip — the Keep that
      // answers — off such a row, so an amber mark and its "keep it, or
      // pick another day" wording would point at a control that is not
      // there.
      const row = makeRow({ id: 'old', date: yesterday(), selected: false });
      render([row], ['old']);

      expect(dateButton().classList.contains('not-today')).withContext('no mark while unselected').toBeFalse();
      expect(dateButton().querySelector('.verify-flag')).withContext('no flag while unselected').toBeNull();
      expect(dateButton().getAttribute('aria-label'))
        .withContext('nothing leads the name while unselected')
        .toBe(`import.changeDate:{"date":"${formatted(row)}"}`);
      expect(questionChips().length).withContext('no question while unselected').toBe(0);

      (fixture.nativeElement.querySelector('.card-select input[type="checkbox"]') as HTMLInputElement).click();
      fixture.detectChanges();

      expect(dateButton().classList.contains('not-today')).withContext('selected: the mark').toBeTrue();
      expect(dateButton().querySelector('.verify-flag')?.textContent?.trim())
        .withContext('selected: the flag')
        .toBe('error_outline');
      expect(questionChips().length).withContext('selected: the question').toBe(1);
      expect(fixture.nativeElement.querySelector('.date-check .extra-text')?.textContent?.trim())
        .toBe(`import.dateNotTodayKeep:{"date":"${formatted(row)}"}`);
    });
  });

  /**
   * The description and the amount are read where they are written, so these
   * cases go through the real controls: a trigger that swaps itself for an
   * input, and the input's own Enter, Escape and blur.
   */
  describe('editing the description and the amount', () => {
    const trigger = (field: 'description' | 'amount') =>
      fixture.nativeElement.querySelector(
        field === 'description' ? '.description-section .inline-edit' : '.amount-section .inline-edit'
      ) as HTMLButtonElement;
    const input = (field: 'description' | 'amount') =>
      fixture.nativeElement.querySelector(`.${field}-input`) as HTMLInputElement | null;

    function render(row: CategorizedImportTransaction): void {
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
    }

    /** Typing, then the key that ends the edit. */
    function type(field: 'description' | 'amount', text: string, key = 'Enter'): void {
      const box = input(field)!;
      box.value = text;
      box.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }

    it('swaps the description for a focused input holding what it said', () => {
      render(makeRow());

      trigger('description').click();
      fixture.detectChanges();

      const box = input('description')!;
      expect(box.value).toBe('Coffee Shop');
      expect(document.activeElement)
        .withContext('the input takes the tap that opened it, so typing starts straight away')
        .toBe(box);
      expect(trigger('description')).withContext('the trigger is gone while editing').toBeNull();
    });

    it('commits a new description on Enter, by identity, and puts the text back', () => {
      const row = makeRow();
      render(row);
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      type('description', '  Kissaten Ueshima  ');
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0][0]).withContext('a new row, not the one the parent holds').not.toBe(row);
      expect(emitted[0][0].description).withContext('trimmed').toBe('Kissaten Ueshima');
      expect(row.description).withContext('the input object is untouched').toBe('Coffee Shop');
      expect(input('description')).withContext('the editor closes on commit').toBeNull();
      expect(trigger('description').textContent?.trim()).toBe('Kissaten Ueshima');
    });

    it('does not commit a second time on the blur that follows Enter', () => {
      // Enter removes the input, and the blur it takes with it arrives at the
      // same handler: without the guard the row is replaced twice, and Task
      // 5's duplicate re-check would run on a row that changed nothing.
      // replaceRow's own indexOf is the second line of defence here — the row
      // this listener still closes over is no longer in the list — so the
      // guard itself is pinned by the Escape and cancel cases below, where
      // the row is still there for a stray blur to overwrite.
      render(makeRow());
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      const box = input('description')!;
      box.value = 'Kissaten';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      box.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
    });

    it('leaves the row alone on Escape, and on the blur Escape takes with it', () => {
      const row = makeRow();
      render(row);
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      const box = input('description')!;
      box.value = 'Something else';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      // The departing input blurs into the same commit handler while the row
      // is still in the list, so nothing but the cleared state stands between
      // that blur and filing the text the reviewer just abandoned.
      box.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(input('description')).withContext('the editor closes on Escape too').toBeNull();
      expect(trigger('description').textContent?.trim()).toBe('Coffee Shop');
    });

    it('treats an emptied description as a cancel', () => {
      // A row with no description reads as nothing at all in the list; the
      // reviewer who cleared the field meant to start over, not to erase it.
      render(makeRow());
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      type('description', '   ');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(trigger('description').textContent?.trim()).toBe('Coffee Shop');
    });

    it('emits nothing when the description comes back the same', () => {
      render(makeRow());
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      type('description', 'Coffee Shop');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
    });

    it('leaves the Enter that confirms an IME composition to the composition', () => {
      // ja and tc type through an IME, where the first Enter accepts the
      // conversion: committing on it would file half of the word the
      // reviewer was writing. Same guard the saved-search label carries.
      render(makeRow());
      const emitted = emissions();

      trigger('description').click();
      fixture.detectChanges();
      const box = input('description')!;
      box.value = '喫茶';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(input('description')).withContext('still editing').not.toBeNull();
    });

    it('names the amount trigger by the figure it is showing', () => {
      render(makeRow({ amount: 538, currency: 'JPY' }));

      expect(trigger('amount').getAttribute('aria-label'))
        .toBe('import.editAmount:{"amount":"-JPY 538"}');
    });

    it('commits a typed amount and stops doubting the figure', () => {
      // An amount the reviewer typed is nobody's doubt any more — the same
      // rule the date answer follows.
      const row = makeRow({ amount: 5.5, fieldConfidence: { amount: 0.4, date: 0.3 } });
      render(row);
      expect(fixture.nativeElement.querySelector('.amount-section .verify-flag'))
        .withContext('the amount starts flagged')
        .not.toBeNull();
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '1,234.50');
      fixture.detectChanges();

      expect(emitted[0][0].amount).toBe(1234.5);
      expect(emitted[0][0]).not.toBe(row);
      expect(row.amount).withContext('the input object is untouched').toBe(5.5);
      expect(emitted[0][0].fieldConfidence)
        .withContext('only the amount\'s grade goes; the object is exactly what remains')
        .toEqual({ date: 0.3 });
      expect(fixture.nativeElement.querySelector('.amount-section .verify-flag'))
        .withContext('and the flag with it')
        .toBeNull();
    });

    it('takes the reason for the amount\'s doubt with its grade, and leaves the date\'s', () => {
      const row = makeRow({
        amount: 5.5,
        fieldConfidence: { amount: 0.5, date: 0 },
        fieldDoubt: { amount: 'itemSum', date: 'unread' },
      });
      render(row);
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '6.80');
      fixture.detectChanges();

      expect(emitted[0][0].fieldDoubt)
        .withContext('the date nobody touched keeps its reason')
        .toEqual({ date: 'unread' });
      expect(row.fieldDoubt).withContext('the input object is untouched').toEqual({ amount: 'itemSum', date: 'unread' });
    });

    it('leaves no reason at all once the amount\'s was the only one', () => {
      render(makeRow({ amount: 5.5, fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'totalDisagrees' } }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '6.80');
      fixture.detectChanges();

      expect(emitted[0][0].fieldDoubt).toBeUndefined();
    });

    it('keeps the amount and its grade when nothing usable was typed', () => {
      const row = makeRow({ amount: 5.5, fieldConfidence: { amount: 0.4 } });
      render(row);
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', 'abc');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(component.transactions[0].amount).toBe(5.5);
      expect(component.transactions[0].fieldConfidence).toEqual({ amount: 0.4 });
      expect(fixture.nativeElement.querySelector('.amount-section .verify-flag'))
        .withContext('still flagged, because nothing was answered')
        .not.toBeNull();
    });

    it('emits nothing when the amount comes back the same', () => {
      render(makeRow({ amount: 1234.5 }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '1,234.50');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
    });

    it('takes no sign from the amount field — the type toggle owns it', () => {
      const row = makeRow({ amount: 5.5, type: 'expense' });
      render(row);
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '-42');
      fixture.detectChanges();

      expect(emitted[0][0].amount).toBe(42);
      expect(emitted[0][0].type).toBe('expense');
    });

    it('leaves the amount alone on Escape, and on the blur Escape takes with it', () => {
      const row = makeRow({ amount: 5.5, fieldConfidence: { amount: 0.4 } });
      render(row);
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      const box = input('amount')!;
      box.value = '99';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      box.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(component.transactions[0].amount).toBe(5.5);
      expect(component.transactions[0].fieldConfidence)
        .withContext('an abandoned edit settles nothing, so the grade stays')
        .toEqual({ amount: 0.4 });
    });

    it('leaves the Enter that confirms an IME composition alone in the amount too', () => {
      // A reviewer who left the IME in Japanese mode composes digits through
      // it as well, and that first Enter is the one that confirms the
      // conversion — committing on it takes the field away mid-figure.
      render(makeRow({ amount: 5.5 }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      const box = input('amount')!;
      box.value = '１２３';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(input('amount')).withContext('still editing').not.toBeNull();
    });

    it('hands focus back to the trigger the editor replaced', () => {
      // Opening an editor takes focus; closing one has to give it back, or a
      // keyboard reviewer is dropped at the document root by every correction
      // and has to walk the whole wizard again to reach the next row.
      render(makeRow());

      trigger('description').click();
      fixture.detectChanges();
      type('description', 'Kissaten');
      fixture.detectChanges();
      expect(document.activeElement).withContext('after a commit').toBe(trigger('description'));

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '99', 'Escape');
      fixture.detectChanges();
      expect(document.activeElement).withContext('after a cancel').toBe(trigger('amount'));
    });

    // A held Enter's repeats go to the input the press opened, whose Enter
    // closes it and hands focus back to the trigger, and the next repeat
    // pressed the trigger: the editor opened and closed for as long as the
    // key was held.
    it('opens the editor once for an Enter held down on its trigger, and keeps it open', () => {
      render(makeRow());
      const emitted = emissions();
      const open = trigger('description');
      open.focus();

      pressKey(open, 'Enter');
      fixture.detectChanges();
      TestBed.tick();
      expect(document.activeElement).withContext('focus, in the editor the press opened').toBe(input('description'));

      for (const n of [1, 2, 3]) {
        const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
        fixture.detectChanges();
        TestBed.tick();
        expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
        expect(input('description')).withContext(`the editor, after repeat ${n}`).not.toBeNull();
      }
      expect(emitted.length).withContext('rows emitted').toBe(0);
    });

    it('holds the amount editor open and says why when the figure cannot be read', () => {
      // Closing on an unreadable figure filed the old amount and said
      // nothing: the reviewer saw the editor shut, assumed the correction
      // took, and the row went in at the number they had just retyped over.
      render(makeRow({ amount: 5.5 }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '1.234.567');
      fixture.detectChanges();

      const box = input('amount')!;
      expect(box).withContext('the editor stays open on what was typed').not.toBeNull();
      expect(box.value).withContext('and keeps it, to be corrected rather than retyped').toBe('1.234.567');
      expect(box.getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.querySelector('.amount-error')?.textContent?.trim())
        .toBe('import.amountNotANumber:{"minimum":"USD 0.01"}');
      expect(box.getAttribute('aria-describedby'))
        .withContext('the hint names the field it belongs to')
        .toBe(fixture.nativeElement.querySelector('.amount-error')?.id);
      expect(emitted.length).withContext('nothing is filed').toBe(0);
    });

    it('takes the correction that follows a refused figure', () => {
      render(makeRow({ amount: 5.5 }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '1.234.567');
      fixture.detectChanges();
      type('amount', '1234.56');
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0][0].amount).toBe(1234.56);
      expect(input('amount')).withContext('a figure it could read closes the editor').toBeNull();
      expect(fixture.nativeElement.querySelector('.amount-error')).toBeNull();
    });

    it('Escape still abandons a refused figure', () => {
      render(makeRow({ amount: 5.5 }));
      const emitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', 'abc');
      fixture.detectChanges();
      type('amount', 'abc', 'Escape');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(input('amount')).toBeNull();
      expect(fixture.nativeElement.querySelector('.amount-error')).toBeNull();
      expect(document.activeElement).withContext('and the trigger takes focus back').toBe(trigger('amount'));
    });

    it('edits one row at a time', () => {
      // The state is a map keyed by row id, so an edit opened on one row must
      // not open an input on every other card in the batch.
      component.transactions = [makeRow({ id: 'a' }), makeRow({ id: 'b', description: 'Bakery' })];
      component.categories = [];
      fixture.detectChanges();

      (fixture.nativeElement.querySelectorAll('.description-section .inline-edit')[1] as HTMLElement).click();
      fixture.detectChanges();

      const boxes = fixture.nativeElement.querySelectorAll('.description-input') as NodeListOf<HTMLInputElement>;
      expect(boxes.length).toBe(1);
      expect(boxes[0].value).toBe('Bakery');
    });

    it('shows a description of nothing but spaces as unfilled, on a box that can be pressed', () => {
      // A quoted "   " cell survives the CSV reader untrimmed, and the gate
      // counts such a row as unfilled. A truthiness test here would render
      // the spaces instead: `.description-text` is fit-content over
      // collapsed whitespace, so the trigger would be about zero-width and
      // the reviewer's only escape from the gate would be deselecting.
      render(makeRow({ description: '   ' }));

      const box = trigger('description');
      expect(box.querySelector('.placeholder')?.textContent?.trim()).toBe('import.addDescription');
      expect(box.getAttribute('aria-label'))
        .withContext('the name says what the placeholder says, not a run of spaces')
        .toBe('import.addDescription');
      expect(box.getBoundingClientRect().width).withContext('a box to press on').toBeGreaterThan(0);
    });

    it('shows an amount that is not positive as unfilled, on both the trigger and its name', () => {
      // Not only a hand-added row: a blank or unreadable CSV cell, a missing
      // total and a refund that cancels its charge all reach the card as 0,
      // with no grade for the verify flag to read. Left as a formatted zero
      // it is an ordinary card the hint's count cannot point at.
      render(makeRow({ amount: 0 }));

      const box = trigger('amount');
      expect(box.querySelector('.placeholder')?.textContent?.trim()).toBe('import.addAmount');
      expect(box.querySelector('.amount-text')).withContext('no figure stands in its place').toBeNull();
      expect(box.getAttribute('aria-label')).toBe('import.addAmount');
    });

    it('leaves a figure it could ship reading as itself', () => {
      render(makeRow({ amount: 5.5 }));

      const box = trigger('amount');
      expect(box.querySelector('.placeholder')).toBeNull();
      expect(box.querySelector('.amount-text')?.textContent?.trim()).toBe('-USD 5.5');
      expect(box.getAttribute('aria-label')).toBe('import.editAmount:{"amount":"-USD 5.5"}');
    });

    it('keeps beside the amount field the sign its button showed, - on an expense row and + on an income row', () => {
      component.transactions = [
        makeRow({ id: 'spent', type: 'expense', amount: 5.5 }),
        makeRow({ id: 'earned', type: 'income', amount: 3000, description: 'Salary' }),
      ];
      component.categories = [];
      fixture.detectChanges();

      for (const [id, sign, figure] of [['spent', '-', 'USD 5.5'], ['earned', '+', 'USD 3000']] as const) {
        const button = fixture.nativeElement.querySelector(`[data-row-id="${id}"] .amount-section .inline-edit`) as HTMLButtonElement;
        expect(button.querySelector('.amount-text')?.textContent?.trim()).withContext(`the ${id} row's button`).toBe(`${sign}${figure}`);
        button.click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector(`[data-row-id="${id}"] .amount-sign`)?.textContent?.trim())
          .withContext(`the ${id} row's field, open, keeps the sign its button showed`)
          .toBe(sign);
      }
    });

    it("reads the button's figure, its name and the open field's sign from signedAmountText, the rule the transactions list reads, on an expense and an income row", () => {
      const currency = TestBed.inject(CurrencyService);
      const format = (amount: number, code: string) => currency.formatCurrency(amount, code);
      const rows = [
        makeRow({ id: 'spent', type: 'expense', amount: 5.5 }),
        makeRow({ id: 'earned', type: 'income', amount: 3000, description: 'Salary' }),
      ];
      component.transactions = rows;
      component.categories = [];
      fixture.detectChanges();

      for (const row of rows) {
        const signed = signedAmountText(row, format);
        const sign = signed.slice(0, signed.length - format(row.amount, row.currency).length);
        const button = fixture.nativeElement.querySelector(`[data-row-id="${row.id}"] .amount-section .inline-edit`) as HTMLButtonElement;
        expect(button.querySelector('.amount-text')?.textContent?.trim()).withContext(`the ${row.id} row's button`).toBe(signed);
        expect(button.getAttribute('aria-label'))
          .withContext(`the ${row.id} row's name`)
          .toBe(`import.editAmount:${JSON.stringify({ amount: signed })}`);
        button.click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector(`[data-row-id="${row.id}"] .amount-sign`)?.textContent?.trim())
          .withContext(`the ${row.id} row's open field, the sign signedAmountText leads its figure with`)
          .toBe(sign);
      }
    });

    it('rounds a typed amount to what the currency stores', () => {
      // JPY has no fractional yen: 179.33 settles at 179, and the trigger's
      // own text — driven by the same formatAmount the editor's label uses
      // — reads the row back rounded, not the fraction that was typed.
      render(makeRow({ amount: 5.5, currency: 'JPY' }));
      const jpyEmitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '179.33');
      fixture.detectChanges();

      expect(jpyEmitted[0][0].amount).toBe(179);
      expect(trigger('amount').querySelector('.amount-text')?.textContent?.trim()).toBe('-JPY 179');

      // A row already at the whole-yen figure a typed fraction would round
      // to reads as unchanged even though what was typed is not that
      // figure: the comparison is against 179.33 rounded to 179, not
      // against 179.33 itself, so retyping a fraction the row should never
      // have held commits nothing. The old, unrounded comparison would
      // have written 179.33 back onto a row that already read as 179.
      render(makeRow({ amount: 179, currency: 'JPY' }));
      const unchangedEmitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '179.33');
      fixture.detectChanges();

      expect(unchangedEmitted.length)
        .withContext('179.33 on a row already at 179 rounds to it, and a figure compared after rounding commits nothing')
        .toBe(0);

      // A currency with three decimals keeps its own precision rather
      // than being flattened to the cent.
      render(makeRow({ amount: 5.5, currency: 'KWD' }));
      const kwdEmitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '1.2345');
      fixture.detectChanges();

      expect(kwdEmitted[0][0].amount).toBe(1.235);
    });

    it('refuses a figure that rounds to nothing, the same on a filled row and one already empty', () => {
      // 0.4 clears parseAmountInput's own >0 guard, so this is not the
      // unreadable-figure path on its face — but JPY has no fractional yen,
      // and 0.4 rounds to a real currency value's absence: 0. Filing it on
      // a filled row would overwrite a real figure with one amountIsUnfilled
      // reads as none at all; filing it on a row already at 0 would close
      // the editor having shown the reviewer nothing changed on a figure
      // they had just typed. Both are the same silent loss an unreadable
      // figure is refused for, so both take that refusal too.
      render(makeRow({ amount: 5.5, currency: 'JPY' }));
      const filledEmitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '0.4');
      fixture.detectChanges();

      const filledBox = input('amount')!;
      expect(filledBox).withContext('the editor stays open on a filled row').not.toBeNull();
      expect(filledBox.getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.querySelector('.amount-error')?.textContent?.trim())
        .toBe('import.amountNotANumber:{"minimum":"JPY 1"}');
      expect(filledEmitted.length).withContext('nothing is filed').toBe(0);
      expect(component.transactions[0].amount).withContext('the old figure stands').toBe(5.5);

      // Escape abandons the refusal (the one deliberate way out, per
      // commitAmount's own doc) so the second precondition starts from a
      // closed editor rather than continuing the first one's session.
      filledBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      render(makeRow({ amount: 0, currency: 'JPY' }));
      const emptyEmitted = emissions();

      trigger('amount').click();
      fixture.detectChanges();
      type('amount', '0.4');
      fixture.detectChanges();

      const emptyBox = input('amount')!;
      expect(emptyBox).withContext('the editor stays open on a row already at 0 too').not.toBeNull();
      expect(emptyBox.getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.querySelector('.amount-error')?.textContent?.trim())
        .toBe('import.amountNotANumber:{"minimum":"JPY 1"}');
      expect(emptyEmitted.length).withContext('nothing is filed').toBe(0);
    });
  });

  describe('an Enter that commits a field on the card', () => {
    /**
     * A field that commits on Enter: its name, what its committing Enter
     * files, what opens it, the field itself, what is typed before that
     * Enter, what an IME would be composing there, and the control focus is
     * handed back to once it closes. The split's Enter closes onto its
     * trigger only when the field is left empty: a split that goes through
     * hands focus to the new part's own field.
     */
    interface CommittingField {
      name: string;
      commits: string;
      opener: string;
      field: string;
      text: string;
      composing: string;
      landing: string;
    }

    const fields: readonly CommittingField[] = [
      {
        name: 'the description',
        commits: 'a new description',
        opener: '.description-section .inline-edit',
        field: '.description-input',
        text: 'Kissaten',
        composing: '喫茶',
        landing: '.description-section .inline-edit',
      },
      {
        name: 'the amount',
        commits: 'a new amount',
        opener: '.amount-section .inline-edit',
        field: '.amount-input',
        text: '6.80',
        composing: '7',
        landing: '.amount-section .inline-edit',
      },
      {
        name: 'the split',
        commits: 'a split left empty',
        opener: '.split-trigger',
        field: '.split-input',
        text: '',
        composing: '4',
        landing: '.split-trigger',
      },
      {
        name: 'the place name',
        commits: 'a place name',
        opener: '.location-add',
        field: '.place-input',
        text: 'Tram stop',
        composing: '駅前',
        landing: '.place-name',
      },
      { name: 'the tag', commits: 'a tag', opener: '.tag-add', field: '.tag-input', text: 'lunch', composing: '弁当', landing: '.tag-add' },
    ];

    const inCard = (selector: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="txn1"] ${selector}`) as HTMLElement | null;

    /** One fresh row, its field opened by a press on what opens it, and that field, focused. */
    function open({ opener, field }: CommittingField): HTMLInputElement {
      component.transactions = [makeRow()];
      component.categories = [];
      fixture.detectChanges();
      inCard(opener)!.click();
      fixture.detectChanges();
      TestBed.tick();
      return inCard(field) as HTMLInputElement;
    }

    /**
     * The Enter that ends the edit, as Chrome delivers it when the render
     * lands between its keydown and its keypress: pressKey's keydown goes to
     * the field, TestBed.tick() lands the hand-off, and the keypress then
     * goes to whatever holds focus, where a button presses itself unless the
     * keydown was cancelled, by pressKey's own rule.
     */
    function commitByEnter(box: HTMLInputElement, text: string): KeyboardEvent {
      box.value = text;
      const keydown = pressKey(box, 'Enter');
      fixture.detectChanges();
      TestBed.tick();
      const landed = document.activeElement;
      if (!keydown.defaultPrevented && landed instanceof HTMLButtonElement) landed.click();
      fixture.detectChanges();
      TestBed.tick();
      return keydown;
    }

    for (const editor of fields) {
      it(`cancels the Enter that commits ${editor.commits}, so its keypress does not press the trigger focus returns to and open the field again`, () => {
        const emitted = emissions();
        const box = open(editor);
        expect(document.activeElement).withContext('focus, in the field the press opened').toBe(box);

        const enter = commitByEnter(box, editor.text);

        expect(enter.defaultPrevented).withContext('the Enter that commits, cancelled').toBeTrue();
        expect(inCard(editor.field)).withContext('the field, once its Enter has been delivered whole').toBeNull();
        expect(document.activeElement)
          .withContext('focus, on the control the field handed it back to')
          .toBe(inCard(editor.landing));
        expect(emitted.length).withContext('rows emitted').toBe(editor.text ? 1 : 0);
      });
    }

    it('leaves an Enter that ends a composition to the IME in every field: not cancelled, and nothing committed', () => {
      const forms: readonly (readonly [string, KeyboardEventInit, number | null])[] = [
        ['marked isComposing', { isComposing: true }, null],
        ['sent as keyCode 229', {}, 229],
      ];
      for (const editor of fields) {
        for (const [form, init, keyCode] of forms) {
          const where = `${editor.name}, an Enter ${form}`;
          const emitted = emissions();
          const box = open(editor);
          box.value = editor.composing;
          const keydown = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
          if (keyCode !== null) Object.defineProperty(keydown, 'keyCode', { value: keyCode });
          box.dispatchEvent(keydown);
          fixture.detectChanges();
          TestBed.tick();

          expect(keydown.defaultPrevented).withContext(`${where}: cancelled`).toBeFalse();
          expect(inCard(editor.field)).withContext(`${where}: the field, still open`).toBe(box);
          expect(document.activeElement).withContext(`${where}: focus, still in the field`).toBe(box);
          expect(emitted.length).withContext(`${where}: rows emitted`).toBe(0);

          box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          fixture.detectChanges();
          TestBed.tick();
        }
      }
    });
  });

  /**
   * #430: a native `disabled` Continue eats the click, so the wizard keeps
   * the button clickable (disabledInteractive) and routes a held press here.
   * revealFirstBlocking is the one thing that has to find the row and put
   * the reviewer in it — scrolling and focus are both proven through the
   * card's own template, the reason this lives in the rendering describe
   * (ADR 0144) rather than beside the template-blanked cases above.
   */
  describe('revealFirstBlocking', () => {
    function render(rows: CategorizedImportTransaction[], attention: string[] = []): void {
      component.transactions = rows;
      component.categories = [];
      component.dateAttentionIds = new Set(attention);
      fixture.detectChanges();
    }

    const card = (id: string) => fixture.nativeElement.querySelector(`[data-row-id="${id}"]`) as HTMLElement;

    it('scrolls the first unfilled row into view and focuses its empty amount', async () => {
      const blank = makeRow({ id: 'blank', amount: 0 });
      render([makeRow({ id: 'ok' }), blank]);
      const scroll = spyOn(card('blank'), 'scrollIntoView');

      const held = component.revealFirstBlocking();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(held).toBeTrue();
      expect(scroll).toHaveBeenCalledWith(jasmine.objectContaining({ block: 'center', behavior: 'smooth' }));
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-row-id="blank"] .amount-input'));
    });

    it('focuses the description when only that is missing', async () => {
      const blank = makeRow({ id: 'blank', description: '' });
      render([blank]);
      spyOn(card('blank'), 'scrollIntoView');

      component.revealFirstBlocking();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-row-id="blank"] .description-input'));
    });

    it('reveals the first row with an unanswered date question once every row is filled', async () => {
      const asked = makeRow({ id: 'asked' });
      render([makeRow({ id: 'ok' }), asked], ['asked']);
      const scroll = spyOn(card('asked'), 'scrollIntoView');

      const held = component.revealFirstBlocking();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(held).toBeTrue();
      expect(scroll).toHaveBeenCalled();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#date-chip-asked'));
    });

    it('returns false and reveals nothing once the step is clear', () => {
      const row = makeRow({ id: 'ok' });
      render([row]);
      const scroll = spyOn(card('ok'), 'scrollIntoView');

      expect(component.revealFirstBlocking()).toBeFalse();
      expect(scroll).not.toHaveBeenCalled();
    });

    it('scrolls without animation under prefers-reduced-motion', () => {
      // Only the motion query is answered: the card's category glyph reads
      // the theme, whose service listens to the colour-scheme query.
      const matchMedia = window.matchMedia.bind(window);
      spyOn(window, 'matchMedia').and.callFake((query: string) =>
        query.includes('prefers-reduced-motion') ? ({ matches: true } as MediaQueryList) : matchMedia(query)
      );
      const blank = makeRow({ id: 'blank', amount: 0 });
      render([blank]);
      const scroll = spyOn(card('blank'), 'scrollIntoView');

      component.revealFirstBlocking();

      expect(scroll).toHaveBeenCalledWith(jasmine.objectContaining({ behavior: 'auto' }));
    });
  });

  describe('the bulk keep on the header', () => {
    const keepAll = () => fixture.nativeElement.querySelector('button.keep-dates') as HTMLButtonElement | null;
    const questionChips = () =>
      fixture.nativeElement.querySelectorAll('.extra-chip.date-check') as NodeListOf<HTMLElement>;
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };

    it('appears only with something to answer', () => {
      // Dated today on purpose: makeRow's own default is a 2024 day, so a row
      // named for today has to be given one or it is a second not-today row
      // and proves nothing about the ones that are asked.
      component.transactions = [makeRow({ id: 'old', date: yesterday() }), makeRow({ id: 'today', date: new Date() })];
      component.categories = [];
      fixture.detectChanges();
      expect(keepAll()).withContext('attention off: nothing is asked').toBeNull();

      // setInput, not an instance assignment: the component is OnPush.
      fixture.componentRef.setInput('dateAttentionIds', new Set(['old', 'today']));
      fixture.detectChanges();
      expect(keepAll()).withContext('attention on: the not-today row is asked').not.toBeNull();
      expect(component.unansweredCount())
        .withContext('and only that row — today\'s is not a question')
        .toBe(1);
      expect(keepAll()!.textContent).toContain('import.keepAllDates');
    });

    it('clicking it answers every row still asked, and the button goes with the questions', () => {
      component.transactions = [makeRow({ id: 'old', date: yesterday() }), makeRow({ id: 'assumed', dateAssumed: true })];
      component.categories = [];
      component.dateAttentionIds = new Set(['old', 'assumed']);
      fixture.detectChanges();
      expect(questionChips().length).toBe(2);
      const emitted = emissions();

      keepAll()!.click();
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0].map(t => t.dateReviewed)).toEqual([true, true]);
      expect(keepAll()).toBeNull();
      expect(questionChips().length).toBe(0);
    });

    it('hands focus to the first row\'s date button, which it has just answered', () => {
      // The button answers every question and then removes itself, so it
      // takes focus down with it unless the answer puts focus somewhere.
      component.transactions = [makeRow({ id: 'old', date: yesterday() }), makeRow({ id: 'older', date: yesterday() })];
      component.categories = [];
      component.dateAttentionIds = new Set(['old', 'older']);
      fixture.detectChanges();
      const button = keepAll()!;
      button.focus();

      button.click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#date-chip-old'));
    });

    it('falls back to the select-all checkbox when no row is left to land on', () => {
      // The header outlives the list, and focus has to have somewhere to go
      // even when there is no card under it.
      component.transactions = [];
      component.categories = [];
      fixture.detectChanges();

      component.keepAllDates();
      fixture.detectChanges();

      expect(document.activeElement)
        .toBe(fixture.nativeElement.querySelector('.header-left input[type="checkbox"]'));
    });
  });
  /**
   * A country the reader concluded without a printed address is written as
   * the row's location by the mapper, so the card has to show it and let it
   * go — through the same removal the location chip already has.
   */
  describe('a country nobody could see', () => {
    const countryChip = () =>
      fixture.nativeElement.querySelector('.extra-chip.country-chip') as HTMLElement | null;

    it('renders the receipt country as a chip, and its remove control clears both marks', () => {
      const row = makeRow({ receiptCountry: 'KR' });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
      const emitted = emissions();

      const chip = countryChip();
      expect(chip).withContext('the country the mapper would write is on the card').not.toBeNull();
      expect(chip!.querySelector('.country-name')?.textContent?.trim()).toBe('South Korea');
      expect(chip!.querySelector('mat-icon')?.textContent?.trim()).toBe('place');
      const remove = chip!.querySelector('.extra-remove') as HTMLElement;
      expect(remove.getAttribute('aria-label')).toBe('import.removeLocation:{"description":"Coffee Shop"}');

      remove.click();
      fixture.detectChanges();

      const next = emitted[0][0];
      expect(next).not.toBe(row);
      expect(next.location).toBeUndefined();
      expect(next.receiptCountry).toBeUndefined();
      expect(row.receiptCountry).withContext('the input object is untouched').toBe('KR');
      // The consequence, at the chokepoint: nothing left for locationSlot to
      // rebuild a location from.
      expect('location' in toCreateTransactionDTO(next, 'USD')).toBeFalse();
      expect(countryChip()).withContext('the chip goes with the marks').toBeNull();
    });

    it('does not render the country beside a printed address that already carries it', () => {
      component.transactions = [makeRow({ location: { name: 'Myeongdong', country: 'KR' }, receiptCountry: 'KR' })];
      component.categories = [];
      fixture.detectChanges();

      expect(countryChip()).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.extra-chip').length).withContext('the address chip alone').toBe(1);
    });
  });

  /**
   * Notes go through the real textarea: the input event ngModel listens to,
   * then the blur that files the note. The old textarea wrote straight onto
   * the @Input() object, and could not be opened on a row without a note.
   */
  describe('notes on the card', () => {
    const addButton = () => fixture.nativeElement.querySelector('.add-notes-btn') as HTMLButtonElement | null;
    const textarea = () => fixture.nativeElement.querySelector('.notes-input') as HTMLTextAreaElement | null;

    function render(row: CategorizedImportTransaction): void {
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
    }

    function type(text: string): void {
      const box = textarea()!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function leave(): void {
      textarea()!.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();
    }

    it('opens a focused, empty textarea on a row without notes', async () => {
      render(makeRow());
      expect(textarea()).withContext('nothing to edit yet').toBeNull();

      addButton()!.click();
      fixture.detectChanges();

      const box = textarea();
      expect(box).withContext('the textarea replaces the button').not.toBeNull();
      expect(box!.value).toBe('');
      expect(addButton()).toBeNull();
      // The focus hook runs in the tick the zone fires once it is empty, and
      // NgModel writes its first value through a microtask of its own — so
      // unlike the description input, the textarea is focused one microtask
      // after detectChanges returns rather than inside it.
      await fixture.whenStable();
      expect(document.activeElement)
        .withContext('the tap that opened it starts the typing, focused one microtask after detectChanges, once NgModel has written its first value')
        .toBe(box);
    });

    it('files what was typed on a new row, and leaves the input object untouched', async () => {
      const row = makeRow();
      render(row);
      const emitted = emissions();

      addButton()!.click();
      fixture.detectChanges();
      type('  two croissants  ');
      expect(emitted.length).withContext('typing alone files nothing').toBe(0);
      leave();

      expect(emitted.length).toBe(1);
      const next = emitted[0][0];
      expect(next).withContext('a new row, not the one the parent holds').not.toBe(row);
      expect(next.notes).withContext('trimmed').toBe('two croissants');
      expect('notes' in row).withContext('the input object is untouched').toBeFalse();
      expect(textarea()).withContext('the note stays open to read').not.toBeNull();
      await fixture.whenStable();
      expect(textarea()!.value).withContext('and shows what was filed').toBe('two croissants');
    });

    it('files no note at all when the text is cleared', async () => {
      const row = makeRow({ notes: 'keep the receipt' });
      render(row);
      await fixture.whenStable();
      expect(textarea()!.value).toBe('keep the receipt');
      const emitted = emissions();

      type('   ');
      leave();

      const next = emitted[0][0];
      expect(next.notes).toBeUndefined();
      expect(row.notes).withContext('the input object is untouched').toBe('keep the receipt');
      // The confirm step's own rename, then the chokepoint: an absent note is
      // no `note` key, where '' would have been a key holding nothing.
      expect('note' in toCreateTransactionDTO({ ...next, note: next.notes }, 'USD')).toBeFalse();
    });

    it('still edits a row that came with notes', async () => {
      const row = makeRow({ notes: 'a' });
      render(row);
      await fixture.whenStable();
      expect(addButton()).withContext('a row with notes opens straight into the editor').toBeNull();
      const emitted = emissions();

      type('b');
      leave();

      expect(emitted[0][0].notes).toBe('b');
      expect(row.notes).withContext('the input object is untouched').toBe('a');
    });

    it('files nothing for a blur that changed nothing', () => {
      // Leaving an untouched editor, or typing the note the row already has:
      // neither is a change, so neither replaces the row.
      render(makeRow({ notes: 'a' }));
      const emitted = emissions();

      leave();
      type('a');
      leave();

      expect(emitted.length).toBe(0);
    });

    it('closes an editor that was opened by accident and never typed into', () => {
      // Opening one is a single tap on a crowded card. Without this the tap
      // cannot be taken back: an empty box sits on that row for the rest of
      // the review, and there is nothing to press to be rid of it.
      render(makeRow());
      addButton()!.click();
      fixture.detectChanges();
      const emitted = emissions();

      leave();

      expect(emitted.length).withContext('nothing typed, nothing filed').toBe(0);
      expect(textarea()).toBeNull();
      expect(addButton()).withContext('the button comes back').not.toBeNull();
    });

    it('closes an editor whose draft was typed and then emptied again', () => {
      render(makeRow());
      addButton()!.click();
      fixture.detectChanges();

      type('   ');
      leave();

      expect(textarea()).toBeNull();
      expect(addButton()).not.toBeNull();
    });

    it('Escape drops the draft, closes the editor and hands the button its focus back', async () => {
      // The same exit the description and amount editors have: a reviewer
      // who starts a note and thinks better of it leaves nothing behind,
      // and is not dropped at the document root for changing their mind.
      render(makeRow());
      addButton()!.click();
      fixture.detectChanges();
      type('half a thought');
      const emitted = emissions();

      textarea()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(emitted.length).withContext('a cancel files nothing').toBe(0);
      expect(textarea()).toBeNull();
      expect(document.activeElement).toBe(addButton());
    });

    it('Escape on a row that came with notes puts its own note back', async () => {
      // The row's note is what the editor is showing, so there is no
      // button to go back to and nothing to close — only the draft goes.
      const row = makeRow({ notes: 'keep the receipt' });
      render(row);
      await fixture.whenStable();
      const emitted = emissions();

      type('scribble');
      textarea()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(emitted.length).toBe(0);
      expect(textarea()!.value).toBe('keep the receipt');
    });

    it('opens notes on one row at a time', () => {
      component.transactions = [makeRow({ id: 'a' }), makeRow({ id: 'b' })];
      component.categories = [];
      fixture.detectChanges();

      (fixture.nativeElement.querySelectorAll('.add-notes-btn')[1] as HTMLElement).click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.notes-input').length).toBe(1);
      expect(fixture.nativeElement.querySelector('[data-row-id="b"] .notes-input')).not.toBeNull();
    });

    it('grows with the draft as it is typed', () => {
      render(makeRow());
      addButton()!.click();
      fixture.detectChanges();
      expect(textarea()!.getAttribute('rows')).toBe('1');

      type('items\nsecond line\nthird');

      expect(textarea()!.getAttribute('rows')).toBe('3');
    });

    it('opens through the card\'s one machine: isEditing(row, "notes") while the box is open, and not once the note is filed', () => {
      const row = makeRow();
      render(row);
      expect(component.isEditing(row, 'notes')).withContext('nothing open yet').toBeFalse();

      addButton()!.click();
      fixture.detectChanges();
      expect(component.isEditing(row, 'notes')).withContext('the row\'s one slot now holds notes').toBeTrue();

      type('two croissants');
      leave();

      expect(component.isEditing(row, 'notes')).withContext('closeEdit cleared the slot on commit').toBeFalse();
    });

    it('Escape in a filed note\'s box drops the draft and leaves the row\'s open description editor alone', async () => {
      // Not cancelEdit: the row's slot holds 'description' here, not
      // 'notes', so cancelNotes must not read that slot as its own to close.
      const row = makeRow({ notes: 'a' });
      render(row);
      component.startEdit(row, 'description');
      fixture.detectChanges();
      const emitted = emissions();

      type('scribble');
      textarea()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      // NgModel writes the reverted value through its own microtask, the
      // same fall case 9 above waits out.
      await fixture.whenStable();

      expect(component.isEditing(row, 'description')).withContext('the row\'s real editor is untouched').toBeTrue();
      expect(fixture.nativeElement.querySelector('.description-input')).withContext('still on the card').not.toBeNull();
      expect(textarea()!.value).withContext('the draft alone goes').toBe('a');
      expect(emitted.length).toBe(0);
    });

    it('opening the notes editor on one row leaves another row\'s open editor alone', () => {
      // The two-row shape sidesteps depending on what a same-row startEdit
      // to 'notes' would do here: editing holds one field per row, and every
      // commit gates on editing.has(row.id), not on which field it names.
      const rowA = makeRow({ id: 'a' });
      const rowB = makeRow({ id: 'b' });
      component.transactions = [rowA, rowB];
      component.categories = [];
      fixture.detectChanges();
      component.startEdit(rowA, 'description');
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('[data-row-id="b"] .add-notes-btn') as HTMLElement).click();
      fixture.detectChanges();

      expect(component.isEditing(rowA, 'description')).withContext('row a keeps its own entry in the per-row map').toBeTrue();
      expect(fixture.nativeElement.querySelector('[data-row-id="a"] .description-input')).withContext('row a\'s editor is still on the card').not.toBeNull();
      expect(component.isEditing(rowB, 'notes')).withContext('row b opened its own entry, not row a\'s').toBeTrue();
      expect(fixture.nativeElement.querySelector('[data-row-id="b"] .notes-input')).withContext('row b\'s box is on the card too').not.toBeNull();
    });
  });

  /**
   * The duplicate verdict was decided inside the import doors, on inputs the
   * reviewer could not change; the badge now carries the overrule. The card's
   * side of it is one replaced row — the wizard reads the flag's true → false
   * off the emission — so what is pinned here is the control and the row it
   * emits.
   */
  describe('the duplicate verdict on the card', () => {
    const clearButtons = () =>
      fixture.nativeElement.querySelectorAll('.duplicate-clear') as NodeListOf<HTMLButtonElement>;
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };

    it('renders the overrule only on a flagged row, on the badge, named for what it does', () => {
      component.transactions = [
        makeRow({ id: 'flagged', isDuplicate: true, duplicateOf: 'stored-1', selected: false }),
        makeRow({ id: 'clean' }),
      ];
      component.categories = [];
      fixture.detectChanges();

      expect(clearButtons().length).toBe(1);
      const button = clearButtons()[0];
      expect(button.closest('[data-row-id]')?.getAttribute('data-row-id')).toBe('flagged');
      expect(button.closest('.duplicate-badge')).withContext('on the badge it answers').not.toBeNull();
      expect(button.getAttribute('aria-label')).toBe('import.notADuplicate:{"description":"Coffee Shop"}');
      expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe('close');
    });

    it('clicking it emits the row unflagged and selected, by a new identity', () => {
      const row = makeRow({ isDuplicate: true, duplicateOf: 'stored-1', selected: false });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
      const emitted = emissions();

      clearButtons()[0].click();
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      const next = emitted[0][0];
      expect(next).withContext('a new row, not the one the parent holds').not.toBe(row);
      expect(next.isDuplicate).toBeFalse();
      expect(next.duplicateOf).toBeUndefined();
      expect(next.selected).toBeTrue();
      expect(row.isDuplicate).withContext('the input object is untouched').toBeTrue();
      expect(row.selected).toBeFalse();
      expect(clearButtons().length).withContext('the badge goes with the verdict').toBe(0);
    });

    it('hands focus to the description trigger the badge sat above', () => {
      // The button leaves the DOM with the badge it rides on, and a focused
      // element that is removed drops focus at the document root — the same
      // fall the editors' exits guard against, answered the same way.
      component.transactions = [makeRow({ isDuplicate: true, duplicateOf: 'stored-1', selected: false })];
      component.categories = [];
      fixture.detectChanges();
      const button = clearButtons()[0];
      button.focus();
      expect(document.activeElement).withContext('the overrule has focus while it is pressed').toBe(button);

      button.click();
      fixture.detectChanges();

      expect(document.activeElement)
        .toBe(fixture.nativeElement.querySelector('[data-row-id="txn1"] .description-text'));
    });

    it('falls back to the date button when the description editor holds the row', () => {
      // The overrule is reachable while the description is being corrected,
      // and the trigger it usually hands focus to is not on the card then:
      // a selector that matches nothing leaves focus at the document root
      // just as surely as no selector at all.
      component.transactions = [makeRow({ isDuplicate: true, duplicateOf: 'stored-1', selected: false })];
      component.categories = [];
      fixture.detectChanges();
      component.startEdit(component.transactions[0], 'description');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.description-text'))
        .withContext('the trigger is gone while the editor is open')
        .toBeNull();

      clearButtons()[0].click();
      fixture.detectChanges();

      expect(document.activeElement)
        .toBe(fixture.nativeElement.querySelector('[data-row-id="txn1"] .date-chip'));
    });

    it('says what it is by sight as well as by name', () => {
      // import.recheckFailed tells the reviewer to use "Not a duplicate",
      // and this is it: an icon-only × whose name lived only in aria-label,
      // so the instruction named a control nobody could find by looking.
      component.transactions = [makeRow({ isDuplicate: true, duplicateOf: 'stored-1', selected: false })];
      component.categories = [];
      fixture.detectChanges();

      const tooltip = fixture.debugElement.query(By.css('.duplicate-clear')).injector.get(MatTooltip);
      expect(tooltip.message).toBe('import.notADuplicate:{"description":"Coffee Shop"}');
      expect(clearButtons()[0].getAttribute('aria-label'))
        .withContext('one key read with one set of params, so the two names cannot drift')
        .toBe(tooltip.message);
    });

    it('a row that comes back selected joins the date gate if its date needs an answer', () => {
      // needsDateAnswer reads `selected`: a deselected duplicate dated on
      // another day was never a question, and the overrule is what makes it
      // one.
      const row = makeRow({ id: 'old', date: yesterday(), isDuplicate: true, duplicateOf: 'stored-1', selected: false });
      component.transactions = [row];
      component.categories = [];
      component.dateAttentionIds = new Set(['old']);
      fixture.detectChanges();
      expect(component.unansweredCount()).withContext('not asked while deselected').toBe(0);
      const emitted = emissions();

      clearButtons()[0].click();
      fixture.detectChanges();

      expect(needsDateAnswer(emitted[0][0], true))
        .withContext('needsDateAnswer reads selected, so the overrule that selects the row makes its date a question')
        .toBeTrue();
      expect(component.unansweredCount()).toBe(1);
      expect(fixture.nativeElement.querySelector('.extra-chip.date-check'))
        .withContext('the question renders on the row now')
        .not.toBeNull();
    });
  });

  /**
   * The rule the keep button and the offer broke, over every tooltip on a
   * card that a screen reader reaches. The CDK describes a host by any
   * tooltip that is not its whole aria-label, so a tooltip saying one
   * sentence of its name had that sentence read twice. A tooltip on an
   * aria-hidden icon (the date, currency and type flags) is left out: its
   * button's name carries the sentence, and nothing reads the icon.
   */
  describe('a tooltip a reader reaches on the card', () => {
    for (const l of ['en', 'ja'] as const) {
      it(`says its control's whole name, so no description repeats the name, in ${l}`, async () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
        component.transactions = [
          makeRow({ id: 'assumed', dateAssumed: true }),
          makeRow({ id: 'doubted', fieldConfidence: { amount: 0.2, date: 0.2 } }),
          makeRow({
            id: 'offer',
            currencyFellBack: true,
            currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
          }),
          makeRow({ id: 'duplicate', isDuplicate: true, duplicateOf: 'stored-1', selected: false, fieldConfidence: { type: 0.3 } }),
        ];
        component.categories = [];
        component.dateAttentionIds = new Set(['doubted']);
        fixture.detectChanges();
        await settleDescriptions();

        const hosts = fixture.debugElement.queryAll(By.directive(MatTooltip));
        const reached = hosts.filter(debug => !(debug.nativeElement as Element).closest('[aria-hidden="true"]'));
        expect(hosts.length - reached.length)
          .withContext('the doubted date, the fallen-back currency and the doubted type, each on a hidden icon')
          .toBe(3);
        expect(reached.length)
          .withContext("two keeps, the doubted amount, the offer, the overrule and each card's category grade")
          .toBe(9);
        const repeated = reached
          .map(debug => {
            const host = debug.nativeElement as Element;
            return {
              row: host.closest('[data-row-id]')?.getAttribute('data-row-id'),
              tooltip: debug.injector.get(MatTooltip).message,
              name: accessibleName(host),
              description: accessibleDescription(host),
            };
          })
          .filter(read => read.tooltip !== read.name || read.description !== '');
        expect(repeated)
          .withContext("a tooltip that is not its control's whole name, or a description read after the name")
          .toEqual([]);
      });
    }
  });

  /**
   * A speech-input user says what a control shows (WCAG 2.5.3). The two
   * chips that ask show their question on the accept half, so each name
   * opens with it, then says why the row is asked, which the chip does not;
   * the tooltip stays the whole name, so nothing is read twice. The value
   * triggers beside them (the date chip, the currency chip) keep their mark
   * first and their value inside the action.
   */
  describe('a chip that asks is named first by the words it shows', () => {
    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`opens the keep and offer names with the chip's words, then its reason, in ${l}`, async () => {
        const words = catalogTranslator(l, { strict: true });
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
        const date = TestBed.inject(LocaleFormatService).formatDate(new Date('2024-01-15'));
        component.transactions = [
          makeRow({ id: 'assumed', dateAssumed: true }),
          makeRow({ id: 'old' }),
          makeRow({ id: 'doubted', fieldConfidence: { date: 0.2 } }),
          makeRow({ id: 'offer', currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' } }),
          makeRow({ id: 'session', currencySuggestion: { code: 'THB', reason: 'session' } }),
        ];
        component.categories = [];
        component.dateAttentionIds = new Set(['old', 'doubted']);
        fixture.detectChanges();
        await settleDescriptions();

        const asked = [
          ['assumed', '.date-check', words('import.dateAssumedTooltip')],
          ['old', '.date-check', words('import.dateNotTodayTooltip', { date })],
          ['doubted', '.date-check', words('import.verifyDate', { percent: 20 })],
          ['offer', '.currency-offer', words('import.currencyReasonReceipt')],
          ['session', '.currency-offer', words('import.currencyReasonSession')],
        ] as const;
        for (const [id, chip, reason] of asked) {
          const accept = fixture.nativeElement
            .querySelector(`[data-row-id="${id}"] ${chip} .extra-accept`) as HTMLElement | null;
          expect(accept).withContext(`${id}: the chip asks`).not.toBeNull();
          if (!accept) continue;
          const shown = accept.querySelector('.extra-text')?.textContent?.trim() ?? '';
          const name = accessibleName(accept);
          expect(shown).withContext(`${id}: the chip shows its question`).not.toBe('');
          expect(name.startsWith(shown)).withContext(`${id}: "${name}" opens with "${shown}"`).toBeTrue();
          expect(name).withContext(`${id}: then the reason, whole`).toBe(joinSentences(words, shown, reason));
          expect(name).withContext(`${id}: no stop after the question's mark`).not.toMatch(/[?？]\s*[.。]/);
          expect(tooltipOn(accept).message).withContext(`${id}: the tooltip is the whole name`).toBe(name);
          expect(accessibleDescription(accept)).withContext(`${id}: nothing the name read is read again`).toBe('');
        }
      });
    }
  });

  /**
   * Split, Merge and Remove each show a word beside their icon and are
   * named by the row they act on. A speech-input user says the word shown
   * (WCAG 2.5.3), so each name holds it whole, read without regard to case
   * in the reader's own locale; where in the name it stands is the
   * language's own order, since a Japanese verb ends its sentence. The
   * icon's ligature is a glyph, not a word, and Merge's ellipsis says only
   * that a menu follows, so neither is held. A row with no description is
   * named by the words its controls show, and is offered no Merge.
   */
  describe("a row action's name holds the words it shows", () => {
    const actions = ['.split-trigger', '.merge-trigger', '.remove-trigger'] as const;
    // On the Coffee Shop row: the words each shows, then its name.
    const pinned = {
      en: [['Split', 'Merge…', 'Remove'], ['Split Coffee Shop into two rows', 'Merge Coffee Shop into another row', 'Remove Coffee Shop']],
      ja: [['分割', '結合…', '削除'], ['Coffee Shopを2つの行に分割', 'Coffee Shopを別の行に結合', 'Coffee Shopを削除']],
      tc: [['分割', '合併…', '移除'], ['將「Coffee Shop」分割成兩列', '將「Coffee Shop」合併到其他列', '移除「Coffee Shop」']],
    } as const;

    /** What a control shows: its text, its icons' ligatures left out. */
    function shownText(control: Element): string {
      const copy = control.cloneNode(true) as Element;
      copy.querySelectorAll('mat-icon').forEach(icon => icon.remove());
      return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
    }

    /** The words a speech-input user says: the shown text, a trailing ellipsis folded away. */
    function spokenWords(shown: string): string {
      return shown.replace(/(?:…|\.\.\.)$/, '').trim();
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`holds Split's, Merge's and Remove's shown words in their names, on a titled row and a blank one, in ${l}`, () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
        component.transactions = [
          makeRow({ id: 'coffee', description: 'Coffee Shop', amount: 5.5 }),
          makeRow({ id: 'lunch', description: 'Lunch', amount: 12 }),
          makeRow({ id: 'blank', description: '', amount: 8 }),
        ];
        component.categories = [];
        fixture.detectChanges();

        const read = (id: string) => actions.flatMap(selector => {
          const control = fixture.nativeElement.querySelector(`[data-row-id="${id}"] ${selector}`) as HTMLElement | null;
          if (id === 'blank' && selector === '.merge-trigger') {
            expect(control).withContext('Merge on the blank row').toBeNull();
            return [];
          }
          expect(control).withContext(`${selector} on the ${id} row`).not.toBeNull();
          if (!control) return [];
          const shown = shownText(control);
          const name = accessibleName(control);
          expect(holdsShownWords(name, spokenWords(shown), l))
            .withContext(`${selector} on the ${id} row: "${name}" holds "${spokenWords(shown)}" whole`)
            .toBeTrue();
          return [{ shown, name }];
        });

        const coffee = read('coffee');
        const lunch = read('lunch');
        read('blank');
        coffee.forEach(({ name }, i) =>
          expect(name).withContext(`${actions[i]} reads the two titled rows apart`).not.toBe(lunch[i]?.name));
        expect([coffee.map(({ shown }) => shown), coffee.map(({ name }) => name)])
          .withContext('pinned: the words shown, then the names')
          .toEqual([[...pinned[l][0]], [...pinned[l][1]]]);
      });
    }
  });

  describe('a name built in TypeScript holds the words its control shows', () => {
    /** Renders `rows` through `l`'s own catalog, its dates and countries in `l`'s conventions. */
    function renderIn(l: SupportedLocale, rows: CategorizedImportTransaction[]): void {
      const translation = TestBed.inject(TranslationService);
      spyOn(translation, 't').and.callFake(catalogTranslator(l));
      Object.assign(translation, { getIntlLocale: () => INTL_LOCALES[l] });
      component.transactions = rows;
      component.categories = [];
      fixture.detectChanges();
    }

    /** The name of the control `selector` finds on the `id` row, and the runs of words it shows. */
    function read(id: string, selector: string): { name: string; runs: string[] } {
      const control = fixture.nativeElement.querySelector(`[data-row-id="${id}"] ${selector}`) as HTMLElement | null;
      expect(control).withContext(`${selector} renders on the ${id} row`).not.toBeNull();
      return control ? { name: accessibleName(control), runs: shownRuns(control) } : { name: '', runs: [] };
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the amount button by the signed figure it shows, on an expense row and an income row, and an unfilled one by its placeholder, in ${l}`, () => {
        const words = catalogTranslator(l, { strict: true });
        renderIn(l, [
          makeRow({ id: 'spent', type: 'expense', amount: 5.5 }),
          makeRow({ id: 'earned', type: 'income', amount: 3000, description: 'Salary' }),
          makeRow({ id: 'unfilled', amount: 0 }),
        ]);

        const shows = [
          ['spent', '-USD 5.5', words('import.editAmount', { amount: '-USD 5.5' })],
          ['earned', '+USD 3000', words('import.editAmount', { amount: '+USD 3000' })],
          ['unfilled', words('import.addAmount'), words('import.addAmount')],
        ] as const;
        for (const [id, shown, named] of shows) {
          const { name, runs } = read(id, '.amount-section .inline-edit');
          expect(runs).withContext(`the ${id} row's amount button shows one run, its sign before its figure`).toEqual([shown]);
          expect(holdsShownWords(name, shown, l)).withContext(`the ${id} row: "${name}" holds "${shown}" whole`).toBeTrue();
          expect(name).withContext(`the ${id} row: the catalog's words round what the button shows`).toBe(named);
        }
      });

      it(`names the description button by the description it shows, and an unfilled one by its placeholder, in ${l}`, () => {
        const words = catalogTranslator(l, { strict: true });
        renderIn(l, [makeRow({ id: 'titled' }), makeRow({ id: 'unfilled', description: '' })]);

        for (const [id, shown] of [['titled', 'Coffee Shop'], ['unfilled', words('import.addDescription')]] as const) {
          const { name, runs } = read(id, '.description-section .inline-edit');
          expect(runs).withContext(`the ${id} row's description button shows one run`).toEqual([shown]);
          expect(holdsShownWords(name, shown, l)).withContext(`the ${id} row: "${name}" holds "${shown}" whole`).toBeTrue();
        }
      });

      it(`names the date button by the date it shows, its calendar, check or flag glyph no words, on a plain, a reviewed and a doubted row, in ${l}`, () => {
        renderIn(l, [
          makeRow({ id: 'plain' }),
          makeRow({ id: 'reviewed', dateReviewed: true }),
          makeRow({ id: 'doubted', fieldConfidence: { date: 0.2 } }),
        ]);
        const date = new Intl.DateTimeFormat(INTL_LOCALES[l], { year: 'numeric', month: 'short', day: 'numeric' })
          .format(new Date('2024-01-15'));

        for (const id of ['plain', 'reviewed', 'doubted']) {
          const { name, runs } = read(id, '.date-chip');
          expect(runs).withContext(`the ${id} row's date button shows one run, the date in ${l}'s own conventions`).toEqual([date]);
          expect(holdsShownWords(name, date, l)).withContext(`the ${id} row: "${name}" holds "${date}" whole`).toBeTrue();
        }
      });

      it(`names the currency button by the code it shows, its caret and flag glyphs no words, on a plain and a fallen-back row, in ${l}`, () => {
        renderIn(l, [makeRow({ id: 'plain' }), makeRow({ id: 'fell-back', currencyFellBack: true })]);

        for (const id of ['plain', 'fell-back']) {
          const { name, runs } = read(id, '.currency-chip');
          expect(runs).withContext(`the ${id} row's currency button shows one run, its code`).toEqual(['USD']);
          expect(holdsShownWords(name, 'USD', l)).withContext(`the ${id} row: "${name}" holds "USD" whole`).toBeTrue();
        }
      });

      it(`names the type toggle by the type it shows, its trend or flag glyph no words, on an expense, an income and a doubted row, in ${l}`, () => {
        const words = catalogTranslator(l, { strict: true });
        renderIn(l, [
          makeRow({ id: 'spent' }),
          makeRow({ id: 'earned', type: 'income', description: 'Salary' }),
          makeRow({ id: 'doubted', fieldConfidence: { type: 0.3 } }),
        ]);

        const shows = [['spent', words('common.expense')], ['earned', words('common.income')], ['doubted', words('common.expense')]] as const;
        for (const [id, shown] of shows) {
          const { name, runs } = read(id, '.type-toggle');
          expect(runs).withContext(`the ${id} row's type toggle shows one run, its type`).toEqual([shown]);
          expect(holdsShownWords(name, shown, l)).withContext(`the ${id} row: "${name}" holds "${shown}" whole`).toBeTrue();
          expect(name.endsWith(shown))
            .withContext(`the ${id} row: "${name}" ends with "${shown}", which the flag's sentence before it, naming both types, cannot stand in for`)
            .toBeTrue();
        }
      });

      it(`names the place button by the place it shows, and on a row with a country alone it shows no words, only its edit glyph, so it holds none, in ${l}`, () => {
        renderIn(l, [
          makeRow({ id: 'placed', location: { name: 'Myeongdong', country: 'KR' } }),
          makeRow({ id: 'country-only', location: { country: 'KR' } }),
        ]);

        const placed = read('placed', '.place-name');
        expect(placed.runs).withContext("the placed row's place button shows one run, the place").toEqual(['Myeongdong']);
        expect(holdsShownWords(placed.name, 'Myeongdong', l))
          .withContext(`the placed row: "${placed.name}" holds "Myeongdong" whole`)
          .toBeTrue();
        const unnamed = read('country-only', '.place-name');
        expect(unnamed.runs).withContext('a row with a country alone: the place button shows its edit glyph and no words').toEqual([]);
        expect(unnamed.name).withContext('a row with a country alone: the place button still has a name').not.toBe('');
      });

      it(`names the country button by the country it shows, and on a row with a place alone it shows no words, only its globe glyph, so it holds none, in ${l}`, () => {
        renderIn(l, [
          makeRow({ id: 'placed', location: { name: 'Myeongdong', country: 'KR' } }),
          makeRow({ id: 'place-only', location: { name: 'Myeongdong' } }),
        ]);
        const country = new Intl.DisplayNames([INTL_LOCALES[l]], { type: 'region' }).of('KR') ?? '';

        const placed = read('placed', '.extra-country');
        expect(placed.runs).withContext(`the placed row's country button shows one run, the country in ${l}`).toEqual([country]);
        expect(holdsShownWords(placed.name, country, l))
          .withContext(`the placed row: "${placed.name}" holds "${country}" whole`)
          .toBeTrue();
        const unset = read('place-only', '.extra-country');
        expect(unset.runs).withContext('a row with a place alone: the country button shows its globe glyph and no words').toEqual([]);
        expect(unset.name).withContext('a row with a place alone: the country button still has a name').not.toBe('');
      });
    }
  });

  /**
   * Every one of these is stamped once per card, so a name that is only what
   * the control does — "Notes", "Remove suggested location" — reads the same
   * on every card, and a list of them says nothing about which row each one
   * changes. Each names its row the way the row's checkbox does: by its
   * description, or the stand-in for a row that has none. Two rows are open
   * at once, because the editing state is kept per row.
   */
  describe('every field and button on a card names its row', () => {
    const carries = {
      isDuplicate: true,
      duplicateOf: 'stored-1',
      location: { name: 'Myeongdong', country: 'KR' },
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' as const },
      notes: 'two lattes',
    };
    const rows: readonly (readonly [id: string, description: string, named: string])[] = [
      ['titled', 'Coffee Shop', 'Coffee Shop'],
      ['blank', '', 'import.untitledRow'],
    ];
    const card = (id: string) => fixture.nativeElement.querySelector(`[data-row-id="${id}"]`) as HTMLElement | null;
    const nameOf = (id: string, selector: string) => {
      const control = card(id)?.querySelector(selector);
      expect(control).withContext(`${selector} renders on the ${id} row`).not.toBeNull();
      return control ? accessibleName(control) : '';
    };
    const label = (key: string, description: string) => `${key}:${JSON.stringify({ description })}`;

    function render(): void {
      component.transactions = rows.map(([id, description]) => makeRow({ id, description, ...carries }));
      component.categories = [];
      fixture.detectChanges();
    }

    it('names the overrule, the location\'s remove, the currency dismiss and the notes by the row', () => {
      render();
      for (const [id, , named] of rows) {
        expect(nameOf(id, '.duplicate-clear')).withContext(`the overrule on the ${id} row`)
          .toBe(label('import.notADuplicate', named));
        expect(nameOf(id, '.extra-country ~ .extra-remove')).withContext(`the location's remove on the ${id} row`)
          .toBe(label('import.removeLocation', named));
        expect(nameOf(id, '.currency-offer .extra-remove')).withContext(`the currency dismiss on the ${id} row`)
          .toBe(label('import.dismissCurrencySuggestion', named));
        expect(nameOf(id, '.notes-input')).withContext(`the notes on the ${id} row`)
          .toBe(label('import.notesLabel', named));
      }
    });

    it('names each field by the row as it opens, on two rows open at once', () => {
      render();
      const fields = [
        ['description', 'import.descriptionFieldLabel'],
        ['amount', 'import.amountFieldLabel'],
        ['split', 'import.splitAmountLabel'],
        ['place', 'import.placeName'],
        ['tag', 'import.newTagLabel'],
      ] as const;
      for (const [field, key] of fields) {
        for (const row of component.transactions) component.startEdit(row, field);
        fixture.detectChanges();
        for (const [id, , named] of rows) {
          expect(nameOf(id, '.inline-input')).withContext(`the ${field} field on the ${id} row`).toBe(label(key, named));
        }
      }
    });

    // tc quotes a description in 「」 in each of these names, and the stand-in
    // would read, in quotes, as the row's name: a row with no description is
    // named by the stand-in bare. The translator is swapped before the first
    // render, since the pipe memoizes on its key and params.
    describe('in tc', () => {
      for (const blank of ['', '   ']) {
        it(`names a row whose description is ${JSON.stringify(blank)} by the stand-in, unquoted, and a titled row in quotes`, () => {
          const words = catalogTranslator('tc', { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('tc'));
          component.transactions = [
            makeRow({ id: 'titled', description: 'Coffee Shop', ...carries }),
            makeRow({ id: 'blank', description: blank, ...carries }),
          ];
          component.categories = [];
          fixture.detectChanges();
          const read = (id: string) => {
            const names = ['.duplicate-clear', '.extra-country ~ .extra-remove', '.currency-offer .extra-remove', '.notes-input']
              .map(selector => nameOf(id, selector));
            for (const field of ['description', 'amount', 'split', 'place', 'tag'] as const) {
              component.startEdit(component.transactions.find(row => row.id === id)!, field);
              fixture.detectChanges();
              names.push(nameOf(id, '.inline-input'));
            }
            return names;
          };
          const tooltip = (id: string) =>
            fixture.debugElement.query(By.css(`[data-row-id="${id}"] .duplicate-clear`)).injector.get(MatTooltip).message;
          const stand = words('import.untitledRow');

          expect(read('titled')).withContext('a titled row keeps its quotes (pin)').toEqual([
            '不是重複項目 — 匯入「Coffee Shop」',
            '從「Coffee Shop」移除建議的地點',
            '關閉「Coffee Shop」的貨幣建議',
            '「Coffee Shop」的備註',
            '「Coffee Shop」的說明',
            '「Coffee Shop」的金額',
            '要從「Coffee Shop」分出的金額',
            '「Coffee Shop」的地點名稱',
            '「Coffee Shop」的新標籤',
          ]);
          const names = read('blank');
          expect(names.filter(name => !name.includes(stand))).withContext('each names it by the stand-in').toEqual([]);
          expect(names.filter(name => QUOTATION_MARKS.test(name))).withContext('a quotation mark round the stand-in')
            .toEqual([]);
          expect(tooltip('blank')).withContext("the overrule's tooltip, which a sighted reader sees, is its name")
            .toBe(names[0]);
        });
      }
    });

    /**
     * Add location, Add tag and Notes show words of their own, so each name
     * names its row beside those words and holds them whole: a voice user
     * says what the button shows (WCAG 2.5.3), and the name is read without
     * regard to case in the reader's own locale. They render on a row with no
     * location, no tag being typed and no notes, and two such rows read apart.
     */
    describe('the add buttons keep the words they show', () => {
      const adds = [
        ['.location-add', 'import.addLocation', 'import.addLocationTo'],
        ['.tag-add', 'import.addTag', 'import.addTagTo'],
        ['.add-notes-btn', 'import.notes', 'import.notesLabel'],
      ] as const;
      const pinned = {
        en: ['Add location to Coffee Shop', 'Add tag to Coffee Shop', 'Notes for Coffee Shop'],
        ja: ['Coffee Shopに場所を追加', 'Coffee Shopにタグを追加', 'Coffee Shopのメモ'],
        tc: ['為「Coffee Shop」新增地點', '為「Coffee Shop」新增標籤', '「Coffee Shop」的備註'],
      } as const;

      for (const l of ['en', 'ja', 'tc'] as const) {
        it(`name their row and hold their shown words, on two rows, in ${l}`, () => {
          const words = catalogTranslator(l, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
          component.transactions = rows.map(([id, description]) => makeRow({ id, description }));
          component.categories = [];
          fixture.detectChanges();

          const item = { titled: words('common.quotedName', { name: 'Coffee Shop' }), blank: words('import.untitledRow') };
          const read = (id: 'titled' | 'blank') => adds.map(([selector, shownKey]) => {
            const name = nameOf(id, selector);
            const shown = card(id)?.querySelector(`${selector} span`)?.textContent?.trim() ?? '';
            expect(shown).withContext(`${selector} on the ${id} row shows its words`).toBe(words(shownKey));
            expect(name).withContext(`${selector} on the ${id} row names it`).toContain(item[id]);
            expect(holdsShownWords(name, shown, l)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
            return name;
          });
          const titled = read('titled');
          const blank = read('blank');

          adds.forEach(([selector], i) =>
            expect(titled[i]).withContext(`${selector} reads the two rows apart`).not.toBe(blank[i]));
          expect(blank.filter(name => QUOTATION_MARKS.test(name))).withContext('a quotation mark round the stand-in')
            .toEqual([]);
          expect(titled).withContext('pinned').toEqual([...pinned[l]]);
          expect(titled).toEqual(adds.map(([, , key]) => words(key, { description: item.titled })));
          expect(blank).toEqual(adds.map(([, , key]) => words(key, { description: item.blank })));
        });
      }
    });
  });

  describe('adding a tag from the account\'s own vocabulary', () => {
    const addTrigger = (id = 'txn1') =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .tag-add`) as HTMLButtonElement | null;
    const box = (id = 'txn1') =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .tag-input`) as HTMLInputElement | null;

    function render(rows: CategorizedImportTransaction[], vocabulary: readonly string[] = []): void {
      component.transactions = rows;
      component.categories = [];
      component.tagVocabulary = vocabulary;
      fixture.detectChanges();
    }

    /** Typing, then the key that ends the edit. */
    function type(text: string, key = 'Enter', init: KeyboardEventInit = {}): void {
      const input = box()!;
      input.value = text;
      input.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
      fixture.detectChanges();
    }

    it('offers what the account already files by, through one native list', () => {
      render([makeRow()], ['coffee', 'work']);

      const list = fixture.nativeElement.querySelector('datalist') as HTMLDataListElement;
      expect(Array.from(list.options).map(option => option.value)).toEqual(['coffee', 'work']);
      expect(fixture.nativeElement.querySelectorAll('datalist').length)
        .withContext('one list for the card, not one per row')
        .toBe(1);
    });

    it('gives each card a list of its own, so two on a page cannot share one', () => {
      render([makeRow()], ['coffee']);
      const other = TestBed.createComponent(TransactionPreviewTableComponent);
      other.componentInstance.transactions = [makeRow()];
      other.componentInstance.categories = [];
      other.componentInstance.tagVocabulary = ['work'];
      other.detectChanges();

      const listId = (root: HTMLElement) => (root.querySelector('datalist') as HTMLElement).id;
      try {
        expect(listId(fixture.nativeElement)).not.toBe(listId(other.nativeElement));
      } finally {
        other.destroy();
      }
    });

    it('opens a focused input pointed at that list', () => {
      render([makeRow()], ['coffee']);

      addTrigger()!.click();
      fixture.detectChanges();

      const input = box()!;
      expect(input.getAttribute('list')).toBe(component.vocabularyListId);
      expect(document.activeElement)
        .withContext('the tap that opened it starts the typing')
        .toBe(input);
      expect(addTrigger()).withContext('the trigger is gone while editing').toBeNull();
    });

    it('files one tag on Enter, spelled the one way, on a new row', () => {
      const row = makeRow({ tags: ['coffee'] });
      render([row]);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      type('Lunch ');

      expect(emitted.length).toBe(1);
      expect(emitted[0][0]).withContext('a new row, not the one the parent holds').not.toBe(row);
      expect(emitted[0][0].tags).toEqual(['coffee', 'lunch']);
      expect(row.tags).withContext('the input object is untouched').toEqual(['coffee']);
      expect(box()).withContext('the editor closes on commit').toBeNull();
    });

    it('files nothing for a tag the row already carries', () => {
      // Normalized on the way in, so the same tag in another case is the
      // same tag — a second chip saying `coffee` is not an edit.
      render([makeRow({ tags: ['coffee'] })]);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      type('Coffee');

      expect(emitted.length).toBe(0);
      expect(box()).withContext('the editor still closes').toBeNull();
    });

    it('files nothing for a tag the row arrived carrying in another case', () => {
      // A JSON backup restores its tags verbatim, so a row can hold `Coffee`
      // while the vocabulary — normalized — offers `coffee`. Comparing the
      // typed tag against the raw list files both, and the mapper passes
      // tags straight through: two chips of one tag on the stored row.
      render([makeRow({ tags: ['Coffee'] })], ['coffee']);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      type('coffee');

      expect(emitted.length).toBe(0);
      expect(box()).withContext('the editor still closes').toBeNull();
    });

    it('files nothing on Escape, or on a commit with nothing in the field', () => {
      render([makeRow()]);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      type('lunch', 'Escape');
      expect(emitted.length).withContext('a cancel files nothing').toBe(0);
      expect(box()).toBeNull();

      addTrigger()!.click();
      fixture.detectChanges();
      type('   ');
      expect(emitted.length).withContext('an emptied field is a reviewer starting over').toBe(0);
      expect(box()).toBeNull();
    });

    it('files one tag for the Enter and the blur it is followed by', () => {
      // Both handlers reach the same commit, and the second one runs while
      // the input is still on the card: without the guard the row would take
      // the tag twice and the second emission would be a no-op edit.
      render([makeRow()]);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      const input = box()!;
      input.value = 'lunch';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      input.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0][0].tags).toEqual(['lunch']);
    });

    it('ignores the Enter that confirms an IME conversion', () => {
      // ja and tc type through an IME, where the first Enter confirms the
      // conversion rather than finishing the tag.
      render([makeRow()]);
      const emitted = emissions();

      addTrigger()!.click();
      fixture.detectChanges();
      type('弁当', 'Enter', { isComposing: true });

      expect(emitted.length).toBe(0);
      expect(box()).withContext('still editing').not.toBeNull();
    });

    it('hands focus back to the trigger the input replaced', () => {
      // A keyboard reviewer adding a tag to each of twenty rows is dropped at
      // the document root by every one of them otherwise.
      render([makeRow()]);

      addTrigger()!.click();
      fixture.detectChanges();
      type('lunch');

      expect(document.activeElement).toBe(addTrigger());
    });

    it('hands focus to the add-tag trigger when a tag is removed', () => {
      // The chip's own remove button leaves with the chip; the add trigger
      // is what stands in its place.
      render([makeRow({ tags: ['coffee'] })]);

      (fixture.nativeElement.querySelector('.tag-chip .extra-remove') as HTMLElement).click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(addTrigger());
    });
  });

  /**
   * 0068 gave the card a country it could render; this is the reviewer
   * answering it. The place name is typed like a description, the country
   * picked off the same list the transaction filter offers — and a country
   * chosen by hand has to clear `receiptCountry`, or the mapper's
   * `?? row.receiptCountry` fallback rebuilds the one that was replaced.
   */
  describe('editing the location and its country', () => {
    const chip = () => fixture.nativeElement.querySelector('.extra-chip') as HTMLElement | null;
    const nameTrigger = () => fixture.nativeElement.querySelector('.place-name') as HTMLButtonElement | null;
    const nameInput = () => fixture.nativeElement.querySelector('.place-input') as HTMLInputElement | null;
    const countryButton = () => fixture.nativeElement.querySelector('.extra-country') as HTMLButtonElement | null;
    const addTrigger = () => fixture.nativeElement.querySelector('.location-add') as HTMLButtonElement | null;

    function render(row: CategorizedImportTransaction): void {
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
    }

    /** Typing into the open name editor, then the key that ends the edit. */
    function type(text: string, key = 'Enter'): void {
      const input = nameInput()!;
      input.value = text;
      input.dispatchEvent(new KeyboardEvent('keydown', { key }));
      fixture.detectChanges();
    }

    /** The lazy menu's items, which do not exist until it is opened. */
    function openCountryMenu(): HTMLElement[] {
      countryButton()!.click();
      fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'));
    }

    it('names the place on its own trigger, and opens a focused field holding it', () => {
      render(makeRow({ location: { name: 'Myeongdong', country: 'KR' } }));

      expect(nameTrigger()!.getAttribute('aria-label'))
        .toBe('import.editPlaceName:{"name":"Myeongdong"}');

      nameTrigger()!.click();
      fixture.detectChanges();

      const input = nameInput()!;
      expect(input.value).withContext('the editor starts from what is there').toBe('Myeongdong');
      expect(document.activeElement)
        .withContext('the tap that opened it starts the typing')
        .toBe(input);
    });

    it('files a corrected name and leaves the country where it was', () => {
      const row = makeRow({ location: { name: 'Myeongdong', country: 'KR' } });
      render(row);
      const emitted = emissions();

      nameTrigger()!.click();
      fixture.detectChanges();
      type('  Insadong  ');

      expect(emitted.length).toBe(1);
      expect(emitted[0][0]).withContext('a new row, not the one the parent holds').not.toBe(row);
      expect(emitted[0][0].location).toEqual({ name: 'Insadong', country: 'KR' });
      expect(row.location)
        .withContext('the input object is untouched')
        .toEqual({ name: 'Myeongdong', country: 'KR' });
    });

    it('keeps the country when the name is emptied, and the chip with it', () => {
      // The country is a separate fact the reviewer did not withdraw —
      // dropping it here would be the removal button's job, not this one's.
      render(makeRow({ location: { name: 'Myeongdong', country: 'KR' } }));
      const emitted = emissions();

      nameTrigger()!.click();
      fixture.detectChanges();
      type('   ');

      expect(emitted[0][0].location).toEqual({ country: 'KR' });
      expect(chip()).withContext('a country with no name is still a chip').not.toBeNull();
      expect(chip()!.classList).toContain('country-chip');
    });

    it('keeps a coordinate the row arrived with when the name is emptied', () => {
      // The receipt door attaches no coordinate, but it is not the only door:
      // a restored backup's row is rebuilt through locationSlotFrom, which
      // carries the location whole. The name is the one fact this edit
      // withdraws.
      render(makeRow({ location: { name: 'Myeongdong', lat: 37.56, lng: 126.98, country: 'KR' } }));
      const emitted = emissions();

      nameTrigger()!.click();
      fixture.detectChanges();
      type('   ');

      expect(emitted[0][0].location).toEqual({ lat: 37.56, lng: 126.98, country: 'KR' });
    });

    it('drops the location when the name is emptied and there is no country under it', () => {
      render(makeRow({ location: { name: 'Myeongdong' } }));
      const emitted = emissions();

      nameTrigger()!.click();
      fixture.detectChanges();
      type('   ');

      expect(emitted[0][0].location).toBeUndefined();
      expect(chip()).withContext('nothing left to render').toBeNull();
    });

    it('hands focus to the add trigger when the commit takes the chip away', () => {
      // The keyboard path through the case above: the trigger the editor
      // replaced leaves the card with the chip, and a focus call that finds
      // nothing drops the reviewer at the document root.
      render(makeRow({ location: { name: 'Myeongdong' } }));

      nameTrigger()!.click();
      fixture.detectChanges();
      type('   ');

      expect(addTrigger()).withContext('what stands where the chip stood').not.toBeNull();
      expect(document.activeElement).toBe(addTrigger());
    });

    it('hands focus back to the trigger the field replaced', () => {
      // A keyboard reviewer walking down the batch is dropped at the document
      // root by every correction otherwise.
      render(makeRow({ location: { name: 'Myeongdong' } }));

      nameTrigger()!.click();
      fixture.detectChanges();
      type('Insadong');

      expect(document.activeElement).toBe(nameTrigger());
    });

    it('names the country on its own button and lists the rest under it', () => {
      render(makeRow({ location: { name: 'Shibuya', country: 'JP' } }));

      expect(countryButton()!.textContent?.trim()).toBe('Japan');
      expect(countryButton()!.getAttribute('aria-label')).toBe('import.changeCountry:{"country":"Japan"}');

      const items = openCountryMenu();
      expect(items[0].textContent?.trim())
        .withContext('the way out leads the list')
        .toBe('import.noCountry');
      expect(items.length).withContext('the bundled table, plus the way out').toBe(80);
      expect(items.filter(item => item.classList.contains('current')).length).toBe(1);
      expect(items.find(item => item.classList.contains('current'))?.textContent?.trim()).toBe('Japan');
    });

    it('offers no way out when there is no country to withdraw', () => {
      render(makeRow({ location: { name: 'Shibuya' } }));

      expect(countryButton()!.getAttribute('aria-label')).toBe('import.setCountry');
      expect(countryButton()!.querySelector('mat-icon')?.textContent?.trim()).toBe('public');
      expect(openCountryMenu()[0].textContent?.trim()).not.toBe('import.noCountry');
    });

    it('files a hand-picked country on a row that only had a name', () => {
      render(makeRow({ location: { name: 'Shibuya' } }));
      const emitted = emissions();

      openCountryMenu().find(item => item.textContent?.trim() === 'South Korea')!.click();
      fixture.detectChanges();

      expect(emitted[0][0].location).toEqual({ name: 'Shibuya', country: 'KR' });
      expect(emitted[0][0].receiptCountry).toBeUndefined();
    });

    it('replaces a concluded country with the picked one, and drops the conclusion', () => {
      // The hand is the evidence now. Leaving the mark behind would let the
      // DTO's `?? row.receiptCountry` rebuild the country just overruled the
      // moment the location is cleared again.
      const row = makeRow({ receiptCountry: 'KR' });
      render(row);
      const emitted = emissions();

      openCountryMenu().find(item => item.textContent?.trim() === 'Japan')!.click();
      fixture.detectChanges();

      const next = emitted[0][0];
      expect(next.location).toEqual({ country: 'JP' });
      expect(next.receiptCountry).toBeUndefined();
      expect(row.receiptCountry).withContext('the input object is untouched').toBe('KR');
      expect(toCreateTransactionDTO(next, 'USD').location).toEqual({ country: 'JP' });
    });

    it('withdraws the country and keeps the name', () => {
      render(makeRow({ location: { name: 'Shibuya', country: 'JP' } }));
      const emitted = emissions();

      openCountryMenu()[0].click();
      fixture.detectChanges();

      const next = emitted[0][0];
      expect(next.location?.name).toBe('Shibuya');
      expect(next.location?.country).toBeUndefined();
      expect(chip()).withContext('the place is still on the card').not.toBeNull();
    });

    it('withdraws a concluded country outright, leaving nothing to rebuild it from', () => {
      render(makeRow({ receiptCountry: 'KR' }));
      const emitted = emissions();

      openCountryMenu()[0].click();
      fixture.detectChanges();

      const next = emitted[0][0];
      expect(next.location).toBeUndefined();
      expect(next.receiptCountry).toBeUndefined();
      expect('location' in toCreateTransactionDTO(next, 'USD')).toBeFalse();
      expect(chip()).withContext('the chip goes with the marks').toBeNull();
    });

    it('hands focus to the add trigger when the withdrawal takes the chip away', () => {
      // The country button goes with the chip, so the selector focus was
      // aimed at is no longer on the card; without the fallback the reviewer
      // is left at the document root.
      render(makeRow({ receiptCountry: 'KR' }));

      openCountryMenu()[0].click();
      fixture.detectChanges();

      expect(addTrigger()).withContext('what stands where the chip stood').not.toBeNull();
      expect(document.activeElement).toBe(addTrigger());
    });

    it('hands focus to the add trigger when the removal takes the chip away', () => {
      // The remove button goes with the whole chip, the same drop as the
      // withdrawal above.
      render(makeRow({ location: { name: 'Myeongdong' } }));

      (chip()!.querySelector('.extra-remove') as HTMLElement).click();
      fixture.detectChanges();

      expect(addTrigger()).withContext('what stands where the chip stood').not.toBeNull();
      expect(document.activeElement).toBe(addTrigger());
    });

    it('withdraws a country-only location the same way, chip and focus alike', () => {
      // The withdrawal keeps the location only when a name is under it, so a
      // location that was never more than a country loses its chip exactly as
      // the concluded mark does — and the country button with it.
      render(makeRow({ location: { country: 'KR' } }));
      const emitted = emissions();

      openCountryMenu()[0].click();
      fixture.detectChanges();

      expect(emitted[0][0].location).toBeUndefined();
      expect(chip()).toBeNull();
      expect(document.activeElement).toBe(addTrigger());
    });

    it('offers the same editor on a row the source said nothing about', () => {
      render(makeRow());

      expect(chip()).withContext('nothing to show yet').toBeNull();
      expect(addTrigger()).not.toBeNull();

      addTrigger()!.click();
      fixture.detectChanges();
      const emitted = emissions();
      type('Shibuya');

      expect(emitted[0][0].location).toEqual({ name: 'Shibuya' });
      expect(addTrigger()).withContext('the trigger gives way to the chip').toBeNull();
    });

    it('carries no add trigger on a row that already has a location', () => {
      render(makeRow({ location: { country: 'KR' } }));

      expect(addTrigger()).toBeNull();
    });
  });

  /**
   * The reader that ran out of room leaves items off the end of the list, and
   * the notice above tells the reviewer to add them. This is the control that
   * lets them. It sits under the whole list rather than in a row: it adds a
   * row, it does not edit one.
   */
  describe('adding a row by hand', () => {
    const addButton = () => fixture.nativeElement.querySelector('.add-row') as HTMLButtonElement | null;
    const descriptionInput = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .description-input`) as HTMLInputElement | null;
    const placeholder = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .description-text .placeholder`) as HTMLElement | null;

    function render(rows: CategorizedImportTransaction[], defaultCurrency = 'USD'): void {
      component.transactions = rows;
      component.categories = [];
      component.defaultCurrency = defaultCurrency;
      fixture.detectChanges();
    }

    /** The parent, which is what puts the emitted array back on the card. */
    function bindParent(): void {
      component.transactionsUpdated.subscribe(rows => (component.transactions = rows));
    }

    function selections(): Set<string>[] {
      const emitted: Set<string>[] = [];
      component.selectionChanged.subscribe(ids => emitted.push(ids));
      return emitted;
    }

    it('appends a blank row dated and denominated like the one above it', () => {
      const previous = makeRow({ currency: 'KRW', date: new Date(2026, 5, 14, 9, 0) });
      const given = [previous];
      render(given);
      const emitted = emissions();

      addButton()!.click();

      expect(emitted.length).toBe(1);
      // The array the parent still holds, not the card's field, which the
      // card reassigns: a push onto the input would pass against that one.
      expect(given.length).withContext('never mutates the @Input() array').toBe(1);
      expect(emitted[0]).withContext('a new array, as every other edit emits').not.toBe(given);
      expect(emitted[0].length).toBe(2);
      const added = emitted[0][1];
      expect(added.id).toMatch(/^manual_/);
      expect(added.description).toBe('');
      expect(added.amount).toBe(0);
      expect(added.currency).withContext('the trip\'s currency, not the account\'s').toBe('KRW');
      expect(added.date.getTime()).toBe(previous.date.getTime());
      expect(added.selected).toBeTrue();
    });

    it('falls back to the currency the wizard passes when there is no row above it', () => {
      // The card renders its empty state at the same time; the control is
      // under the list rather than inside it, so it is still there.
      render([], 'JPY');
      const emitted = emissions();

      expect(addButton()).withContext('offered on an empty list too').not.toBeNull();
      addButton()!.click();

      expect(emitted[0][0].currency).toBe('JPY');
    });

    it('opens the new row in its description editor, with the caret already in it', () => {
      // Seeded before the emission, so the row renders as an input the
      // moment the parent binds it — the tap that added the row is the tap
      // that starts typing, exactly as every other editor on this card.
      render([makeRow()]);
      const emitted = emissions();
      bindParent();

      addButton()!.click();
      const added = emitted[0][1];
      expect(component.isEditing(added, 'description'))
        .withContext('in edit mode before the parent has re-bound anything')
        .toBeTrue();

      fixture.detectChanges();

      const input = descriptionInput(added.id);
      expect(input).withContext('the row rendered as an editor').not.toBeNull();
      expect(document.activeElement).toBe(input);
    });

    it('reports the new row selected alongside the rows already chosen', () => {
      // Import counts the selection, not the array: a row added and left out
      // of it would be typed into and then silently dropped.
      render([makeRow({ id: 'kept' }), makeRow({ id: 'left-out', selected: false })]);
      const emitted = emissions();
      const selected = selections();

      addButton()!.click();

      expect(selected.length).toBe(1);
      expect(selected[0]).toEqual(new Set(['kept', emitted[0][2].id]));
    });

    it('mints an id of its own for every row added', () => {
      render([makeRow()]);
      const emitted = emissions();
      bindParent();

      addButton()!.click();
      fixture.detectChanges();
      addButton()!.click();

      expect(emitted[1].length).toBe(3);
      expect(emitted[1][2].id).not.toBe(emitted[1][1].id);
    });

    it('shows a blank description as waiting to be filled, and a typed one as itself', () => {
      // Both halves of a hand-added row say so; the amount's own placeholder
      // is pinned in the editors' describe, with the whitespace case.
      render([makeRow({ id: 'blank', description: '' }), makeRow({ id: 'filled', description: 'Coffee' })]);

      expect(placeholder('blank')?.textContent?.trim()).toBe('import.addDescription');
      expect(placeholder('filled')).withContext('nothing missing here').toBeNull();
    });
  });

  /**
   * A receipt whose line items the reader merged into one row, taken apart
   * before the import (#371). Merge is a separate control (Task 5); this is
   * the half that moves an amount off a row into a new one.
   */
  describe('splitting a row', () => {
    const splitTrigger = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .split-trigger`) as HTMLButtonElement | null;
    const splitInput = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .split-input`) as HTMLInputElement | null;
    const refusal = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .amount-error`) as HTMLElement | null;
    const descriptionInput = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .description-input`) as HTMLInputElement | null;
    const receiptBadges = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.receipt-badge')) as HTMLElement[];

    function render(rows: CategorizedImportTransaction[]): void {
      component.transactions = rows;
      component.categories = [];
      fixture.detectChanges();
    }

    /** Typing, then the key that ends the edit. */
    function type(id: string, text: string, key = 'Enter'): void {
      const box = splitInput(id)!;
      box.value = text;
      box.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }

    it("clears a failed row's reason on both halves", () => {
      render([makeRow({ id: 'txn1', amount: 10, importFailure: 'import.rowFailedAmount', importAttempts: 1 })]);
      expect(fixture.nativeElement.querySelector('.import-failure-reason')).withContext('precondition').not.toBeNull();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '4');
      fixture.detectChanges();

      expect(component.transactions.length).toBe(2);
      expect(component.transactions.map(t => t.importFailure)).toEqual([undefined, undefined]);
      expect(fixture.nativeElement.querySelector('.import-failure-reason')).toBeNull();
    });

    it("starts both halves' failed-attempt count afresh", () => {
      // Neither half is the row that was refused. Carrying its count would
      // set a half aside on its own first failure, as though it had already
      // failed once.
      render([makeRow({ id: 'txn1', amount: 10, importFailure: 'import.rowFailedAmount', importAttempts: 1 })]);

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '4');
      fixture.detectChanges();

      expect(component.transactions.length).toBe(2);
      expect(component.transactions.map(t => t.importAttempts)).toEqual([undefined, undefined]);
    });

    it('renders on a filled row and not on a row with no amount', () => {
      render([makeRow({ id: 'filled' }), makeRow({ id: 'empty', amount: 0 })]);

      expect(splitTrigger('filled')).withContext('an amount to take off').not.toBeNull();
      expect(splitTrigger('empty')).withContext('nothing to split off zero').toBeNull();
    });

    it('renders on a row worth twice its currency\'s minor unit, and not on one worth exactly one', () => {
      // ¥1 has no split that leaves a positive whole yen on both halves —
      // every figure satisfies at most one of splitAmountRefused's two
      // clauses at once. ¥2 is the least that clears both.
      render([makeRow({ id: 'two', amount: 2, currency: 'JPY' }), makeRow({ id: 'one', amount: 1, currency: 'JPY' })]);

      expect(splitTrigger('two')).withContext('¥2 can leave ¥1 on each half').not.toBeNull();
      expect(splitTrigger('one')).withContext('¥1 has no split that clears the floor twice').toBeNull();
    });

    it('names itself "Split" rather than "Add a description" on a row with no description yet', () => {
      render([makeRow({ id: 'txn1', description: '' })]);

      expect(splitTrigger('txn1')!.getAttribute('aria-label')).toBe('import.splitRow');
    });

    it('opens a focused split input on click', () => {
      render([makeRow({ id: 'txn1' })]);

      splitTrigger('txn1')!.click();
      fixture.detectChanges();

      const box = splitInput('txn1')!;
      expect(document.activeElement).withContext('the tap that opened it starts typing').toBe(box);
      expect(splitTrigger('txn1')).withContext('the trigger is gone while editing').toBeNull();
    });

    it('splits the amount into two rows on Enter, and opens the new part\'s description editor', async () => {
      const row = makeRow({
        id: 'txn1',
        amount: 5400,
        currency: 'JPY',
        imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 3 },
      });
      const given = [row];
      render(given);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '1,200');
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(given.length).withContext('never mutates the @Input() array').toBe(1);
      expect(emitted[0]).withContext('a new array, as every other edit emits').not.toBe(given);
      expect(emitted[0].length).toBe(2);
      const [kept, part] = emitted[0];
      expect(kept.id).withContext('the original keeps its identity').toBe('txn1');
      expect(kept.amount).toBe(4200);
      expect(part.id).toMatch(/^split_/);
      expect(part.amount).toBe(1200);
      expect(part.splitFrom).toBe('txn1');
      expect(component.isEditing(part, 'description'))
        .withContext('the part is born already open in its own editor')
        .toBeTrue();

      await fixture.whenStable();
      fixture.detectChanges();

      const description = descriptionInput(part.id);
      expect(description).withContext('the part rendered as a description editor').not.toBeNull();
      expect(document.activeElement).toBe(description);
    });

    it('carries the receipt badge to the split part unchanged', () => {
      render([makeRow({
        id: 'txn1',
        amount: 5400,
        imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 3 },
      })]);

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '1,200');
      fixture.detectChanges();

      const badges = receiptBadges();
      expect(badges.length).withContext('both halves show a badge').toBe(2);
      expect(badges[0].textContent?.trim())
        .withContext('the same receipt and photo as the original')
        .toBe(badges[1].textContent?.trim());
    });

    it('rejects an unreadable figure, the whole amount, and more than the whole amount, without emitting', () => {
      render([makeRow({ id: 'txn1', amount: 5400 })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();

      for (const value of ['abc', '5400', '6000']) {
        type('txn1', value);
        fixture.detectChanges();

        const box = splitInput('txn1');
        expect(box).withContext(`editor stays open for ${value}`).not.toBeNull();
        expect(box!.getAttribute('aria-invalid')).withContext(value).toBe('true');
      }
      expect(emitted.length).toBe(0);
    });

    it('rejects a figure that only rounds to zero or to the whole amount, the same as one that already is', () => {
      // 19.999 and 0.004 both clear parseAmountInput's own >0 guard and
      // read as less than a 20 row's amount — splitImportRow is what
      // catches them, once its rounding puts one at the row's own amount
      // and the other at zero. A guard here that disagreed with that one
      // would close the editor on a figure splitImportRow was about to
      // refuse.
      render([makeRow({ id: 'txn1', amount: 20 })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();

      for (const value of ['19.999', '0.004']) {
        type('txn1', value);
        fixture.detectChanges();

        const box = splitInput('txn1');
        expect(box).withContext(`editor stays open for ${value}`).not.toBeNull();
        expect(box!.getAttribute('aria-invalid')).withContext(value).toBe('true');
      }
      expect(emitted.length).toBe(0);
    });

    it('says why it refused: the input names a message, and the message is an alert', () => {
      // aria-invalid alone tells a screen reader only that the figure was
      // refused, and a sighted reviewer only that the editor would not
      // close. The message is the amount editor's own pair, an alert for
      // the amount editor's reason: the commit that refused is often a
      // blur, by which time the reviewer is on the next card.
      render([makeRow({ id: 'txn1', amount: 5400 })]);

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '6000');
      fixture.detectChanges();

      const box = splitInput('txn1')!;
      const message = refusal('txn1');
      expect(box.getAttribute('aria-invalid')).toBe('true');
      expect(message).withContext('the refusal is written down').not.toBeNull();
      expect(message!.getAttribute('role')).toBe('alert');
      expect(message!.textContent?.trim()).toBe('import.splitAmountRefused:{"minimum":"USD 0.01"}');
      expect(message!.id).toBe('split-error-txn1');
      expect(box.getAttribute('aria-describedby'))
        .withContext('the input names the message it stands with')
        .toBe(message!.id);
    });

    it('drops the message once a figure is taken, and opens clean the next time', () => {
      render([makeRow({ id: 'txn1', amount: 5400 })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '6000');
      fixture.detectChanges();
      expect(refusal('txn1')).withContext('refused first').not.toBeNull();

      type('txn1', '1,200');
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(splitInput('txn1')).withContext('a figure the row can spare closes the editor').toBeNull();
      expect(refusal('txn1')).withContext('and takes the message with it').toBeNull();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();

      const box = splitInput('txn1')!;
      expect(box.getAttribute('aria-invalid')).toBeNull();
      expect(box.getAttribute('aria-describedby')).toBeNull();
      expect(refusal('txn1')).withContext('the refusal does not outlive the editor it was made in').toBeNull();
    });

    it('closes on a blur with nothing typed, rather than hold an empty figure open as unreadable', () => {
      render([makeRow({ id: 'txn1' })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      splitInput('txn1')!.dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(splitInput('txn1')).withContext('closes instead of stranding an empty, invalid editor').toBeNull();
      expect(splitTrigger('txn1')).withContext('the trigger is back').not.toBeNull();
    });

    it('closes on Enter with nothing but spaces typed too, the same as blur', () => {
      render([makeRow({ id: 'txn1' })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      type('txn1', '   ');
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(splitInput('txn1')).toBeNull();
      expect(document.activeElement).withContext('a key hands focus back to the trigger').toBe(splitTrigger('txn1'));
    });

    it('emits nothing and returns focus to the trigger on Escape', () => {
      render([makeRow({ id: 'txn1', amount: 5400 })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      const box = splitInput('txn1')!;
      box.value = '1,200';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(splitInput('txn1')).toBeNull();
      expect(document.activeElement).toBe(splitTrigger('txn1'));
    });

    it('leaves a composing Enter to the IME', () => {
      render([makeRow({ id: 'txn1', amount: 5400 })]);
      const emitted = emissions();

      splitTrigger('txn1')!.click();
      fixture.detectChanges();
      const box = splitInput('txn1')!;
      box.value = '1200';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      fixture.detectChanges();

      expect(emitted.length).toBe(0);
      expect(splitInput('txn1')).withContext('still editing').not.toBeNull();
    });

    // The placeholder is the field's only visible hint, and it sits on the
    // input's one line, so it cannot wrap: wider than the input's content
    // box, it is cut where the box ends. The field's name carries the full
    // words, so the hint may say less than the name, never be cut
    // (docs/ui-overflow.md, a shorter word). The host widths are what each
    // pane leaves the table: 311 px on a 375 px phone (the shell's and the
    // wizard's 16 px gutters each side), and 864 px in a 1280 px pane (the
    // wizard's 960 px cap less its own 24 px padding and the stepper
    // content's 24 px, each side). The face is pinned as docs/testing.md
    // *Karma serves no fonts* says. The ja and tc cases are pins: their old
    // hints already fitted. Mutation: .split-input's inline-size at 4.5em.
    describe("the split field's hint", () => {
      /**
       * What each pane leaves the table: 311 px on a 375 px phone, less the
       * shell's and the wizard's 16 px gutters a side, and 864 px in a 1280 px
       * pane, the wizard's 960 px cap less its own 24 px padding and the stepper
       * content's 24 px a side.
       */
      const HOST_WIDTHS_PX = [
        { pane: 375, host: 311 },
        { pane: 1280, host: 864 },
      ] as const;
      const FACE = "Verdana, 'DejaVu Sans', sans-serif";
      const host = () => fixture.nativeElement as HTMLElement;

      for (const l of ['en', 'ja', 'tc'] as const) {
        it(`fits its input on a 375 px phone and in a 1280 px pane, in ${l}${l === 'en' ? '' : ' (pin)'}`, () => {
          const words = catalogTranslator(l, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(l));
          host().style.display = 'block';
          host().style.fontFamily = FACE;
          for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
            host().style.setProperty(token, FACE);
          }
          render([makeRow({ id: 'txn1', description: 'Coffee Shop', amount: 5400 })]);
          splitTrigger('txn1')!.click();
          fixture.detectChanges();
          settleAnimations(document);

          const input = splitInput('txn1');
          expect(input).withContext('the split field').not.toBeNull();
          if (!input) return;
          expect(input.placeholder).withContext("the hint, in the catalog's words").toBe(words('import.splitAmount'));
          expect(accessibleName(input))
            .withContext('the name, which carries the full words')
            .toBe(words('import.splitAmountLabel', { description: words('common.quotedName', { name: 'Coffee Shop' }) }));
          const hint = placeholderWidthPx(input);
          expect(hint).withContext('the hint, px').toBeGreaterThan(0);

          for (const { pane, host: width } of HOST_WIDTHS_PX) {
            host().style.width = `${width}px`;
            const room = contentWidthPx(input);
            expect(room).withContext(`in a ${pane} px pane: the room, px`).toBeGreaterThan(0);
            expect(hint)
              .withContext(`in a ${pane} px pane: "${input.placeholder}", px, against its room`)
              .toBeLessThanOrEqual(room);
          }
        });
      }
    });
  });

  /**
   * Two rows that belong to one purchase — a receipt the reader split across
   * two photos, or a wrong split — joined before the import (#371). This is
   * the other half of the pair splitting a row started above.
   */
  describe('merging a row into another', () => {
    const mergeTrigger = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .merge-trigger`) as HTMLButtonElement | null;
    const descriptionTrigger = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .description-section .inline-edit`) as HTMLButtonElement | null;
    const formattedDate = (row: CategorizedImportTransaction) =>
      TestBed.inject(LocaleFormatService).formatDate(row.date);

    function render(rows: CategorizedImportTransaction[]): void {
      component.transactions = rows;
      component.categories = [];
      fixture.detectChanges();
    }

    /** The lazy menu's items, which do not exist until it is opened. */
    function openMergeMenu(id: string): HTMLElement[] {
      mergeTrigger(id)!.click();
      fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'));
    }

    it('renders the trigger only on a row another row shares a currency with', () => {
      render([
        makeRow({ id: 'a', currency: 'USD' }),
        makeRow({ id: 'b', currency: 'USD' }),
        makeRow({ id: 'c', currency: 'KRW' }),
      ]);

      expect(mergeTrigger('a')).not.toBeNull();
      expect(mergeTrigger('b')).not.toBeNull();
      expect(mergeTrigger('c')).withContext('nothing else is in KRW').toBeNull();
    });

    it('names the trigger after the row', () => {
      render([
        makeRow({ id: 'a', currency: 'USD', description: 'Coffee' }),
        makeRow({ id: 'b', currency: 'USD', description: 'Lunch' }),
      ]);

      expect(mergeTrigger('a')!.getAttribute('aria-label')).toBe('import.mergeIntoLabel:{"description":"Coffee"}');
      expect(mergeTrigger('b')!.getAttribute('aria-label')).toBe('import.mergeIntoLabel:{"description":"Lunch"}');
    });

    it('keeps a blank row out of a merge on either side: no trigger of its own, not listed on another\'s', () => {
      // A hand-added row is filled first: merged into, its placeholder
      // category and copied date would win, and the empty description is
      // the only part of that the unfilled gate would catch.
      render([
        makeRow({ id: 'a', currency: 'USD', description: 'Coffee' }),
        makeRow({ id: 'b', currency: 'USD', description: 'Lunch' }),
        makeRow({ id: 'c', currency: 'USD', description: '' }),
        makeRow({ id: 'd', currency: 'USD', description: 'Water', amount: 0 }),
      ]);

      expect(mergeTrigger('c')).withContext('no description yet').toBeNull();
      expect(mergeTrigger('d')).withContext('no amount yet').toBeNull();
      const items = openMergeMenu('a');
      expect(items.length).withContext('b only').toBe(1);
      expect(items[0].textContent).toContain('Lunch');
    });

    it('keeps a flagged row out of a merge on either side until the badge\'s own control overrules it', () => {
      // The verdict is answered by the overrule, never cleared on the way
      // through a merge — a re-check that then failed would leave a real
      // duplicate unflagged and selected.
      render([
        makeRow({ id: 'a', currency: 'USD', description: 'Coffee' }),
        makeRow({ id: 'b', currency: 'USD', description: 'Lunch' }),
        makeRow({ id: 'c', currency: 'USD', description: 'Snacks', isDuplicate: true, duplicateOf: 'stored-1', selected: false }),
      ]);

      expect(mergeTrigger('c')).withContext('flagged').toBeNull();
      expect(openMergeMenu('a').length).withContext('b only').toBe(1);

      (fixture.nativeElement.querySelector('[data-row-id="c"] .duplicate-clear') as HTMLElement).click();
      fixture.detectChanges();

      expect(mergeTrigger('c')).withContext('overruled, so back in').not.toBeNull();
      expect(document.querySelectorAll('.mat-mdc-menu-panel .mat-mdc-menu-item').length)
        .withContext('b and c, in the menu a still has open')
        .toBe(2);
    });

    it('offers no trigger on a row whose only same-currency company is blank or flagged', () => {
      render([
        makeRow({ id: 'a', currency: 'USD', description: 'Coffee' }),
        makeRow({ id: 'b', currency: 'USD', description: '' }),
        makeRow({ id: 'c', currency: 'USD', description: 'Snacks', isDuplicate: true, selected: false }),
      ]);

      expect(mergeTrigger('a')).withContext('nothing mergeable to offer').toBeNull();
    });

    it('keeps the trigger count right once an edit has replaced the array', () => {
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee' });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch' });
      const c = makeRow({ id: 'c', currency: 'USD', description: 'Snacks' });
      render([a, b, c]);
      // The parent puts every emitted array back through the input, which
      // is what marks this OnPush card for a re-render an instance
      // assignment would not — and the array the census is keyed on.
      component.transactionsUpdated.subscribe(rows => fixture.componentRef.setInput('transactions', rows));
      const triggers = () => (fixture.nativeElement.querySelectorAll('.merge-trigger') as NodeListOf<HTMLElement>).length;
      expect(triggers()).toBe(3);

      component.updateCurrency(c, 'KRW');
      fixture.detectChanges();
      expect(triggers()).withContext('c left USD; a and b still share it').toBe(2);
      expect(mergeTrigger('c')).toBeNull();

      component.updateCurrency(component.transactions.find(t => t.id === 'b')!, 'KRW');
      fixture.detectChanges();
      expect(triggers()).withContext('b joined c in KRW, leaving a alone in USD').toBe(2);
      expect(mergeTrigger('a')).toBeNull();
    });

    it('lists the other same-currency rows in the menu, named by mergeOption', () => {
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12 });
      render([
        makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5 }),
        b,
        makeRow({ id: 'c', currency: 'KRW' }),
      ]);

      const items = openMergeMenu('a');
      expect(items.length).withContext('b only: c is a different currency, a is the row itself').toBe(1);
      expect(items[0].textContent?.trim()).toBe(
        `import.mergeOption:${JSON.stringify({ description: 'Lunch', amount: 'USD 12', date: formattedDate(b) })}`
      );
    });

    it('merges the source into the picked target: a shorter array, the target\'s id, the summed amount and the union badge', () => {
      const a = makeRow({
        id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5,
        imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 1 },
      });
      const b = makeRow({
        id: 'b', currency: 'USD', description: 'Lunch', amount: 12,
        imageMetadata: { imageIndex: 1, imageId: 'image_1', confidenceScore: 0.8, receiptId: 1 },
      });
      const given = [a, b];
      render(given);
      const emitted = emissions();

      openMergeMenu('a').find(item => item.textContent?.includes('Lunch'))!.click();
      fixture.detectChanges();

      expect(given.length).withContext('never mutates the @Input() array').toBe(2);
      expect(emitted.length).toBe(1);
      expect(emitted[0]).withContext('a new array, as every other edit emits').not.toBe(given);
      expect(emitted[0].length).toBe(1);
      const [merged] = emitted[0];
      expect(merged.id).withContext('the target keeps its id').toBe('b');
      expect(merged.amount).toBe(17.5);

      const badge = fixture.nativeElement.querySelector('.receipt-badge') as HTMLElement;
      expect(badge.textContent).toContain('1–2');
    });

    it('merges by id, so a target replaced under the open menu still takes the source', () => {
      // The menu's items hold the row objects captured at render, and the
      // wizard replaces a row under the same id whenever a re-check
      // reconciles its verdict. Resolving by id makes the click independent
      // of whether a refresh ran between render and click — here it did
      // not: an instance assignment marks nothing dirty on an OnPush root,
      // so the items keep naming objects the array no longer holds.
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5 });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12 });
      render([a, b]);
      const emitted = emissions();
      const items = openMergeMenu('a');

      component.transactions = [a, { ...b }];
      fixture.detectChanges();
      items[0].click();
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0].map(t => t.id)).withContext('the source gone, the target kept').toEqual(['b']);
      expect(emitted[0][0].amount).withContext('the target holds the source\'s figure').toBe(17.5);
    });

    it('merges by id on a direct call too, given a copy of the target the array never held', () => {
      // The case above rests on the fixture leaving an OnPush root alone
      // after an instance assignment; this one does not. Only the id can
      // resolve a copy, so the pin survives a harness that refreshes.
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5 });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12 });
      render([a, b]);
      const emitted = emissions();

      component.mergeInto(a, { ...b });
      fixture.detectChanges();

      expect(emitted.length).toBe(1);
      expect(emitted[0].map(t => t.id))
        .withContext('the source gone, the target kept, a copy only its id resolves, whether or not the harness refreshes')
        .toEqual(['b']);
      expect(emitted[0][0].amount).withContext('b\'s id, summed').toBe(17.5);
    });

    it("clears the survivor's failure reason, since the row it describes is not the one that merged", () => {
      const failed = { importFailure: 'import.rowFailedAmount', importAttempts: 1 };
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5, ...failed });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12, ...failed });
      render([a, b]);
      const emitted = emissions();

      component.mergeInto(a, b);
      fixture.detectChanges();

      expect(emitted[0].map(t => [t.id, t.importFailure])).toEqual([['b', undefined]]);
      expect(fixture.nativeElement.querySelector('.import-failure-reason')).toBeNull();
    });

    it("starts the survivor's failed-attempt count afresh", () => {
      // The merged row is not the row that was refused. Carrying the
      // target's count would set it aside on its own first failure.
      const failed = { importFailure: 'import.rowFailedAmount', importAttempts: 1 };
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5, ...failed });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12, ...failed });
      render([a, b]);
      const emitted = emissions();

      component.mergeInto(a, b);
      fixture.detectChanges();

      expect(emitted[0].map(t => [t.id, t.importAttempts])).toEqual([['b', undefined]]);
    });

    // A purchase on food with a refund for it, against the catalogue a
    // flipped row's category is judged by; the refund is merged into the
    // purchase, and the survivor is read back as the batch now holds it.
    // The refund sits on a named income entry, not the catch-all, so a
    // survivor on the catch-all can only have been re-filed there.
    function mergeRefundIntoPurchase(purchaseAmount: number, refundAmount: number): CategorizedImportTransaction {
      const purchase = makeRow({ id: 'purchase', description: 'Coffee Shop', amount: purchaseAmount });
      const refund = makeRow({
        id: 'refund', description: 'Coffee Shop refund', amount: refundAmount,
        type: 'income', suggestedCategoryId: 'salary', categoryConfidence: 0.8,
      });
      component.transactions = [purchase, refund];
      component.categories = flipCatalogue();
      fixture.detectChanges();

      component.mergeInto(refund, purchase);
      fixture.detectChanges();
      return component.transactions.find(t => t.id === 'purchase')!;
    }
    const filed = (row: CategorizedImportTransaction) =>
      ({ type: row.type, amount: row.amount, category: row.suggestedCategoryId, grade: row.categoryConfidence });

    it('re-files the survivor\'s category when the net turns it to the other side', () => {
      // A refund larger than its purchase leaves money coming in. Left where
      // it was, the purchase's food would be written onto an income row, as
      // a flip on the toggle would have written it before it moved.
      expect(filed(mergeRefundIntoPurchase(5, 20)))
        .toEqual({ type: 'income', amount: 15, category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
    });

    it('brings the purchase\'s category back when a survivor the net turned is flipped back', () => {
      // The merge filed the purchase on the catch-all because the net turned
      // it, and remembered what it moved: flipping the survivor back is
      // undoing the net's turn, so the purchase's own category returns at
      // its grade.
      const survivor = mergeRefundIntoPurchase(5, 20);
      expect(survivor.type).withContext('precondition: the net turned the survivor').toBe('income');

      component.toggleType(survivor);

      expect(filed(component.transactions.find(t => t.id === 'purchase')!))
        .toEqual({ type: 'expense', amount: 15, category: 'food', grade: 0.9 });
    });

    it('keeps the survivor\'s category when the net stays on its side', () => {
      // A pin: a refund smaller than its purchase leaves the row an expense,
      // and its food still fits, so nothing moves and nothing is said.
      expect(filed(mergeRefundIntoPurchase(20, 5)))
        .toEqual({ type: 'expense', amount: 15, category: 'food', grade: 0.9 });
      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    });

    it('re-files a survivor still holding the other side\'s category when the net stays on its side', () => {
      // Two income rows, the target still on food, an expense category. The
      // net stays on income, so the merge turned nothing, but food cannot be
      // written onto an income row any more than after a turn: the survivor
      // is held to the side it lands on, whichever side that is. The
      // catalogue is set before the rows, so nothing has held the target to
      // its side by the time the merge is asked to.
      const target = makeRow({ id: 'target', description: 'Coffee Shop', amount: 10, type: 'income' });
      const source = makeRow({
        id: 'source', description: 'Coffee Shop refund', amount: 15,
        type: 'income', suggestedCategoryId: 'salary', categoryConfidence: 0.8,
      });
      component.categories = flipCatalogue();
      component.transactions = [target, source];
      fixture.detectChanges();
      expect(component.transactions.find(t => t.id === 'target')!.suggestedCategoryId)
        .withContext('precondition: the catalogue arrived first, so the target still holds food')
        .toBe('food');

      component.mergeInto(source, target);
      fixture.detectChanges();

      expect(filed(component.transactions.find(t => t.id === 'target')!))
        .toEqual({ type: 'income', amount: 25, category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
    });

    it('keeps the mark of two flipped rows merged on their side, so a flip back still brings the category back', () => {
      // Pin. Mutations: (A) drop the fitsSide guard on branch 1; (B) branch 2 returns movedCategory: undefined.
      // Two purchases on food, each flipped to income and so filed on the
      // catch-all with food remembered. The merge stays on income: the
      // remembered food cannot return there, and the catch-all keeps the
      // mark, which a flip back to expense then reads.
      component.categories = flipCatalogue();
      component.transactions = [makeRow({ id: 'a', amount: 5 }), makeRow({ id: 'b', amount: 7 })];
      fixture.detectChanges();
      component.toggleType(component.transactions[0]);
      component.toggleType(component.transactions[1]);
      fixture.detectChanges();

      component.mergeInto(component.transactions[1], component.transactions[0]);
      fixture.detectChanges();

      const survivor = component.transactions.find(t => t.id === 'a')!;
      expect(component.transactions.length).withContext('b merged into a').toBe(1);
      expect(filed(survivor))
        .toEqual({ type: 'income', amount: 12, category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
      expect(survivor.movedCategory).toEqual({ suggestedCategoryId: 'food', categoryConfidence: 0.9 });

      component.toggleType(survivor);

      expect(filed(component.transactions.find(t => t.id === 'a')!))
        .toEqual({ type: 'expense', amount: 12, category: 'food', grade: 0.9 });
    });

    it('does nothing when the source or the target has left the batch by the time the click lands', () => {
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee', amount: 5.5 });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch', amount: 12 });
      const c = makeRow({ id: 'c', currency: 'USD', description: 'Snacks', amount: 3 });
      render([a, b, c]);
      const emitted = emissions();
      const items = openMergeMenu('a');

      component.transactions = [a, c];
      fixture.detectChanges();
      items.find(item => item.textContent?.includes('Lunch'))!.click();
      fixture.detectChanges();

      expect(emitted.length).withContext('the stale-commit no-op, as commitSplit models it').toBe(0);
    });

    it('forgets the source\'s in-progress edit once it has merged away', () => {
      const a = makeRow({ id: 'a', currency: 'USD' });
      const b = makeRow({ id: 'b', currency: 'USD' });
      render([a, b]);
      component.startEdit(a, 'description');
      fixture.detectChanges();
      expect(component.isEditing(a, 'description')).withContext('editing before the merge').toBeTrue();

      openMergeMenu('a')[0].click();
      fixture.detectChanges();

      expect(component.isEditing(a, 'description')).withContext('forgotten once merged away').toBeFalse();
    });

    it('focuses the survivor\'s merge trigger when another row still shares its currency', async () => {
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee' });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch' });
      const c = makeRow({ id: 'c', currency: 'USD', description: 'Snacks' });
      render([a, b, c]);

      openMergeMenu('a').find(item => item.textContent?.includes('Lunch'))!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(document.activeElement).toBe(mergeTrigger('b'));
    });

    it('focuses the survivor\'s description trigger when the merge leaves nothing else in its currency', async () => {
      const a = makeRow({ id: 'a', currency: 'USD', description: 'Coffee' });
      const b = makeRow({ id: 'b', currency: 'USD', description: 'Lunch' });
      render([a, b]);

      openMergeMenu('a')[0].click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mergeTrigger('b')).withContext('nothing else left in USD').toBeNull();
      expect(document.activeElement).toBe(descriptionTrigger('b'));
    });
  });

  /**
   * A row taken off the card outright, on the reviewer's own say — a blank
   * one added by mistake, or a flagged one they never want to see again.
   * Deselect already keeps a row off the import and off the gate (0103's
   * known gap); this is the one that does not come back from either.
   */
  describe('removing a row', () => {
    const removeTrigger = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .remove-trigger`) as HTMLButtonElement | null;

    function render(rows: CategorizedImportTransaction[]): void {
      component.transactions = rows;
      component.categories = [];
      fixture.detectChanges();
    }

    it('renders the trigger on every row, blank and flagged included', () => {
      render([
        makeRow({ id: 'filled' }),
        makeRow({ id: 'blank', description: '' }),
        makeRow({ id: 'flagged', isDuplicate: true }),
      ]);

      expect(fixture.nativeElement.querySelectorAll('.remove-trigger').length).toBe(3);
      expect(removeTrigger('filled')!.getAttribute('aria-label'))
        .toBe('import.removeRowLabel:{"description":"Coffee Shop"}');
      expect(removeTrigger('blank')!.getAttribute('aria-label'))
        .withContext('nothing to name yet').toBe('common.remove');
      expect(removeTrigger('flagged')!.getAttribute('aria-label'))
        .withContext('offered on a flagged row too').toBe('import.removeRowLabel:{"description":"Coffee Shop"}');
    });

    it('takes the row off the card and emits the rest as a new array, leaving the input untouched', () => {
      const a = makeRow({ id: 'a' });
      const b = makeRow({ id: 'b' });
      const c = makeRow({ id: 'c' });
      const given = [a, b, c];
      render(given);
      const emitted = emissions();
      const selected: Set<string>[] = [];
      component.selectionChanged.subscribe(ids => selected.push(ids));

      removeTrigger('b')!.click();
      fixture.detectChanges();

      expect(given.length).withContext('never mutates the @Input() array').toBe(3);
      expect(emitted.length).toBe(1);
      expect(emitted[0]).withContext('a new array, as every other edit emits').not.toBe(given);
      expect(emitted[0].length).toBe(2);
      expect(emitted[0][0]).withContext('the same object, not a copy').toBe(a);
      expect(emitted[0][1]).withContext('the same object, not a copy').toBe(c);
      expect(selected[0]).withContext('without the removed id').toEqual(new Set(['a', 'c']));
    });

    it('forgets what the card kept for the row', () => {
      // notes: 'a' is what makes the box render through row.notes alone
      // (showsNotes), so typing a draft here needs no startEdit and leaves
      // the editing slot free for amount — calling startEdit a second time
      // would clear amountRejected early and make the "before" assertion
      // below vacuous.
      const row = makeRow({ id: 'x', notes: 'a', amount: 5400 });
      render([row]);

      const notes = fixture.nativeElement.querySelector('[data-row-id="x"] .notes-input') as HTMLTextAreaElement;
      notes.value = 'draft';
      notes.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      component.startEdit(row, 'amount');
      fixture.detectChanges();
      const amount = fixture.nativeElement.querySelector('[data-row-id="x"] .amount-input') as HTMLInputElement;
      amount.value = 'abc';
      amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(component.amountUnreadable(row))
        .withContext('refused, before the removal: the note was typed through its filed box, so no second startEdit cleared the refusal')
        .toBeTrue();
      expect(component.isEditing(row, 'amount')).withContext('still open, before the removal').toBeTrue();

      removeTrigger('x')!.click();
      fixture.detectChanges();

      expect(component.isEditing(row, 'amount')).withContext('the editing slot is gone').toBeFalse();
      expect(component.amountUnreadable(row)).withContext('the refusal is gone').toBeFalse();
      expect(component.notesText(row)).withContext('the draft is gone, the filed note is not').toBe('a');
    });

    it('hands focus to the next row\'s Remove, the previous row\'s when it was last, and Add a row when the list is empty', async () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'b' }), makeRow({ id: 'c' })]);

      removeTrigger('a')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.activeElement).withContext('the next row\'s own control').toBe(removeTrigger('b'));

      // Without this, the assertion below would pass on a broken handler
      // too: focus is already on b from the step above, and @for's
      // track row.id keeps that same element across c's removal.
      (document.activeElement as HTMLElement).blur();
      removeTrigger('c')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.activeElement).withContext('no row after it; the previous row\'s').toBe(removeTrigger('b'));

      removeTrigger('b')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.activeElement)
        .withContext('nothing left; the list\'s own control')
        .toBe(fixture.nativeElement.querySelector('.add-row'));
      expect(fixture.nativeElement.querySelector('app-empty-state')).withContext('the empty state renders').not.toBeNull();
    });

    it('lets a blank hand-added row leave again', async () => {
      render([makeRow({ id: 'existing' })]);

      component.addRow();
      fixture.detectChanges();
      const added = component.transactions.at(-1)!;

      removeTrigger(added.id)!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector(`[data-row-id="${added.id}"]`)).withContext('gone').toBeNull();
      expect(document.activeElement).withContext('the previous row\'s own control').toBe(removeTrigger('existing'));
    });
  });

  // The row's checkbox shows no text, and every card has one, so its name is
  // what says which row it chooses. MatCheckbox puts its `aria-label` input on
  // the <input> inside it, which is what a screen reader lands on, so that is
  // where the name is read.
  describe('choosing a row', () => {
    const box = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .card-select input[type="checkbox"]`) as HTMLInputElement | null;

    it('names each row\'s checkbox for its row, a blank row by the stand-in the card\'s sentences use', () => {
      component.transactions = [makeRow({ id: 'filled' }), blankImportRow('blank', undefined, 'USD')];
      component.categories = [];
      fixture.detectChanges();

      expect(box('filled')).withContext('the filled row\'s checkbox').not.toBeNull();
      expect(box('filled')?.getAttribute('aria-label'))
        .toBe('import.selectRowLabel:{"description":"Coffee Shop"}');
      expect(box('blank')?.getAttribute('aria-label'))
        .withContext('nothing typed yet')
        .toBe('import.selectRowLabel:{"description":"import.untitledRow"}');
    });

    // tc quotes the description in 「」, and the stand-in in quotes would read
    // as the row's name.
    for (const blank of ['', '   ']) {
      it(`names a blank row's checkbox in tc by the stand-in, unquoted, for ${JSON.stringify(blank)}, and a filled row's in quotes`, () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('tc'));
        component.transactions = [makeRow({ id: 'filled' }), makeRow({ id: 'blank', description: blank })];
        component.categories = [];
        fixture.detectChanges();
        const stand = catalogTranslator('tc', { strict: true })('import.untitledRow');

        expect(box('filled')?.getAttribute('aria-label')).withContext('a filled row keeps its quotes (pin)')
          .toBe('勾選「Coffee Shop」');
        expect(box('blank')?.getAttribute('aria-label')).toBe(`勾選${stand}`);
      });
    }

    it('leaves Select all named by its own text', () => {
      component.transactions = [makeRow({ id: 'filled' })];
      component.categories = [];
      fixture.detectChanges();

      const all = fixture.nativeElement.querySelector('.header-left input[type="checkbox"]') as HTMLInputElement | null;
      expect(all).withContext('the Select all checkbox').not.toBeNull();
      expect(all?.getAttribute('aria-label')).withContext('no name laid over its visible text').toBeNull();
      expect(all?.closest('label')?.textContent?.trim()).toBe('import.selectAll');
    });
  });

  // #430: Remove asks first on a row carrying the reviewer's own work, and a
  // bare scanned row still leaves in one press (ADR 0108). The root MatDialog's
  // open is spied rather than a dialog rendered: what is asserted is the
  // question asked and what each answer does, and the answer is a Subject so
  // the moment between asking and answering can be looked at too. The
  // dialog's own template is its own suite's.
  describe('removing a row the reviewer worked on', () => {
    /**
     * The root MatDialog's open, spied rather than a dialog rendered: the cases
     * assert the question asked and what each answer does, and the dialog's own
     * template is its own suite's.
     */
    let open: jasmine.Spy;
    /** The answer, a Subject, so a case can look at the moment between asking and answering. */
    let answer: Subject<boolean>;

    const removeTrigger = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .remove-trigger`) as HTMLButtonElement | null;
    const rowIds = () => component.transactions.map(t => t.id);
    const current = (id: string) => component.transactions.find(t => t.id === id)!;
    const blur = (value: string) => ({ type: 'blur', target: { value } }) as unknown as Event;

    beforeEach(() => {
      answer = new Subject<boolean>();
      open = spyOn(TestBed.inject(MatDialog), 'open').and.returnValue({ afterClosed: () => answer } as never);
    });

    // Every emission is handed back as the input, the loop the wizard runs:
    // it is what re-renders a row after an edit made by a direct call, so a
    // trigger pressed afterwards carries the row as it now stands rather than
    // the object the card first rendered.
    /**
     * Hands every emission back as the input, the loop the wizard runs: it
     * re-renders a row after an edit made by a direct call, so a trigger pressed
     * afterwards carries the row as it now stands, not the object first rendered.
     */
    function render(rows: CategorizedImportTransaction[]): void {
      component.transactions = rows;
      component.categories = [];
      component.transactionsUpdated.subscribe(next => fixture.componentRef.setInput('transactions', next));
      fixture.detectChanges();
    }

    function pressRemove(id: string): void {
      removeTrigger(id)!.click();
      fixture.detectChanges();
    }

    function reply(confirmed: boolean): void {
      answer.next(confirmed);
      answer.complete();
      fixture.detectChanges();
    }

    it('a bare scanned row removes in one press', () => {
      render([
        makeRow({ id: 'a' }),
        makeRow({
          id: 'scanned',
          fieldConfidence: { amount: 0.4 },
          currencyFellBack: true,
          dateAssumed: true,
          imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 1 },
        }),
      ]);
      const emitted = emissions();

      pressRemove('scanned');

      expect(open).not.toHaveBeenCalled();
      expect(emitted.length).toBe(1);
      expect(rowIds()).toEqual(['a']);
      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith('import.announceRowRemoved:{"description":"Coffee Shop"}');
    });

    it('a row edited on the card asks first, and Cancel keeps it', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'edited', editedOnCard: true })]);
      const emitted = emissions();

      pressRemove('edited');

      expect(open).toHaveBeenCalledOnceWith(ConfirmDialogComponent, jasmine.objectContaining({
        data: {
          title: 'import.removeRowTitle',
          message: 'import.removeRowConfirm:{"description":"Coffee Shop"}',
          confirmLabel: 'common.remove',
          cancelLabel: 'common.cancel',
          confirmColor: 'warn',
          icon: 'delete',
        },
      }));

      reply(false);

      expect(emitted.length).withContext('nothing emitted').toBe(0);
      expect(rowIds()).toEqual(['a', 'edited']);
      expect(removeTrigger('edited')).withContext('still on the card').not.toBeNull();
      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    });

    it('Confirm removes it and announces it', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'edited', editedOnCard: true })]);
      const emitted = emissions();

      pressRemove('edited');
      expect(emitted.length).withContext('nothing leaves while the question is open').toBe(0);
      expect(mockAnnouncer.announce).withContext('nothing is said while the question is open').not.toHaveBeenCalled();

      reply(true);

      expect(emitted.length).toBe(1);
      expect(emitted[0].map(t => t.id)).toEqual(['a']);
      expect(removeTrigger('edited')).toBeNull();
      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith('import.announceRowRemoved:{"description":"Coffee Shop"}');
    });

    it('hands focus to the next row\'s Remove once the removal is confirmed', async () => {
      render([makeRow({ id: 'edited', editedOnCard: true }), makeRow({ id: 'b' })]);

      pressRemove('edited');
      reply(true);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(document.activeElement).toBe(removeTrigger('b'));
    });

    it('names a row with no description by its placeholder in the question', () => {
      render([makeRow({ id: 'blank', description: '', editedOnCard: true })]);

      pressRemove('blank');

      expect(open.calls.mostRecent().args[1].data.message)
        .toBe('import.removeRowConfirm:{"description":"import.untitledRow"}');
    });

    // The question is on screen. tc quotes the description in 「」, and the
    // stand-in in quotes would read as the row's name.
    for (const blank of ['', '   ']) {
      it(`asks in tc about a row whose description is ${JSON.stringify(blank)} by the stand-in, unquoted`, () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('tc'));
        render([makeRow({ id: 'blank', description: blank, editedOnCard: true })]);

        pressRemove('blank');

        const message = open.calls.mostRecent().args[1].data.message as string;
        expect(message).toContain(catalogTranslator('tc', { strict: true })('import.untitledRow'));
        expect(message).withContext('a quotation mark round the stand-in').not.toMatch(QUOTATION_MARKS);
      });
    }

    it('asks in tc about a titled row with its description in quotes (pin)', () => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('tc'));
      render([makeRow({ id: 'edited', editedOnCard: true })]);

      pressRemove('edited');

      expect(open.calls.mostRecent().args[1].data.message)
        .toBe('您對「Coffee Shop」所做的變更將會遺失。若要保留變更但不匯入，請改為取消勾選。');
    });

    it('removes the row it asked about even when the row was replaced under its id while the question was open', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'edited', editedOnCard: true })]);
      const emitted = emissions();
      pressRemove('edited');

      // What the wizard does whenever a re-check reconciles a verdict: the
      // same ids, new objects. The listener still holds the one it rendered.
      component.transactions = component.transactions.map(t => ({ ...t }));
      reply(true);

      expect(emitted.length).toBe(1);
      expect(emitted[0].map(t => t.id)).toEqual(['a']);
    });

    it('does nothing on Confirm for a row that already left the batch', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'edited', editedOnCard: true })]);
      const emitted = emissions();
      pressRemove('edited');

      component.transactions = [current('a')];
      reply(true);

      expect(emitted.length).toBe(0);
      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    });

    // One case per handler that records the reviewer's own content. Each
    // edit runs on the card as rendered, and the row it leaves is pressed
    // through its own rendered trigger, so what is asked about is the row
    // the template now holds rather than the one the case started with.
    describe('each edit that asks before its row is removed', () => {
      interface EditCase {
        name: string;
        row?: Partial<CategorizedImportTransaction>;
        attention?: boolean;
        act: (row: CategorizedImportTransaction) => void;
        target?: () => string;
      }
      const cases: EditCase[] = [
        { name: 'the description', act: row => { component.startEdit(row, 'description'); component.commitDescription(row, blur('Tea')); } },
        { name: 'the amount', act: row => { component.startEdit(row, 'amount'); component.commitAmount(row, blur('7')); } },
        { name: 'the type flipped', act: row => component.toggleType(row) },
        { name: 'the currency, on the row', act: row => component.updateCurrency(row, 'JPY') },
        { name: 'the currency, in bulk', act: () => component.applyCurrencyToSelected('JPY') },
        { name: 'the category', act: row => component.updateCategory(row, 'transport') },
        { name: 'a tag added', act: row => { component.startEdit(row, 'tag'); component.commitTag(row, blur('lunch')); } },
        { name: 'a tag removed', row: { tags: ['lunch'] }, act: row => component.removeTag(row, 'lunch') },
        { name: 'the place name', act: row => { component.startEdit(row, 'place'); component.commitPlaceName(row, blur('Shibuya')); } },
        { name: 'the location removed', row: { location: { name: 'Shibuya', country: 'JP' } }, act: row => component.removeLocation(row) },
        { name: 'the country', act: row => component.setCountry(row, 'JP') },
        { name: 'a day picked', act: row => component.updateDate(row, new Date(2024, 0, 20)) },
        { name: 'the date kept', act: row => component.keepDate(row) },
        { name: 'every date kept at once', attention: true, act: () => component.keepAllDates() },
        { name: 'the note', act: row => { component.updateNotesDraft(row, 'split with Ken'); component.commitNotes(row); } },
        { name: 'the half a split keeps', act: row => { component.startEdit(row, 'split'); component.commitSplit(row, blur('2')); } },
        {
          name: 'the part a split takes off',
          act: row => { component.startEdit(row, 'split'); component.commitSplit(row, blur('2')); },
          target: () => component.transactions.find(t => t.splitFrom === 'edited')!.id,
        },
        { name: 'the survivor of a merge', act: row => component.mergeInto(current('other'), row) },
      ];

      for (const edit of cases) {
        it(`asks after ${edit.name}`, () => {
          component.dateAttentionIds = new Set(edit.attention ? ['edited'] : []);
          render([makeRow({ id: 'other' }), makeRow({ id: 'edited', ...edit.row })]);

          edit.act(current('edited'));
          fixture.detectChanges();
          pressRemove(edit.target?.() ?? 'edited');

          expect(open).toHaveBeenCalledTimes(1);
        });
      }
    });

    // The passes through the shared row replacement that are answers about
    // the row, not content in it: each is one press to give again.
    describe('each answer that still removes in one press', () => {
      interface AnswerCase {
        name: string;
        row?: Partial<CategorizedImportTransaction>;
        act: (row: CategorizedImportTransaction) => void;
      }
      const cases: AnswerCase[] = [
        { name: 'deselected', act: row => component.toggleSelection(row, false) },
        {
          name: 'deselected and selected again',
          act: row => { component.toggleSelection(row, false); component.toggleSelection(current('edited'), true); },
        },
        {
          name: 'cleared as not a duplicate',
          row: { isDuplicate: true, duplicateOf: 'stored-1', selected: false },
          act: row => component.clearDuplicate(row),
        },
        {
          name: 'its currency offer dismissed',
          row: { currencyFellBack: true, currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' } },
          act: row => component.dismissCurrencySuggestion(row),
        },
        {
          name: 'its recurring link taken and let go',
          row: { recurringMatch: { id: 'rule-1', name: 'Rent', sourceIsRecurring: false } },
          act: row => { component.toggleRecurringLink(row, true); component.toggleRecurringLink(current('edited'), false); },
        },
        // A pick that lands on the value the row already has changes
        // nothing, so it is exactly as inert as an answer about the row.
        { name: 'given the currency it already has', act: row => component.updateCurrency(row, 'USD') },
        { name: 'given the category it already has', act: row => component.updateCategory(row, 'food') },
        {
          name: 'given the country it already has',
          row: { location: { country: 'JP' } },
          act: row => component.setCountry(row, 'JP'),
        },
      ];

      for (const answered of cases) {
        it(`removes a row ${answered.name} without asking`, () => {
          render([makeRow({ id: 'other' }), makeRow({ id: 'edited', ...answered.row })]);

          answered.act(current('edited'));
          fixture.detectChanges();
          pressRemove('edited');

          expect(open).not.toHaveBeenCalled();
          expect(rowIds()).toEqual(['other']);
        });
      }
    });

    it('a bulk currency pick leaves a row already in that currency unmarked, even though the batch changes', () => {
      render([
        makeRow({ id: 'already', currency: 'JPY', selected: true }),
        makeRow({ id: 'changed', currency: 'USD', selected: true }),
      ]);

      component.applyCurrencyToSelected('JPY');
      fixture.detectChanges();

      pressRemove('already');
      expect(open).withContext('untouched by the switch, so it asks nothing').not.toHaveBeenCalled();
      expect(rowIds()).toEqual(['changed']);

      pressRemove('changed');
      expect(open).withContext('the row the switch actually changed still asks').toHaveBeenCalledTimes(1);
    });
  });

  // #430: several row actions changed a row somewhere the reviewer was not
  // looking with nothing announced to a screen reader. One case per event,
  // each firing its handler directly — the DOM path to it is already covered
  // by the describe above; what is new here is the announcement.
  describe('every row mutation announces itself', () => {
    it('announces a row no longer a duplicate', () => {
      const row = makeRow({ isDuplicate: true, duplicateOf: 'stored-1', selected: false });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.clearDuplicate(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceNotDuplicate:{"description":"Coffee Shop"}'
      );
    });

    it('announces a filed tag', () => {
      const row = makeRow({ tags: [] });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();
      component.startEdit(row, 'tag');

      component.commitTag(row, { type: 'blur', target: { value: 'lunch' } } as unknown as Event);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceTagAdded:{"description":"Coffee Shop","tag":"lunch"}'
      );
    });

    it('announces a removed tag', () => {
      const row = makeRow({ tags: ['lunch'] });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.removeTag(row, 'lunch');

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceTagRemoved:{"description":"Coffee Shop","tag":"lunch"}'
      );
    });

    it('announces a withdrawn country', () => {
      const row = makeRow({ location: { name: 'Shibuya', country: 'JP' } });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.setCountry(row, null);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCountryRemoved:{"description":"Coffee Shop"}'
      );
    });

    it('says nothing when a country is picked — only its withdrawal is announced', () => {
      const row = makeRow({ location: { name: 'Shibuya' } });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.setCountry(row, 'KR');

      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    });

    it('announces a removed location', () => {
      const row = makeRow({ location: { name: 'Shibuya', country: 'JP' } });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.removeLocation(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceLocationRemoved:{"description":"Coffee Shop"}'
      );
    });

    it('announces a removed row', () => {
      const row = makeRow();
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.removeRow(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceRowRemoved:{"description":"Coffee Shop"}'
      );
    });

    it('announces a hand-added blank row by its placeholder, not an empty description', () => {
      const row = makeRow({ description: '' });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.removeRow(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceRowRemoved:{"description":"import.untitledRow"}'
      );
    });

    it('announces a tag removed from a blank row by its placeholder, not an empty description', () => {
      const row = makeRow({ description: '', tags: ['lunch'] });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.removeTag(row, 'lunch');

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceTagRemoved:{"description":"import.untitledRow","tag":"lunch"}'
      );
    });

    it('announces a category the type flip moved', () => {
      // The toggle is pressed on one row of the card, while the category it
      // moved is a chip further along the same row.
      const row = makeRow();
      component.transactions = [row];
      component.categories = flipCatalogue();
      fixture.detectChanges();

      component.toggleType(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCategoryRefiled:{"description":"Coffee Shop","category":"categoryNames.otherIncome"}'
      );
    });

    it('announces a category a flip back brings back', () => {
      // The way back moves the chip as the way there did, so it is said the
      // same way, with the name of the category it restored.
      const row = makeRow();
      component.transactions = [row];
      component.categories = flipCatalogue();
      fixture.detectChanges();
      component.toggleType(row);
      mockAnnouncer.announce.calls.reset();

      // replaceRow matches by identity, so the second flip is handed the row
      // the first one left on the card.
      component.toggleType(component.transactions[0]);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCategoryRefiled:{"description":"Coffee Shop","category":"categoryNames.food"}'
      );
    });

    it('announces a category moved on a blank row by its placeholder, not an empty description', () => {
      // A hand-added row is born on the expense catch-all, so its first flip
      // always moves the category.
      const row = blankImportRow('blank', undefined, 'USD');
      component.transactions = [row];
      component.categories = flipCatalogue();
      fixture.detectChanges();

      component.toggleType(row);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCategoryRefiled:{"description":"import.untitledRow","category":"categoryNames.otherIncome"}'
      );
    });

    it('says nothing when the flipped row\'s category still fits', () => {
      // A pin: only a move is announced; a flip that leaves the category where
      // it was has nothing to say.
      const row = makeRow({ suggestedCategoryId: 'shared' });
      component.transactions = [row];
      component.categories = flipCatalogue();
      fixture.detectChanges();

      component.toggleType(row);

      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    });

    it('announces a category a merge moved to the other side', () => {
      // The merge is chosen from the refund's own menu, while the category it
      // moved is a chip on the purchase that survives it. The refund's own
      // salary is not what is named: the survivor is re-filed, not handed it.
      const purchase = makeRow({ id: 'purchase', amount: 5 });
      const refund = makeRow({ id: 'refund', description: 'Coffee Shop refund', amount: 20, type: 'income', suggestedCategoryId: 'salary' });
      component.transactions = [purchase, refund];
      component.categories = flipCatalogue();
      fixture.detectChanges();

      component.mergeInto(refund, purchase);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCategoryRefiled:{"description":"Coffee Shop","category":"categoryNames.otherIncome"}'
      );
    });

    it('announces a category a same-side merge moved', () => {
      // The net did not turn the survivor, yet the chip moved all the same:
      // the target still held an expense category on an income row, and the
      // merge was chosen from the other row's menu.
      const target = makeRow({ id: 'target', amount: 10, type: 'income' });
      const source = makeRow({
        id: 'source', description: 'Coffee Shop refund', amount: 15,
        type: 'income', suggestedCategoryId: 'salary',
      });
      component.categories = flipCatalogue();
      component.transactions = [target, source];
      fixture.detectChanges();

      component.mergeInto(source, target);

      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith(
        'import.announceCategoryRefiled:{"description":"Coffee Shop","category":"categoryNames.otherIncome"}'
      );
    });

    it('leaves the bulk currency switch\'s own notice as the one voice for a row it blanks', () => {
      // NotificationService is not mocked in this describe, so its real
      // announce call lands on this same spy — proving the component does
      // not also call the announcer directly for the row applyCurrencyToSelected
      // already raises notifications.info for.
      const row = makeRow({ amount: 0.4, selected: true });
      component.transactions = [row];
      component.categories = [];
      fixture.detectChanges();

      component.applyCurrencyToSelected('JPY');

      expect(mockAnnouncer.announce).toHaveBeenCalledTimes(1);
    });

    // tc quotes a description in 「」 in each of these, and the stand-in in
    // quotes would read as the row's name: a row with no description is
    // announced by the stand-in bare, and a titled one by its description in
    // quotes, once.
    describe('in tc', () => {
      const events: readonly {
        event: string;
        row: Partial<CategorizedImportTransaction>;
        flip?: boolean;
        act: (row: CategorizedImportTransaction) => void;
        titled: string;
      }[] = [
        {
          event: 'a row no longer a duplicate',
          row: { isDuplicate: true, duplicateOf: 'stored-1', selected: false },
          act: row => component.clearDuplicate(row),
          titled: '「Coffee Shop」不是重複項目',
        },
        {
          event: 'a filed tag',
          row: { tags: [] },
          act: row => {
            component.startEdit(row, 'tag');
            component.commitTag(row, { type: 'blur', target: { value: 'lunch' } } as unknown as Event);
          },
          titled: '已在「Coffee Shop」新增標籤 lunch',
        },
        {
          event: 'a removed tag',
          row: { tags: ['lunch'] },
          act: row => component.removeTag(row, 'lunch'),
          titled: '已從「Coffee Shop」移除標籤 lunch',
        },
        {
          event: 'a withdrawn country',
          row: { location: { name: 'Shibuya', country: 'JP' } },
          act: row => component.setCountry(row, null),
          titled: '已從「Coffee Shop」移除國家',
        },
        {
          event: 'a removed location',
          row: { location: { name: 'Shibuya', country: 'JP' } },
          act: row => component.removeLocation(row),
          titled: '已從「Coffee Shop」移除地點',
        },
        {
          event: 'a removed row',
          row: {},
          act: row => component.removeRow(row),
          titled: '已移除「Coffee Shop」',
        },
        {
          event: 'a category the type flip moved',
          row: {},
          flip: true,
          act: row => component.toggleType(row),
          titled: '已將「Coffee Shop」的類別改為其他收入',
        },
      ];

      function say(row: CategorizedImportTransaction, flip: boolean, act: (row: CategorizedImportTransaction) => void): string {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('tc'));
        component.transactions = [row];
        component.categories = flip ? flipCatalogue() : [];
        fixture.detectChanges();
        act(row);
        expect(mockAnnouncer.announce).withContext('said once').toHaveBeenCalledTimes(1);
        return mockAnnouncer.announce.calls.mostRecent().args[0];
      }

      for (const { event, row, flip = false, act, titled } of events) {
        it(`announces ${event} on a titled row with its description in quotes (pin)`, () => {
          expect(say(makeRow(row), flip, act)).toBe(titled);
        });

        for (const blank of ['', '   ']) {
          it(`announces ${event} on a row whose description is ${JSON.stringify(blank)} by the stand-in, unquoted`, () => {
            // A hand-added row is born on the expense catch-all, so its first
            // flip always moves the category.
            const blankRow = flip
              ? { ...blankImportRow('blank', undefined, 'USD'), description: blank }
              : makeRow({ ...row, description: blank });
            const said = say(blankRow, flip, act);

            expect(said).toContain(catalogTranslator('tc', { strict: true })('import.untitledRow'));
            expect(said).withContext('a quotation mark round the stand-in').not.toMatch(QUOTATION_MARKS);
          });
        }
      }
    });
  });

  // #430 (P7): both currency menus end with an entry for a code the curated
  // list does not carry. The root MatDialog's open is spied, as removing a
  // row spies it: what is asserted here is which dialog is asked, where focus
  // goes back to, and that its answer takes the path a listed pick takes —
  // the dialog's own refusals are its own suite's. One case lets the real
  // dialog open, to prove the two ends meet.
  describe('a currency outside the curated list', () => {
    /**
     * The root MatDialog's open, spied as removing a row spies it: the cases
     * assert which dialog is asked, where focus goes back to and that its answer
     * takes a listed pick's path, the dialog's own refusals being its own suite's.
     */
    let open: jasmine.Spy;
    let answer: Subject<string | undefined>;

    const chip = (id: string) =>
      fixture.nativeElement.querySelector(`[data-row-id="${id}"] .currency-chip`) as HTMLButtonElement;
    const bulkTrigger = () => fixture.nativeElement.querySelector('.bulk-currency') as HTMLButtonElement;
    const current = (id: string) => component.transactions.find(t => t.id === id);
    const restoreFocus = () => (open.calls.mostRecent().args[1] as { restoreFocus?: unknown }).restoreFocus;

    beforeEach(() => {
      answer = new Subject<string | undefined>();
      open = spyOn(TestBed.inject(MatDialog), 'open').and.returnValue({ afterClosed: () => answer } as never);
    });

    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    // Every emission is handed back as the input, the loop the wizard runs.
    function render(rows: CategorizedImportTransaction[]): void {
      component.transactions = rows;
      component.categories = [];
      component.transactionsUpdated.subscribe(next => fixture.componentRef.setInput('transactions', next));
      fixture.detectChanges();
    }

    /** The lazy menu's items, which do not exist until it is opened. */
    function openMenu(trigger: HTMLElement): HTMLElement[] {
      trigger.click();
      fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'));
    }

    function chooseOther(trigger: HTMLElement): void {
      const items = openMenu(trigger);
      items[items.length - 1].click();
      fixture.detectChanges();
    }

    function reply(code: string | undefined): void {
      answer.next(code);
      answer.complete();
      fixture.detectChanges();
    }

    it('ends the row\'s own menu with it, after every curated code', () => {
      render([makeRow({ id: 'a' })]);

      const labels = openMenu(chip('a')).map(item => item.textContent?.trim());

      expect(labels).toEqual(['USD · currencies.usd', 'currency.otherCurrency']);
    });

    it('sets the row to ISK through updateCurrency, blanking notice and all', () => {
      render([makeRow({ id: 'a', amount: 0.4 }), makeRow({ id: 'b' })]);
      const update = spyOn(component, 'updateCurrency').and.callThrough();

      chooseOther(chip('a'));

      expect(open).toHaveBeenCalledOnceWith(CurrencyCodeDialogComponent, jasmine.any(Object));
      expect(restoreFocus())
        .withContext('the entry leaves with its menu, so focus goes back to the chip itself')
        .toBe(chip('a'));

      reply('ISK');

      expect(update).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'a' }), 'ISK');
      expect(current('a')?.currency).toBe('ISK');
      expect(current('a')?.editedOnCard).toBeTrue();
      expect(current('b')?.currency).withContext('another row is not this menu\'s').toBe('USD');
      expect(chip('a').textContent).toContain('ISK');
      // 0.4 in a currency with no minor unit is nothing. NotificationService
      // is real in this describe, so its own announce lands on this spy.
      expect(mockAnnouncer.announce)
        .toHaveBeenCalledOnceWith('import.bulkCurrencyBlanked:{"count":1,"currency":"ISK"}', 'polite');
    });

    it('ends the bulk menu with it too, and sets every selected row through applyCurrencyToSelected', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'b', amount: 0.4 }), makeRow({ id: 'c', selected: false })]);
      const apply = spyOn(component, 'applyCurrencyToSelected').and.callThrough();

      const items = openMenu(bulkTrigger());
      expect(items.map(item => item.textContent?.trim())).toEqual(['USD · currencies.usd', 'currency.otherCurrency']);
      items[items.length - 1].click();
      fixture.detectChanges();

      expect(open).toHaveBeenCalledOnceWith(CurrencyCodeDialogComponent, jasmine.any(Object));
      expect(restoreFocus()).toBe(bulkTrigger());

      reply('ISK');

      expect(apply).toHaveBeenCalledOnceWith('ISK');
      expect(['a', 'b', 'c'].map(id => current(id)?.currency)).toEqual(['ISK', 'ISK', 'USD']);
      expect(mockAnnouncer.announce)
        .toHaveBeenCalledOnceWith('import.bulkCurrencyBlanked:{"count":1,"currency":"ISK"}', 'polite');
    });

    it('changes nothing when the dialog closes with no code', () => {
      render([makeRow({ id: 'a' })]);
      const emitted = emissions();

      chooseOther(chip('a'));
      reply(undefined);

      expect(emitted.length).toBe(0);
      expect(current('a')?.currency).toBe('USD');
    });

    it('applies the answer to the row as the batch holds it when the answer lands', () => {
      render([makeRow({ id: 'a' })]);
      chooseOther(chip('a'));
      // While the question is open the wizard can hand back a new object
      // under the same id — a re-check reconciling its verdict.
      fixture.componentRef.setInput('transactions', [makeRow({ id: 'a', duplicateOf: 'stored-1' })]);
      fixture.detectChanges();

      reply('ISK');

      expect(current('a')?.currency).toBe('ISK');
      expect(current('a')?.duplicateOf).withContext('the newer row, not the one the press captured').toBe('stored-1');
    });

    it('drops the answer for a row that left the batch while the question was open', () => {
      render([makeRow({ id: 'a' }), makeRow({ id: 'b' })]);
      chooseOther(chip('a'));
      fixture.componentRef.setInput('transactions', [current('b')!]);
      fixture.detectChanges();
      const emitted = emissions();

      reply('ISK');

      expect(emitted.length).toBe(0);
      expect(current('b')?.currency).toBe('USD');
    });

    it('opens the real dialog, and ISK typed there reaches the row', async () => {
      open.and.callThrough();
      render([makeRow({ id: 'a' })]);

      chooseOther(chip('a'));
      await fixture.whenStable();
      const dialog = document.querySelector('app-currency-code-dialog') as HTMLElement;
      expect(dialog).withContext('the dialog the entry opens').not.toBeNull();
      const input = dialog.querySelector('input') as HTMLInputElement;
      input.value = 'ISK';
      input.dispatchEvent(new Event('input'));
      (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(current('a')?.currency).toBe('ISK');
      expect(chip('a').textContent).toContain('ISK');
      expect(document.activeElement).withContext('focus back on the chip the menu hung from').toBe(chip('a'));
    });
  });

  // A category's glyph owes contrast to the surface it sits on, so a checked
  // or flagged card has to paint a surface the stylesheet declares, not a
  // tint of whatever happens to be under it.
  describe('the card\'s surface', () => {
    /** A computed colour as the whole channels it is painted in. */
    function rounded(computed: string): Rgb {
      const [r, g, b] = channels(computed).rgb;
      return [Math.round(r), Math.round(g), Math.round(b)];
    }

    it('paints a checked card on --surface-review-selected and a flagged one on --surface-review-duplicate, in both themes', () => {
      component.transactions = [
        makeRow({ id: 'checked', selected: true }),
        makeRow({ id: 'flagged', isDuplicate: true, duplicateOf: 'stored-1', selected: false }),
      ];
      component.categories = [];
      fixture.detectChanges();
      const card = (id: string) =>
        fixture.nativeElement.querySelector(`.transaction-card[data-row-id="${id}"]`) as HTMLElement;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          for (const [id, token] of [['checked', '--surface-review-selected'], ['flagged', '--surface-review-duplicate']]) {
            expect(card(id)).withContext(`${theme} ${id} card`).toBeTruthy();
            settleAnimations(document);
            expect(getComputedStyle(card(id)).backgroundColor)
              .withContext(`${theme} ${id} card's own fill`)
              .toBe(tokenValue(token, 'background-color'));
            expect(paintedBackground(card(id)))
              .withContext(`${theme} ${id} card as painted`)
              .toEqual(rounded(tokenValue(token, 'background-color')));
          }
        });
      }
    });

    // The category chip's glyph is corrected for every fill a card takes, so
    // it reads on each. A checked duplicate is in the set because in dark it
    // wears the checked card's fill rather than the flagged one's, and only
    // an unchecked card shows its hover fill: the checked and flagged fills
    // are declared after it.
    it('draws the category glyph at AA or better on an unchecked, a checked, a hovered and a flagged card, in both themes', () => {
      const probes = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color]) =>
        createCategory({ id: `probe-${scheme}`, name: `Probe ${scheme}`, color, type: 'expense' })
      );
      /**
       * Every fill a card takes. A checked duplicate is here because in dark it
       * wears the checked card's fill rather than the flagged one's, and only an
       * unchecked card shows the hover fill, since the checked and flagged fills
       * are declared after it.
       */
      const states = [
        ['unchecked', { selected: false }],
        ['checked', { selected: true }],
        ['hovered', { selected: false }],
        ['flagged', { isDuplicate: true, duplicateOf: 'stored-1', selected: false }],
        ['flagged and checked', { isDuplicate: true, duplicateOf: 'stored-1', selected: true }],
      ] as const;
      const cards = probes.flatMap(probe =>
        states.map(([state, row], i) => ({ id: `${probe.id}-${i}`, state, color: probe.color, row }))
      );
      component.transactions = cards.map(({ id, row }, i) =>
        makeRow({ id, suggestedCategoryId: probes[Math.floor(i / states.length)].id, ...row })
      );
      component.categories = probes;
      fixture.detectChanges();
      const card = (id: string) =>
        fixture.nativeElement.querySelector(`.transaction-card[data-row-id="${id}"]`) as HTMLElement;
      const hovered = hoverValue(card(cards[2].id), '.transaction-card', 'background');
      expect(hovered).withContext('the hover rule').toBe('var(--surface-hover)');

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          fixture.detectChanges();
          for (const { id, state, color } of cards) {
            const glyph = card(id).querySelector('.category-icon') as HTMLElement;
            expect(glyph).withContext(`${id} glyph`).toBeTruthy();
            if (state === 'hovered') card(id).style.background = hovered;
            try {
              expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                .withContext(`${scheme} ${color} on the ${state} card`)
                .toBeGreaterThanOrEqual(4.5);
            } finally {
              card(id).style.background = '';
            }
          }
        });
      }
    });
  });

  // The amber and the green the warning and success families are named for
  // are fills: under 2:1 and 2.2:1 on the light card and chip. So a flag, a
  // date the reviewer is asked about and an answered date read in their text
  // steps.
  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;
    const card = (id: string) =>
      fixture.nativeElement.querySelector(`.transaction-card[data-row-id="${id}"]`) as HTMLElement;
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };

    function render(rows: CategorizedImportTransaction[], attention: string[] = []): void {
      component.transactions = rows;
      component.categories = [];
      component.dateAttentionIds = new Set(attention);
      fixture.detectChanges();
    }

    // A flag is a graphic, so its floor is 3:1 (WCAG 1.4.11). The amount's
    // and the type's sit on the card itself, the date's and the currency's on
    // their chip.
    it('paints every doubted field\'s flag in --color-warning-text at 3:1 or better, on a plain, a checked and a flagged card, in both themes', () => {
      const doubted = { amount: 0.2, type: 0.2, date: 0.2 };
      render([
        makeRow({ id: 'plain', selected: false, fieldConfidence: doubted, currencyFellBack: true }),
        makeRow({ id: 'checked', selected: true, fieldConfidence: doubted, currencyFellBack: true }),
        makeRow({
          id: 'flagged', selected: false, isDuplicate: true, duplicateOf: 'stored-1',
          fieldConfidence: doubted, currencyFellBack: true,
        }),
      ]);
      const flags = [
        ['amount', '.amount-section .verify-flag'],
        ['date', '.date-chip .verify-flag'],
        ['currency', '.currency-chip .verify-flag'],
        ['type', '.type-toggle .verify-flag'],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const id of ['plain', 'checked', 'flagged']) {
            for (const [field, selector] of flags) {
              expectPainted(card(id).querySelector(selector), '--color-warning-text', `${theme} ${id} ${field} flag`, 3);
            }
          }
        });
      }
    });

    it('paints a date the reviewer is asked about in --color-warning-text at AA on its chip, in both themes', () => {
      render(
        [makeRow({ id: 'doubted', fieldConfidence: { date: 0.2 } }), makeRow({ id: 'another-day', date: yesterday() })],
        ['another-day']
      );
      const chips = [
        ['doubted', 'needs-verify'],
        ['another-day', 'not-today'],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const [id, mark] of chips) {
            const chip = card(id).querySelector('button.date-chip');
            expect(chip?.classList.contains(mark)).withContext(`${id} is marked ${mark}`).toBeTrue();
            expectPainted(chip, '--color-warning-text', `${theme} ${id} date`);
          }
        });
      }
    });

    // A date nobody doubts and a currency that did not fall back are plain
    // data: muted copy on the chip's own fill, on every card at rest.
    it('paints a resting date and currency chip in --text-muted at AA on the chip, in both themes', () => {
      render([makeRow({ id: 'resting', selected: false })]);
      const chips = ['button.date-chip', 'button.currency-chip'].map(selector => card('resting').querySelector(selector));
      for (const mark of ['needs-verify', 'not-today', 'reviewed', 'fell-back']) {
        expect(chips.some(chip => chip?.classList.contains(mark))).withContext(`no chip is marked ${mark}`).toBeFalse();
      }

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(chips[0], '--text-muted', `${theme} resting date`);
          expectPainted(chips[1], '--text-muted', `${theme} resting currency`);
        });
      }
    });

    // The note button tints itself with the primary over whatever card it is
    // on, and an unchecked card under the pointer is the lightest fill that
    // tint lands on in dark. Dark raises the tint in a rule of its own, so
    // each theme's fill is read from the rule that paints it there.
    it('paints a hovered add-notes label in --color-primary-text at AA on a hovered unchecked card, in both themes', () => {
      render([makeRow({ id: 'plain', selected: false })]);
      const host = card('plain');
      const button = host.querySelector('.add-notes-btn') as HTMLElement;
      expect(button).withContext('the add-notes button').toBeTruthy();
      const cardFill = hoverValue(host, '.transaction-card', 'background');
      const ink = hoverValue(button, '.add-notes-btn', 'color');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const tint = hoverValue(button, theme === 'dark' ? '.dark-theme' : '.add-notes-btn', 'background');
          host.style.background = cardFill;
          button.style.color = ink;
          button.style.background = tint;
          try {
            settleAnimations(document);
            expectPainted(button.querySelector('span'), '--color-primary-text', `${theme} hovered add-notes label`);
          } finally {
            host.style.background = '';
            button.style.color = '';
            button.style.background = '';
          }
        });
      }
    });

    // The add-row button wears the same tint, but in the footer under the
    // list, so what is under the tint is the table's own card fill.
    it('paints a hovered add-row label and icon in --color-primary-text on the table, in both themes', () => {
      render([makeRow({ id: 'plain', selected: false })]);
      const button = fixture.nativeElement.querySelector('.list-footer .add-row') as HTMLElement;
      expect(button).withContext('the add-row button').toBeTruthy();
      const ink = hoverValue(button, '.add-row', 'color');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const tint = hoverValue(button, theme === 'dark' ? '.dark-theme' : '.add-row', 'background');
          button.style.color = ink;
          button.style.background = tint;
          try {
            settleAnimations(document);
            expectPainted(button.querySelector('span'), '--color-primary-text', `${theme} hovered add-row label`);
            expectPainted(button.querySelector('mat-icon'), '--color-primary-text', `${theme} hovered add-row icon`, 3);
          } finally {
            button.style.color = '';
            button.style.background = '';
          }
        });
      }
    });

    it('paints an answered date in --color-success-text, the date at AA and its check at 3:1 on its chip, in both themes', () => {
      render([makeRow({ id: 'answered', dateReviewed: true })]);
      const chip = card('answered').querySelector('button.date-chip');
      expect(chip?.classList.contains('reviewed')).withContext('the chip is marked answered').toBeTrue();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(chip, '--color-success-text', `${theme} answered date`);
          expectPainted(chip?.querySelector('mat-icon') ?? null, '--color-success-text', `${theme} its check`, 3);
        });
      }
    });

    // The badge's word is 12px copy, not large text, so its floor is AA. A
    // checked duplicate is in the set because in dark it wears the checked
    // card's fill rather than the flagged one's.
    it('paints the duplicate badge in --color-warning-text at AA on what it sits on, on an unchecked and a checked flagged card, in both themes', () => {
      render([
        makeRow({ id: 'flagged', selected: false, isDuplicate: true, duplicateOf: 'stored-1' }),
        makeRow({ id: 'flagged-checked', selected: true, isDuplicate: true, duplicateOf: 'stored-1' }),
      ]);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const id of ['flagged', 'flagged-checked']) {
            expectPainted(card(id).querySelector('.duplicate-badge'), '--color-warning-text', `${theme} ${id} duplicate badge`);
          }
        });
      }
    });
  });

  // The smoke walkthrough opens /import/file only with nothing picked, so no
  // axe pass there meets the review card. Its controls are swept here, over a
  // card carrying every kind of row the review shows: a plain one with a
  // place and a tag, one whose amount and date are doubted, a refund whose
  // type is, a duplicate, and one added by hand, in both schemes.
  describe('under the axe sweep', () => {
    function renderEveryKind(): void {
      component.transactions = [
        makeRow({ id: 'plain', location: { name: 'Shibuya' }, tags: ['coffee'] }),
        makeRow({ id: 'doubted', fieldConfidence: { amount: 0.6, date: 0.6 } }),
        makeRow({ id: 'refund', type: 'income', suggestedCategoryId: 'other_income', fieldConfidence: { type: 0.5 } }),
        makeRow({ id: 'duplicate', isDuplicate: true, duplicateOf: 'stored-1', selected: false }),
        blankImportRow('blank', undefined, 'USD'),
      ];
      component.categories = [];
      fixture.detectChanges();
    }

    for (const scheme of AUDIT_SCHEMES) {
      it(`finds nothing on a card of every kind of row, in the ${scheme} scheme`, async () => {
        renderEveryKind();
        expect(fixture.nativeElement.querySelectorAll('.transaction-card').length)
          .withContext('every row on the card')
          .toBe(5);

        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          fixture.detectChanges();
          const results = await withEveryCardShown(fixture.nativeElement, () => runAxe(fixture.nativeElement));
          expect(summarizeViolations(results)).toEqual([]);
        });
      });
    }

    /**
     * What holds words on a card, apart from any glyph beside them. The date
     * chip's day, the currency chip's code and the duplicate badge's word sit
     * in spans of their own: a bare text node beside a glyph cannot be
     * pointed at apart from it, and Karma serves no icon font, so axe reads
     * the glyph's ligature as text whose pass would hold the part by itself.
     */
    const WORDS = [
      '.description-text',
      '.amount-text',
      '.extra-text',
      '.date-chip-text',
      '.currency-chip-code',
      '.duplicate-label',
    ] as const;

    // Each part's pass is read back to its words (expectEachContrastScored):
    // one pass over the whole card held color-contrast as soon as any one
    // node there cleared it, whether or not the rest were measured.
    for (const scheme of AUDIT_SCHEMES) {
      it(`scores the words of each part of a card of every kind of row, in the ${scheme} scheme`, async () => {
        renderEveryKind();
        const root = fixture.nativeElement as HTMLElement;

        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          fixture.detectChanges();
          await withEveryCardShown(root, () =>
            expectEachContrastScored(WORDS.flatMap(part => {
              const nodes = [...root.querySelectorAll(part)];
              expect(nodes.length).withContext(`${part} is on the card`).toBeGreaterThan(0);
              return nodes.map((node, i) => [node, `${part} ${i + 1}`] as const);
            }))
          );
        });
      });
    }
  });
});

/**
 * Stands in for the wizard: it hands the card its rows and the account's
 * catalogue as signal reads, in the wizard's own order, and takes the rows
 * back on every emission. A row the card re-files while this host is being
 * checked is therefore bound straight back into it, the way the wizard's
 * own `onTransactionsUpdated` binds it.
 */
@Component({
  standalone: true,
  imports: [TransactionPreviewTableComponent],
  template: `
    <app-transaction-preview-table
      [transactions]="rows()"
      [categories]="categories()"
      (transactionsUpdated)="rows.set($event)" />
  `,
})
class CatalogueArrivalHostComponent {
  readonly rows = signal<CategorizedImportTransaction[]>([]);
  readonly categories = signal<Category[]>([]);
}

describe('TransactionPreviewTableComponent, its catalogue arriving after its rows', () => {
  let fixture: ComponentFixture<CatalogueArrivalHostComponent>;
  let host: CatalogueArrivalHostComponent;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;

  const makeRow = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
    id: 'txn1',
    description: 'Coffee Shop',
    amount: 5.5,
    currency: 'USD',
    date: new Date('2024-01-15'),
    type: 'expense',
    suggestedCategoryId: 'food',
    categoryConfidence: 0.9,
    isDuplicate: false,
    selected: true,
    ...overrides,
  });
  const filed = (row: CategorizedImportTransaction) =>
    ({ type: row.type, category: row.suggestedCategoryId, grade: row.categoryConfidence });

  beforeEach(async () => {
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    await TestBed.configureTestingModule({
      imports: [CatalogueArrivalHostComponent],
      providers: [
        {
          // Echoes the key and its params, and answers the sentence separator
          // with en's own stop, as the describes above do.
          provide: TranslationService,
          useValue: { t: echoTranslation },
        },
        {
          provide: CurrencyService,
          useValue: {
            getSupportedCurrencies: () => [{ code: 'USD', nameKey: 'currencies.usd', symbol: '$' }],
            getCurrencyInfo: () => undefined,
            formatCurrency: (amount: number, code: string) => `${code} ${amount}`,
            canRepresentCurrency: () => true,
          },
        },
        {
          provide: CurrencyChoiceSessionService,
          useValue: jasmine.createSpyObj('CurrencyChoiceSessionService', ['remember', 'current', 'clear']),
        },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        provideNoMotion(),
        provideNativeDateAdapter(),
        // The host and the card are both OnPush, and the pass that follows a
        // check skips an OnPush view nothing marked. Exhaustive, it checks
        // every binding again, so one the card's emission left stale throws.
        provideCheckNoChangesConfig({ exhaustive: true }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CatalogueArrivalHostComponent);
    host = fixture.componentInstance;
  });

  it('files a row on its own side once the account\'s categories arrive after its rows painted, and says so once', () => {
    // The wizard's catalogue is a live read of its own, so the rows a camera
    // hands over can paint before it lands. With nothing to judge food by,
    // the income row keeps it; once the catalogue shows food is an expense
    // category, the row is filed on the income side's catch-all, as a flip
    // onto income would have filed it.
    host.rows.set([makeRow({ type: 'income', suggestedCategoryId: 'food', categoryConfidence: 0.8 })]);
    fixture.detectChanges();
    expect(filed(host.rows()[0]))
      .withContext('precondition: nothing yet shows food is on the other side')
      .toEqual({ type: 'income', category: 'food', grade: 0.8 });

    host.categories.set(flipCatalogue());
    // The card emits while the host is being checked. fixture.detectChanges
    // runs dev mode's checkNoChanges pass after the check, so a binding the
    // emission left stale behind the host would throw NG0100 here.
    expect(() => fixture.detectChanges())
      .withContext("the card emits while the host is checked: a binding its emission left stale throws NG0100 in dev mode's checkNoChanges pass")
      .not.toThrow();
    // A further check binds the same catalogue again, which says nothing more.
    fixture.detectChanges();

    expect(filed(host.rows()[0])).toEqual({ type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
    expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith('import.announceCategoriesRefiledOnLoad');
  });

  it('files rows on their sides silently when the categories arrive with the first binding', () => {
    // Nothing has painted yet, so there is no chip a reviewer saw move and
    // nothing to say: the card simply opens with each row on its side.
    host.rows.set([
      makeRow({ id: 'refund', type: 'income', suggestedCategoryId: 'food', categoryConfidence: 0.8 }),
      makeRow({ id: 'purchase' }),
    ]);
    host.categories.set(flipCatalogue());
    expect(() => fixture.detectChanges()).not.toThrow();

    expect(host.rows().map(filed)).toEqual([
      { type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE },
      { type: 'expense', category: 'food', grade: 0.9 },
    ]);
    expect(mockAnnouncer.announce).not.toHaveBeenCalled();
  });

  it('leaves the rows alone when the loaded catalogue changes again', () => {
    // A pin. Only the catalogue's arrival files rows: a catalogue that
    // changes after it has loaded (a category edited in another tab) is a
    // merge's re-file to guard, not a reason to move a chip under the
    // reviewer's hands.
    host.rows.set([makeRow({ type: 'income', suggestedCategoryId: 'shared', categoryConfidence: 0.8 })]);
    host.categories.set(flipCatalogue());
    fixture.detectChanges();
    expect(filed(host.rows()[0]))
      .withContext('precondition: a category serving both sides fits the income row')
      .toEqual({ type: 'income', category: 'shared', grade: 0.8 });

    host.categories.set(flipCatalogue().map(c => c.id === 'shared' ? { ...c, type: 'expense' as const } : c));
    fixture.detectChanges();

    expect(filed(host.rows()[0])).toEqual({ type: 'income', category: 'shared', grade: 0.8 });
    expect(mockAnnouncer.announce).not.toHaveBeenCalled();
  });

  it('emits nothing when every row already sits on its side', () => {
    // A pin: an arrival that moves nothing hands the wizard nothing, so the
    // batch it holds is the very array it bound.
    host.rows.set([
      makeRow({ id: 'purchase' }),
      makeRow({ id: 'salary', type: 'income', suggestedCategoryId: 'salary', categoryConfidence: 0.95 }),
    ]);
    fixture.detectChanges();
    const before = host.rows();

    host.categories.set(flipCatalogue());
    fixture.detectChanges();

    expect(host.rows()).toBe(before);
    expect(mockAnnouncer.announce).not.toHaveBeenCalled();
  });

  it('brings that row\'s category back when it is flipped to the side the category fits', () => {
    // A pin. The arrival moved food off an income row the way a flip moves
    // it, so it remembers food the way a flip does: a reviewer who decides
    // the row was a purchase after all gets food back at its grade, not the
    // expense side's catch-all.
    host.rows.set([makeRow({ type: 'income', suggestedCategoryId: 'food', categoryConfidence: 0.8 })]);
    fixture.detectChanges();
    host.categories.set(flipCatalogue());
    fixture.detectChanges();
    expect(filed(host.rows()[0]))
      .withContext('precondition: the arrival filed the row on the income side')
      .toEqual({ type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });

    (fixture.nativeElement.querySelector('.type-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(filed(host.rows()[0])).toEqual({ type: 'expense', category: 'food', grade: 0.8 });
  });
});
