import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';

import { ExportDialogComponent } from './export-dialog.component';
import { ExportService } from '../../../core/services/export.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { Transaction, Category } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { ThemeService } from '../../../core/services/theme.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyArcRecorded,
  expectBusyControl,
  accessibleDescription,
  accessibleName,
  atExtraLarge,
  catalogTranslationStub,
  catalogTranslator,
  expectGlyphInIconSlot,
  expectPainted,
  hoverValue,
  provideNoMotion,
  settleAnimations,
  withTheme,
  type ActionRowLook,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
  expectActionWordsHeld,
} from '../../../core/services/testing';

describe('ExportDialogComponent', () => {
  let component: ExportDialogComponent;
  let fixture: ComponentFixture<ExportDialogComponent>;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<ExportDialogComponent>>;
  let mockExportService: jasmine.SpyObj<ExportService>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;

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

  const mockTransactions: Transaction[] = [
    {
      id: 't1',
      userId: 'user1',
      type: 'expense',
      amount: 100,
      amountInBaseCurrency: 100,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'cat1',
      description: 'Groceries',
      date: Timestamp.fromDate(new Date(2024, 5, 15)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    }
  ];

  const mockDialogData = {
    transactions: mockTransactions,
    categories: mockCategories,
    dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
    currency: 'USD'
  };

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    mockExportService = jasmine.createSpyObj('ExportService', [
      'exportToCSV',
      'exportToPDF',
      'exportToJSON',
      'exportCategorySummaryCSV',
      'exportCategorySummaryPDF',
      'downloadBlob',
      'pdfPeriod'
    ]);
    mockExportService.pdfPeriod.and.returnValue('PDF-PERIOD');

    mockExportService.exportToCSV.and.returnValue(new Blob(['test'], { type: 'text/csv' }));
    mockExportService.exportToJSON.and.returnValue(new Blob(['{}'], { type: 'application/json' }));
    mockExportService.exportToPDF.and.returnValue(Promise.resolve(new Blob(['pdf'], { type: 'application/pdf' })));
    mockExportService.exportCategorySummaryCSV.and.returnValue(new Blob(['summary'], { type: 'text/csv' }));
    mockExportService.exportCategorySummaryPDF.and.returnValue(
      Promise.resolve(new Blob(['summary-pdf'], { type: 'application/pdf' }))
    );
    mockExportService.downloadBlobWithPicker = jasmine.createSpy('downloadBlobWithPicker').and.returnValue(Promise.resolve(true));

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t', 'getIntlLocale']);
    mockTranslationService.t.and.callFake((key: string, params?: Record<string, string | number>) => {
      const translations: Record<string, string> = {
        'reports.csvDescription': 'Export as spreadsheet',
        'reports.pdfDescription': 'PDF Report',
        'reports.jsonDescription': 'JSON Backup',
        'reports.summaryCsvDescription': 'Category totals as spreadsheet',
        'reports.summaryPdfDescription': 'Category totals as report'
      };
      return translations[key] || (key === 'common.dateRange' ? catalogTranslator('en')(key, params) : key);
    });
    mockTranslationService.getIntlLocale.and.returnValue('en-US');

    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['convert', 'amountInBase']);
    mockCurrencyService.convert.and.callFake((amount: number) => amount);
    mockCurrencyService.amountInBase.and.callFake((t: Transaction) => t.amount);

    await TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: mockDialogData },
        { provide: ExportService, useValue: mockExportService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(ExportDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should default to CSV format', () => {
      expect(component.selectedFormat).toBe('csv');
    });

    it('should have includeDetails as true by default', () => {
      expect(component.includeDetails).toBeTrue();
    });

    it('should not be exporting initially', () => {
      expect(component.isExporting()).toBeFalse();
    });
  });

  describe('computed properties', () => {
    it('should return transaction count', () => {
      expect(component.transactionCount).toBe(1);
    });

    it('should return date range label', () => {
      const label = component.dateRangeLabel;
      expect(label).toContain('6/1/2024');
      expect(label).toContain('6/30/2024');
    });
  });

  describe('format options', () => {
    it('should have 5 format options', () => {
      expect(component.formatOptions.length).toBe(5);
    });

    it('should include CSV option', () => {
      const csv = component.formatOptions.find(o => o.value === 'csv');
      expect(csv).toBeDefined();
      expect(csv?.label).toBe('CSV');
    });

    it('should include PDF option', () => {
      const pdf = component.formatOptions.find(o => o.value === 'pdf');
      expect(pdf).toBeDefined();
      expect(pdf?.label).toBe('PDF');
    });

    it('should include JSON option', () => {
      const json = component.formatOptions.find(o => o.value === 'json');
      expect(json).toBeDefined();
      expect(json?.label).toBe('JSON');
    });

    it('should include category summary CSV option', () => {
      const summary = component.formatOptions.find(o => o.value === 'summary-csv');
      expect(summary?.label).toBe('CSV');
      expect(summary?.icon).toBe('summarize');
      expect(summary?.description).toBe('Category totals as spreadsheet');
    });

    it('should include category summary PDF option', () => {
      const summary = component.formatOptions.find(o => o.value === 'summary-pdf');
      expect(summary?.label).toBe('PDF');
      expect(summary?.icon).toBe('analytics');
      expect(summary?.description).toBe('Category totals as report');
    });
  });

  describe('export', () => {
    it('should export CSV when selected', async () => {
      component.selectedFormat = 'csv';
      await component.export();

      expect(mockExportService.exportToCSV).toHaveBeenCalled();
      expect(mockExportService.downloadBlobWithPicker).toHaveBeenCalled();
      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should export JSON when selected', async () => {
      component.selectedFormat = 'json';
      await component.export();

      expect(mockExportService.exportToJSON).toHaveBeenCalled();
      expect(mockExportService.downloadBlobWithPicker).toHaveBeenCalled();
      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should export PDF when selected', async () => {
      component.selectedFormat = 'pdf';
      await component.export();

      expect(mockExportService.exportToPDF).toHaveBeenCalled();
      expect(mockExportService.downloadBlobWithPicker).toHaveBeenCalled();
      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should export the category summary CSV in the base currency', async () => {
      component.selectedFormat = 'summary-csv';
      await component.export();

      expect(mockExportService.exportCategorySummaryCSV)
        .toHaveBeenCalledWith(mockTransactions, 'USD');
      expect(mockExportService.downloadBlobWithPicker)
        .toHaveBeenCalledWith(jasmine.any(Blob), `category-summary-${dayKey(new Date())}.csv`);
      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it("should pass the export service's PDF period to the category summary PDF", async () => {
      component.selectedFormat = 'summary-pdf';
      await component.export();

      expect(mockExportService.exportCategorySummaryPDF)
        .toHaveBeenCalledWith(mockTransactions, 'USD', 'PDF-PERIOD');
      expect(mockExportService.downloadBlobWithPicker)
        .toHaveBeenCalledWith(jasmine.any(Blob), `category-summary-${dayKey(new Date())}.pdf`);
      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should keep the dialog open when the save picker is cancelled', async () => {
      mockExportService.downloadBlobWithPicker.and.returnValue(Promise.resolve(false));

      component.selectedFormat = 'summary-csv';
      await component.export();

      expect(mockDialogRef.close).not.toHaveBeenCalled();
      expect(component.isExporting()).toBeFalse();
    });

    it('should set isExporting to false after completion', async () => {
      await component.export();
      expect(component.isExporting()).toBeFalse();
    });

    it('offers Export enabled, with no description, over a set that holds rows', () => {
      const actions = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')
      );
      const exportButton = actions[actions.length - 1];

      expect(exportButton.getAttribute('aria-disabled')).toBeNull();
      expect(exportButton.disabled).toBeFalse();
      expect(exportButton.getAttribute('aria-describedby')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('.export-hint')).toBeNull();
    });

    it('hides the exporting spinner behind the visible label beside it', () => {
      component.isExporting.set(true);
      fixture.detectChanges();

      const spinner = fixture.nativeElement.querySelector('mat-spinner');
      expect(spinner?.getAttribute('aria-hidden')).toBe('true');
    });
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;

    /** The format options once the group has taken its default, the chosen one first. */
    async function formats(): Promise<{ chosen: HTMLElement; other: HTMLElement }> {
      await fixture.whenStable();
      fixture.detectChanges();
      const options = Array.from(fixture.nativeElement.querySelectorAll('.format-option')) as HTMLElement[];
      const chosen = options.find(option => option.classList.contains('mat-mdc-radio-checked'));
      const other = options.find(option => !option.classList.contains('mat-mdc-radio-checked'));
      expect(chosen).withContext('the chosen format').toBeTruthy();
      expect(other).withContext('a format not chosen').toBeTruthy();
      return { chosen: chosen!, other: other! };
    }

    it("paints the chosen format's description in --text-secondary at AA on its tint, in both themes", async () => {
      const { chosen } = await formats();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(chosen.querySelector('.option-description'), '--text-secondary', `${theme} chosen description`);
        });
      }
    });

    it("paints a hovered format's description in --text-secondary at AA on its tint, in both themes", async () => {
      const { other } = await formats();
      const content = other.querySelector('.option-content') as HTMLElement;
      const description = other.querySelector('.option-description') as HTMLElement;
      const tint = hoverValue(content, '.option-content', 'background');
      const ink = hoverValue(description, '.option-description', 'color');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          content.style.background = tint;
          description.style.color = ink;
          try {
            expectPainted(description, '--text-secondary', `${theme} hovered description`);
          } finally {
            content.style.background = '';
            description.style.color = '';
          }
        });
      }
    });

    it('reads the summary line in --text-muted at AA on its panel, in both themes', () => {
      const lines = Array.from(fixture.nativeElement.querySelectorAll('.export-info .info-item span')) as HTMLElement[];
      expect(lines.length).withContext('the count and the date range').toBe(2);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          lines.forEach((line, i) => expectPainted(line, '--text-muted', `${theme} summary ${i + 1}`));
        });
      }
    });

    it('paints the summary icons in --text-muted at 3:1 or better on the panel, in both themes', () => {
      const icons = Array.from(fixture.nativeElement.querySelectorAll('.export-info .info-item mat-icon')) as HTMLElement[];
      expect(icons.length).withContext('one icon per summary line').toBe(2);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          icons.forEach((icon, i) => expectPainted(icon, '--text-muted', `${theme} summary icon ${i + 1}`, 3));
        });
      }
    });

    it('strokes the exporting spinner in the colour of the label beside it, in both themes', () => {
      component.isExporting.set(true);
      fixture.detectChanges();

      const label = fixture.nativeElement.querySelector('mat-dialog-actions .btn-spinner')
        ?.closest('.mdc-button__label') as HTMLElement | null;
      const circles = Array.from(
        fixture.nativeElement.querySelectorAll('.btn-spinner circle')
      ) as SVGCircleElement[];
      expect(label).withContext('the export button label').toBeTruthy();
      expect(circles.length).withContext('spinner circles').toBeGreaterThan(0);

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          const ink = getComputedStyle(label as HTMLElement).color;
          for (const circle of circles) {
            expect(getComputedStyle(circle).stroke).withContext(`${theme} spinner stroke`).toBe(ink);
          }
        });
      }
    });
  });

  describe('the Export button', () => {
    const exportButton = () =>
      fixture.nativeElement.querySelector('mat-dialog-actions button[color="primary"]') as HTMLElement;

    for (const scale of [1, 1.3]) {
      it(`holds its glyph in the icon slot, level with its words, at text size ${scale}`, () => {
        if (scale === 1.3) atExtraLarge(fixture);
        expectGlyphInIconSlot(fixture.nativeElement, exportButton(), `Export at ${scale}`);
        expect(exportButton().querySelector('mat-icon')?.textContent?.trim()).toBe('download');
      });
    }

    it('names the button by its words alone', () => {
      expect(accessibleName(exportButton())).toBe('common.export');
    });

    it('shows no glyph while it exports, the spinner first in the label before the words', () => {
      component.isExporting.set(true);
      fixture.detectChanges();

      const label = exportButton().querySelector('.mdc-button__label') as HTMLElement;
      const spinner = exportButton().querySelector('.btn-spinner') as HTMLElement;
      expect(exportButton().querySelector('mat-icon')).toBeNull();
      expect(spinner.parentElement).toBe(label);
      expect(label.firstElementChild).toBe(spinner);
      expect(label.textContent?.trim()).toBe('reports.exporting');
    });

    it('says it is busy while it exports, its spinner taking no focus', async () => {
      expect(exportButton().getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

      component.isExporting.set(true);
      fixture.detectChanges();

      await expectBusyControl(exportButton(), 'reports.exporting', 'the Export button');
    }, BUSY_CONTROL_TIMEOUT_MS);

    it("draws its arc, in the label's colour, on the disabled fill at the contrast recorded for it", () => {
      (fixture.nativeElement as HTMLElement).style.backgroundColor = 'var(--mat-sys-surface)';
      component.isExporting.set(true);
      fixture.detectChanges();

      expectBusyArcRecorded(
        TestBed.inject(ThemeService),
        exportButton() as HTMLButtonElement,
        () => fixture.detectChanges(),
        'the Export button',
        { light: 2.23, dark: 2.87 }
      );
    });
  });

  describe('cancel', () => {
    it('should close dialog with false', () => {
      component.cancel();
      expect(mockDialogRef.close).toHaveBeenCalledWith(false);
    });
  });

  describe('the report PDF, built from the base-currency snapshot', () => {
    let snapshotComponent: ExportDialogComponent;
    let snapshotFixture: ComponentFixture<ExportDialogComponent>;
    let snapshotDialogRef: jasmine.SpyObj<MatDialogRef<ExportDialogComponent>>;
    let snapshotExportService: jasmine.SpyObj<ExportService>;
    let snapshotCurrencyService: jasmine.SpyObj<CurrencyService>;
    let snapshotData: typeof mockDialogData;

    const snapshotTransactions: Transaction[] = [
      {
        id: 't2',
        userId: 'user1',
        type: 'expense',
        amount: 100,
        amountInBaseCurrency: 150,
        exchangeRate: 1.5,
        currency: 'EUR',
        categoryId: 'cat1',
        description: 'Dinner',
        date: Timestamp.fromDate(new Date(2024, 5, 15)),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        isRecurring: false,
      },
    ];

    beforeEach(async () => {
      TestBed.resetTestingModule();

      snapshotDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
      snapshotExportService = jasmine.createSpyObj('ExportService', ['exportToPDF', 'downloadBlobWithPicker', 'pdfPeriod']);
      snapshotExportService.exportToPDF.and.returnValue(Promise.resolve(new Blob(['pdf'], { type: 'application/pdf' })));
      snapshotExportService.downloadBlobWithPicker = jasmine.createSpy('downloadBlobWithPicker').and.returnValue(Promise.resolve(true));

      snapshotCurrencyService = jasmine.createSpyObj('CurrencyService', ['convert', 'amountInBase']);
      snapshotCurrencyService.convert.and.callFake((amount: number) => amount * 2);
      snapshotCurrencyService.amountInBase.and.callFake((t: Transaction) => t.amountInBaseCurrency);

      snapshotData = {
        transactions: snapshotTransactions,
        categories: mockCategories,
        dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
        currency: 'USD',
      };

      await TestBed.configureTestingModule({
        imports: [ExportDialogComponent],
        providers: [
          { provide: MatDialogRef, useValue: snapshotDialogRef },
          { provide: MAT_DIALOG_DATA, useValue: snapshotData },
          { provide: ExportService, useValue: snapshotExportService },
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: CurrencyService, useValue: snapshotCurrencyService },
          { provide: AuthService, useValue: { currentUser: signal(null) } },
          provideNoMotion(),
        ],
        schemas: [NO_ERRORS_SCHEMA],
      }).compileComponents();

      snapshotFixture = TestBed.createComponent(ExportDialogComponent);
      snapshotComponent = snapshotFixture.componentInstance;
      snapshotFixture.detectChanges();
    });

    it("carries the stamped snapshot's total, not a live conversion", async () => {
      snapshotComponent.selectedFormat = 'pdf';
      await snapshotComponent.export();

      expect(snapshotCurrencyService.amountInBase).toHaveBeenCalledWith(snapshotTransactions[0], 'USD');
      const reportData = snapshotExportService.exportToPDF.calls.mostRecent().args[0];
      expect(reportData.summary.expense)
        .withContext('the stub doubles in convert(), so only the stamped snapshot gives 150')
        .toBe(150);
      expect(reportData.summary.byCategory).toEqual([{ categoryId: 'cat1', total: 150 }]);
    });

    it('ranks an exact tie in the summary by category id', async () => {
      snapshotData.transactions = [
        { ...snapshotTransactions[0], id: 't3', categoryId: 'cat2', amountInBaseCurrency: 80 },
        { ...snapshotTransactions[0], id: 't4', categoryId: 'cat1', amountInBaseCurrency: 80 },
      ];
      snapshotComponent.selectedFormat = 'pdf';
      await snapshotComponent.export();

      const reportData = snapshotExportService.exportToPDF.calls.mostRecent().args[0];
      expect(reportData.summary.byCategory).toEqual([
        { categoryId: 'cat1', total: 80 },
        { categoryId: 'cat2', total: 80 },
      ]);
    });
  });
});

