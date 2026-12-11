import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, WritableSignal, signal } from '@angular/core';

import { DuplicateWarningComponent, DuplicateInfo } from './duplicate-warning.component';
import { CategorizedImportTransaction, DuplicateCheck, User } from '../../../../models';
import en from '../../../../../assets/i18n/en.json';
import ja from '../../../../../assets/i18n/ja.json';
import tc from '../../../../../assets/i18n/tc.json';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { AuthService } from '../../../../core/services/auth.service';
import {
  createLocaleFormatStub,
  createTranslationStub,
  expectPainted,
  paintedBackground,
  paintedColor,
  provideNoMotion,
  ratio,
  tokenValue,
  withTheme,
} from '../../../../core/services/testing';

const mockDuplicateCheck: DuplicateCheck = {
  transactionId: 'txn1',
  isDuplicate: true,
  matchType: 'exact',
  existingTransactionId: 'existing1',
  confidence: 1.0
};

describe('DuplicateWarningComponent', () => {
  let component: DuplicateWarningComponent;
  let fixture: ComponentFixture<DuplicateWarningComponent>;

  const mockTransaction: CategorizedImportTransaction = {
    id: 'txn1',
    description: 'Test Transaction',
    amount: 100,
    currency: 'USD',
    date: new Date(),
    type: 'expense',
    suggestedCategoryId: 'food',
    categoryConfidence: 0.9,
    isDuplicate: true,
    selected: false
  };

  const mockDuplicates: DuplicateInfo[] = [
    { transaction: mockTransaction, check: mockDuplicateCheck }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DuplicateWarningComponent],
      providers: [{ provide: AuthService, useValue: { currentUser: signal<User | null>(null) } }, provideNoMotion()],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(DuplicateWarningComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(DuplicateWarningComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should have empty duplicates array initially', () => {
      expect(component.duplicates).toEqual([]);
    });
  });

  describe('getMatchIcon', () => {
    it('should return error icon for exact match', () => {
      expect(component.getMatchIcon('exact')).toBe('error');
    });

    it('should return warning icon for likely match', () => {
      expect(component.getMatchIcon('likely')).toBe('warning');
    });

    it('should return help icon for possible match', () => {
      expect(component.getMatchIcon('possible')).toBe('help');
    });

    it('should return the recurring icon for a posted occurrence', () => {
      expect(component.getMatchIcon('recurring_occurrence')).toBe('autorenew');
    });

    it('should return info icon for unknown match type', () => {
      expect(component.getMatchIcon('none')).toBe('info');
    });
  });

  describe('getMatchLabelKey', () => {
    const matchTypes: DuplicateCheck['matchType'][] =
      ['exact', 'likely', 'possible', 'recurring_occurrence', 'none'];

    it('maps each match type to its own key', () => {
      const keys = matchTypes.map(t => component.getMatchLabelKey(t));
      expect(keys).toEqual([
        'import.matchExact',
        'import.matchLikely',
        'import.matchPossible',
        'import.matchRecurringOccurrence',
        'import.matchUnknown',
      ]);
    });

    it('resolves every key in every locale', () => {
      for (const locale of [en, ja, tc]) {
        for (const type of matchTypes) {
          const leaf = component.getMatchLabelKey(type).split('.')[1];
          const value = (locale.import as Record<string, unknown>)[leaf];
          expect(value)
            .withContext(`${component.getMatchLabelKey(type)} is missing or empty`)
            .toBeTruthy();
        }
      }
    });
  });

  describe('onExcludeAll', () => {
    it('should emit excludeAll event', () => {
      spyOn(component.excludeAll, 'emit');

      component.onExcludeAll();

      expect(component.excludeAll.emit).toHaveBeenCalled();
    });
  });

  describe('onIncludeAll', () => {
    it('should emit includeAll event', () => {
      spyOn(component.includeAll, 'emit');

      component.onIncludeAll();

      expect(component.includeAll.emit).toHaveBeenCalled();
    });
  });

  describe('with duplicates', () => {
    beforeEach(() => {
      component.duplicates = mockDuplicates;
      fixture.detectChanges();
    });

    it('should have duplicates set', () => {
      expect(component.duplicates.length).toBe(1);
    });

    it('should have correct duplicate info', () => {
      expect(component.duplicates[0].transaction.description).toBe('Test Transaction');
      expect(component.duplicates[0].check.matchType).toBe('exact');
    });
  });
});

