import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { ExportService, ReportData } from '../../../core/services/export.service';
import { TranslationService } from '../../../core/services/translation.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { Transaction, Category } from '../../../models';
import { groupExpensesByCategory } from '../../../core/utils/transaction-aggregation.utils';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';

/**
 * 'summary-csv'/'summary-pdf' are per-category totals. Unrelated to
 * ExportOptions.format: 'summary', which is a lossy per-transaction row set.
 */
type ExportFormat = 'csv' | 'pdf' | 'json' | 'summary-csv' | 'summary-pdf';

interface ExportDialogData {
  transactions: Transaction[];
  categories: Category[];
  dateRange: { start: Date; end: Date };
  currency: string;
}

/** Numbers each dialog's Export reason, so its id is the only one in the document. */
let hintSeq = 0;

@Component({
  selector: 'app-export-dialog',
  standalone: true,
  imports: [
    DialogHeaderComponent,
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatRadioModule,
    MatCheckboxModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './export-dialog.component.html',
  styleUrl: './export-dialog.component.scss',
})
export class ExportDialogComponent {
  private dialogRef = inject(MatDialogRef<ExportDialogComponent>);
  private data = inject<ExportDialogData>(MAT_DIALOG_DATA);
  private exportService = inject(ExportService);
  private translationService = inject(TranslationService);
  private currencyService = inject(CurrencyService);
  private dateFormat = inject(DateFormatService);

  selectedFormat: ExportFormat = 'csv';
  includeDetails = true;
  isExporting = signal(false);

  get formatOptions() {
    return [
      {
        value: 'csv' as ExportFormat,
        label: 'CSV',
        description: this.translationService.t('reports.csvDescription'),
        icon: 'table_chart',
      },
      {
        value: 'pdf' as ExportFormat,
        label: 'PDF',
        description: this.translationService.t('reports.pdfDescription'),
        icon: 'picture_as_pdf',
      },
      {
        value: 'json' as ExportFormat,
        label: 'JSON',
        description: this.translationService.t('reports.jsonDescription'),
        icon: 'code',
      },
      {
        value: 'summary-csv' as ExportFormat,
        label: 'CSV',
        description: this.translationService.t('reports.summaryCsvDescription'),
        icon: 'summarize',
      },
      {
        value: 'summary-pdf' as ExportFormat,
        label: 'PDF',
        description: this.translationService.t('reports.summaryPdfDescription'),
        icon: 'analytics',
      },
    ];
  }

  get transactionCount(): number {
    return this.data.transactions.length;
  }

  /** The id of the line that says why Export is held, which the button names as its description. */
  readonly hintId = `export-dialog-hint-${++hintSeq}`;

  /**
   * The dialog was opened over no transactions, which the page's own Export refuses to do: its
   * Export is disabled yet focusable, with the reason beside it as its description, and exports
   * nothing.
   */
  get nothingToExport(): boolean {
    return this.transactionCount === 0;
  }

  /** The period the dialog exports, its two dates as the filters write them (the account's Date format). */
  get dateRangeLabel(): string {
    return this.dateFormat.formatRange(this.data.dateRange.start, this.data.dateRange.end);
  }

  /** The same period as a PDF prints it: see `ExportService.pdfPeriod`. */
  private get pdfPeriod(): string {
    return this.exportService.pdfPeriod(this.data.dateRange.start, this.data.dateRange.end);
  }

  async export(): Promise<void> {
    if (this.nothingToExport) return;
    this.isExporting.set(true);

    try {
      const now = new Date();
      const dateStr = dayKey(now);

      let success = false;
      switch (this.selectedFormat) {
        case 'csv':
          success = await this.exportCSV(dateStr);
          break;
        case 'pdf':
          success = await this.exportPDF(dateStr);
          break;
        case 'json':
          success = await this.exportJSON(dateStr);
          break;
        case 'summary-csv':
          success = await this.exportCategorySummaryCSV(dateStr);
          break;
        case 'summary-pdf':
          success = await this.exportCategorySummaryPDF(dateStr);
          break;
      }

      if (success) {
        this.dialogRef.close(true);
      }
    } catch (error) {
      console.error('Export failed:', error);
    } finally {
      this.isExporting.set(false);
    }
  }

  private async exportCSV(dateStr: string): Promise<boolean> {
    const blob = this.exportService.exportToCSV(
      this.data.transactions,
      {
        dateRange: this.data.dateRange,
        format: this.includeDetails ? 'detailed' : 'summary',
      }
    );
    return this.exportService.downloadBlobWithPicker(
      blob,
      `transactions-${dateStr}.csv`
    );
  }

  /**
   * Base-currency value of a transaction for the report totals below. Reads
   * the write-time snapshot (docs/money-snapshots.md) rather than converting
   * at today's rate, so this report and every other screen that reads the
   * same period's transactions total them the same way.
   */
  private toBaseCurrency(t: Transaction): number {
    return this.currencyService.amountInBase(t, this.data.currency);
  }

  private async exportPDF(dateStr: string): Promise<boolean> {
    const totalIncome = this.data.transactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + this.toBaseCurrency(t), 0);

    const totalExpense = this.data.transactions
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + this.toBaseCurrency(t), 0);

    const reportData: ReportData = {
      title: this.translationService.t('reports.pdfTitle'),
      period: this.pdfPeriod,
      transactions: this.data.transactions,
      summary: {
        income: totalIncome,
        expense: totalExpense,
        balance: totalIncome - totalExpense,
        transactionCount: this.data.transactions.length,
        byCategory: groupExpensesByCategory(this.data.transactions, t => this.toBaseCurrency(t)),
      },
      categories: this.data.categories,
      currency: this.data.currency,
    };

    const blob = await this.exportService.exportToPDF(reportData);
    return this.exportService.downloadBlobWithPicker(
      blob,
      `report-${dateStr}.pdf`
    );
  }

  private async exportJSON(dateStr: string): Promise<boolean> {
    const blob = this.exportService.exportToJSON({
      transactions: this.data.transactions,
      categories: this.data.categories,
      exportDate: new Date().toISOString(),
      version: '1.0',
    });
    return this.exportService.downloadBlobWithPicker(
      blob,
      `backup-${dateStr}.json`
    );
  }

  private async exportCategorySummaryCSV(dateStr: string): Promise<boolean> {
    const blob = this.exportService.exportCategorySummaryCSV(
      this.data.transactions,
      this.data.currency
    );
    return this.exportService.downloadBlobWithPicker(
      blob,
      `category-summary-${dateStr}.csv`
    );
  }

  private async exportCategorySummaryPDF(dateStr: string): Promise<boolean> {
    const blob = await this.exportService.exportCategorySummaryPDF(
      this.data.transactions,
      this.data.currency,
      this.pdfPeriod
    );
    return this.exportService.downloadBlobWithPicker(
      blob,
      `category-summary-${dateStr}.pdf`
    );
  }

  cancel(): void {
    this.dialogRef.close(false);
  }
}