describe('ExportDialogComponent, its count line in the words of each catalog', () => {
  async function countLine(locale: SupportedLocale, rows: number): Promise<string> {
    const transactions = Array.from({ length: rows }, (_, i) => ({ id: `t${i}` }) as Transaction);
    await TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            transactions,
            categories: [],
            dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
            currency: 'USD',
          },
        },
        { provide: ExportService, useValue: {} },
        { provide: CurrencyService, useValue: {} },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: TranslationService,
          useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.detectChanges();
    const line = (fixture.nativeElement as HTMLElement).querySelector('.info-item span');
    return line?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  const cases: readonly [SupportedLocale, number, string][] = [
    ['en', 1, '1 transaction'],
    ['en', 16, '16 transactions'],
    ['ja', 1, '1 件の取引'],
    ['ja', 16, '16 件の取引'],
    ['tc', 1, '1 筆交易'],
    ['tc', 16, '16 筆交易'],
  ];

  for (const [locale, rows, words] of cases) {
    it(`reads "${words}" over ${rows === 1 ? 'one row' : `${rows} rows`} in ${locale}`, async () => {
      expect(await countLine(locale, rows)).toBe(words);
    });
  }
});

describe('ExportDialogComponent, opened over no transactions', () => {
  let fixture: ComponentFixture<ExportDialogComponent>;
  let exportService: jasmine.SpyObj<ExportService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<ExportDialogComponent>>;

  async function render(locale: SupportedLocale): Promise<HTMLButtonElement> {
    exportService = jasmine.createSpyObj('ExportService', [
      'exportToCSV', 'exportToPDF', 'exportToJSON', 'exportCategorySummaryCSV', 'exportCategorySummaryPDF', 'downloadBlobWithPicker',
    ]);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    await TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            transactions: [],
            categories: [],
            dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
            currency: 'USD',
          },
        },
        { provide: ExportService, useValue: exportService },
        { provide: CurrencyService, useValue: {} },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: TranslationService,
          useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ExportDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const actions = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')
    );
    return actions[actions.length - 1];
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`holds its Export disabled yet focusable, with the reason shown and as its description, in ${locale}`, async () => {
      const exportButton = await render(locale);
      const reason = catalogTranslator(locale, { strict: true })('reports.exportNothing');

      expect(exportButton.getAttribute('aria-disabled')).toBe('true');
      expect(exportButton.disabled).withContext('natively disabled, which would take it out of the tab order').toBeFalse();
      exportButton.focus();
      expect(document.activeElement).withContext('focus').toBe(exportButton);

      const hint = document.getElementById(exportButton.getAttribute('aria-describedby') ?? '');
      expect(hint?.textContent?.trim()).withContext('the reason shown').toBe(reason);
      expect(hint?.getBoundingClientRect().height).withContext('the reason, drawn').toBeGreaterThan(0);
      expect(accessibleDescription(exportButton)).toBe(reason);
    });
  }

  it('exports nothing when its Export is pressed, or asked for in code', async () => {
    const exportButton = await render('en');

    exportButton.click();
    await fixture.componentInstance.export();

    expect(exportService.exportToCSV).not.toHaveBeenCalled();
    expect(exportService.downloadBlobWithPicker).not.toHaveBeenCalled();
    expect(fixture.componentInstance.isExporting()).toBeFalse();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('leaves Cancel as it was', async () => {
    await render('en');
    const cancel = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('mat-dialog-actions button');

    expect(cancel?.disabled).toBeFalse();
    cancel?.click();
    expect(dialogRef.close).toHaveBeenCalledOnceWith(false);
  });

  it('gives its actions the shared row and stacks them under the phone rule, its hint under the buttons at both widths', async () => {
    await render('en');
    await readDialogActions(
      ExportDialogComponent,
      {
        data: {
          transactions: [],
          categories: [],
          dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
          currency: 'USD',
        },
      },
      container => {
        const hintUnder = (look: ActionRowLook, width: string) => {
          const hint = look.others.find(child => child.className.includes('export-hint'));
          expect(hint).withContext(`${width}: the hint, drawn`).toBeDefined();
          if (!hint) return;
          const bottom = Math.max(...look.buttons.map(button => button.top + button.height));
          expect(hint.top).withContext(`${width}: the hint, under the buttons`).toBeGreaterThanOrEqual(bottom);
          expect(Math.abs(hint.start)).withContext(`${width}: the hint, on the row's start edge`).toBeLessThan(0.5);
          expect(Math.abs(hint.width - look.contentWidth)).withContext(`${width}: the hint, the row's width`).toBeLessThan(0.5);
        };
        const wide = actionRowLook(container);
        expectSharedRow(wide, 'Export');
        hintUnder(wide, 'above 480px');
        const stacked = stackedLook(container);
        expectStacked(stacked, 'Export');
        hintUnder(stacked, 'under the phone rule');
      }
    );
  });

  for (const locale of ['ja', 'tc'] as const) {
    it(`holds its stroked Cancel and its Export to their words in ${locale}, in the runner's own CJK face: on one line of the row above 480px, and stacked in a 320px window`, async () => {
      await render(locale);
      await readDialogActions(
        ExportDialogComponent,
        {
          data: {
            transactions: [],
            categories: [],
            dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
            currency: 'USD',
          },
        },
        container => {
          expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
          expect(actionRowLook(container).buttons[0].text).toBe(catalogTranslator(locale, { strict: true })('common.cancel'));
          expectActionWordsHeld(container, `Export, ${locale}`);
        }
      );
    });
  }

  it('holds its way out to a stroked button beside the filled primary, while it exports too', async () => {
    await render('en');
    const data = {
      transactions: [],
      categories: [],
      dateRange: { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) },
      currency: 'USD',
    };
    await readDialogActions(ExportDialogComponent, { data }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
    await readDialogActions(ExportDialogComponent, { data }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).withContext('exporting').toEqual(['stroked', 'filled']);
    }, dialog => dialog.isExporting.set(true));
  });
});