describe('DuplicateWarningComponent, through its own template', () => {
  let fixture: ComponentFixture<DuplicateWarningComponent>;
  let component: DuplicateWarningComponent;
  let authUser: WritableSignal<User | null>;

  function txn(overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction {
    return {
      id: 'txn1',
      description: 'Coffee Shop',
      amount: 12.5,
      currency: 'USD',
      date: new Date('2026-03-04T00:00:00Z'),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.9,
      isDuplicate: true,
      selected: false,
      ...overrides,
    };
  }

  function render(duplicates: DuplicateInfo[]): void {
    component.duplicates = duplicates;
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const items = () => Array.from(el().querySelectorAll('.duplicate-item')) as HTMLElement[];
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('.actions button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  beforeEach(async () => {
    authUser = signal<User | null>(null);
    await TestBed.configureTestingModule({
      imports: [DuplicateWarningComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: authUser } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}` },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DuplicateWarningComponent);
    component = fixture.componentInstance;
  });

  it('renders nothing when there is no duplicate to warn about', () => {
    render([]);

    expect(el().querySelector('.duplicate-warning')).toBeNull();
    expect(el().textContent?.trim()).toBe('');
  });

  it('counts the duplicates in the panel header', () => {
    render([
      { transaction: txn({ id: 'a' }), check: mockDuplicateCheck },
      { transaction: txn({ id: 'b' }), check: { ...mockDuplicateCheck, transactionId: 'b' } },
    ]);

    expect(text('mat-panel-title span')).toBe('import.duplicatesFound:{"count":2}');
    expect(text('.description')).toBe('import.duplicatesDescription');
    expect(items().length).toBe(2);
  });

  it('carries each row\'s own icon, label and confidence', () => {
    render([
      { transaction: txn({ id: 'a' }), check: { ...mockDuplicateCheck, matchType: 'exact', confidence: 1 } },
      {
        transaction: txn({ id: 'b' }),
        check: { ...mockDuplicateCheck, transactionId: 'b', matchType: 'possible', confidence: 0.62 },
      },
    ]);

    const [exact, possible] = items();
    expect(exact.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
    expect(exact.querySelector('.match-type')?.textContent?.trim()).toBe('import.matchExact');
    expect(exact.querySelector('.confidence')?.textContent?.trim()).toBe('(100%)');
    expect(exact.classList).toContain('exact');

    expect(possible.querySelector('mat-icon')?.textContent?.trim()).toBe('help');
    expect(possible.querySelector('.match-type')?.textContent?.trim()).toBe('import.matchPossible');
    expect(possible.querySelector('.confidence')?.textContent?.trim()).toBe('(62%)');
    expect(possible.classList).not.toContain('exact');
  });

  it('signs an expense negative and an income positive', () => {
    render([
      { transaction: txn({ id: 'a', type: 'expense', amount: 12.5 }), check: mockDuplicateCheck },
      {
        transaction: txn({ id: 'b', type: 'income', amount: 40 }),
        check: { ...mockDuplicateCheck, transactionId: 'b' },
      },
    ]);

    const [expense, income] = items();
    expect(expense.querySelector('.amount')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('-\u2060USD 12.50');
    expect(expense.querySelector('.amount')?.classList).not.toContain('income');
    expect(income.querySelector('.amount')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('+\u2060USD 40.00');
    expect(income.querySelector('.amount')?.classList).toContain('income');
  });

  it("joins its amount's sign to the figure, with no break opportunity between them, and signs no zero", () => {
    render([
      { transaction: txn({ id: 'a', type: 'expense', amount: 12.5 }), check: mockDuplicateCheck },
      { transaction: txn({ id: 'b', type: 'income', amount: 0 }), check: { ...mockDuplicateCheck, transactionId: 'b' } },
    ]);

    const [signed, zero] = items().map(item => item.querySelector('.amount')?.textContent?.trim());
    expect(signed).withContext('the sign, a word joiner, then the figure').toBe('-\u2060USD 12.50');
    expect(signed).withContext('no space after the sign').not.toMatch(/^-\s/);
    expect(zero).withContext('a zero reads bare').toBe('USD 0.00');
  });

  it('shows each row\'s description and date', () => {
    render([{ transaction: txn({ description: 'Corner Market' }), check: mockDuplicateCheck }]);

    expect(items()[0].querySelector('.description')?.textContent?.trim()).toBe('Corner Market');
    expect(items()[0].querySelector('.date')?.textContent?.trim()).toBe('2026-03-04');
  });

  it("writes a row's date in the account's stored Date format", () => {
    authUser.set({ preferences: { dateFormat: 'MM/DD/YYYY' } } as User);

    render([{ transaction: txn({ date: new Date(2026, 2, 4) }), check: mockDuplicateCheck }]);

    expect(items()[0].querySelector('.date')?.textContent?.trim()).toBe('03/04/2026');
  });

  it('emits from the two action buttons a user actually clicks', () => {
    const seen: string[] = [];
    component.excludeAll.subscribe(() => seen.push('exclude'));
    component.includeAll.subscribe(() => seen.push('include'));
    render([{ transaction: txn(), check: mockDuplicateCheck }]);

    button('import.excludeDuplicates')?.click();
    button('import.includeDuplicates')?.click();

    expect(seen).toEqual(['exclude', 'include']);
  });

  it('paints a likely and a possible match\'s icon in --color-warning-text at 3:1 or better on its row, in both themes', () => {
    render([
      { transaction: txn({ id: 'a' }), check: { ...mockDuplicateCheck, transactionId: 'a', matchType: 'likely' } },
      { transaction: txn({ id: 'b' }), check: { ...mockDuplicateCheck, transactionId: 'b', matchType: 'possible' } },
    ]);
    (el().querySelector('mat-expansion-panel-header') as HTMLElement).click();
    fixture.detectChanges();

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const warningText = tokenValue('--color-warning-text');
        for (const [index, kind] of (['likely', 'possible'] as const).entries()) {
          const icon = items()[index].querySelector(`mat-icon.match-${kind}`) as HTMLElement;
          expect(icon).withContext(`${theme} ${kind} icon`).toBeTruthy();
          expect(getComputedStyle(icon).color).withContext(`${theme} ${kind} icon`).toBe(warningText);
          expect(ratio(paintedColor(icon), paintedBackground(icon)))
            .withContext(`${theme} ${kind} icon on its row`)
            .toBeGreaterThanOrEqual(3);
        }
      });
    }
  });

  it('paints the panel header\'s glyph in --color-warning-text at 3:1 or better on the panel, in both themes', () => {
    render([{ transaction: txn(), check: mockDuplicateCheck }]);
    const icon = el().querySelector('.warning-panel .warning-icon') as HTMLElement;
    expect(icon).withContext('the header icon').toBeTruthy();

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        expectPainted(icon, '--color-warning-text', `${theme} header icon`, 3);
      });
    }
  });
});