describe("ExportDialogComponent, its period in the account's Date format", () => {
  const start = new Date(2026, 10, 1);
  const end = new Date(2026, 10, 30);
  const PINNED = {
    en: '11/01/2026 – 11/30/2026',
    ja: '11/01/2026〜11/30/2026',
    tc: '11/01/2026 至 11/30/2026',
  } as const;
  let exportService: jasmine.SpyObj<ExportService>;

  async function open(locale: SupportedLocale, dateFormat: string): Promise<ComponentFixture<ExportDialogComponent>> {
    exportService = jasmine.createSpyObj('ExportService', [
      'exportToPDF', 'exportCategorySummaryPDF', 'downloadBlobWithPicker', 'pdfPeriod',
    ]);
    exportService.exportToPDF.and.resolveTo(new Blob(['pdf'], { type: 'application/pdf' }));
    exportService.exportCategorySummaryPDF.and.resolveTo(new Blob(['pdf'], { type: 'application/pdf' }));
    exportService.downloadBlobWithPicker.and.resolveTo(true);
    exportService.pdfPeriod.and.returnValue('PDF-PERIOD');
    await TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            transactions: [{ id: 't1', type: 'expense', amount: 5, categoryId: 'cat1' } as Transaction],
            categories: [],
            dateRange: { start, end },
            currency: 'USD',
          },
        },
        { provide: ExportService, useValue: exportService },
        { provide: CurrencyService, useValue: { amountInBase: (t: Transaction) => t.amount } },
        {
          provide: TranslationService,
          useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] },
        },
        { provide: AuthService, useValue: { currentUser: signal({ preferences: { dateFormat } }) } },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`shows the two dates the filters show on MM/DD/YYYY, in ${locale}`, async () => {
      const fixture = await open(locale, 'MM/DD/YYYY');
      const dates = TestBed.inject(DateFormatService);

      expect(fixture.componentInstance.dateRangeLabel).toBe(PINNED[locale]);
      expect(fixture.componentInstance.dateRangeLabel).toBe(dates.formatRange(start, end));
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(PINNED[locale]);
    });

    it(`shows the language's own short dates on Automatic, in ${locale}`, async () => {
      const fixture = await open(locale, 'auto');
      const formats = TestBed.inject(LocaleFormatService);

      expect(fixture.componentInstance.dateRangeLabel).toBe(catalogTranslator(locale)('common.dateRange', {
        start: formats.formatDate(start, 'short'),
        end: formats.formatDate(end, 'short'),
      }));
    });
  }

  it("hands the report PDF the export service's period for the dialog's two dates", async () => {
    const fixture = await open('ja', 'MM/DD/YYYY');
    fixture.componentInstance.selectedFormat = 'pdf';

    await fixture.componentInstance.export();

    expect(exportService.pdfPeriod).toHaveBeenCalledWith(start, end);
    expect(exportService.exportToPDF.calls.mostRecent().args[0].period).toBe('PDF-PERIOD');
  });

  it("hands the category summary PDF the export service's period for the dialog's two dates", async () => {
    const fixture = await open('tc', 'MM/DD/YYYY');
    fixture.componentInstance.selectedFormat = 'summary-pdf';

    await fixture.componentInstance.export();

    expect(exportService.pdfPeriod).toHaveBeenCalledWith(start, end);
    expect(exportService.exportCategorySummaryPDF.calls.mostRecent().args[2]).toBe('PDF-PERIOD');
  });
});
