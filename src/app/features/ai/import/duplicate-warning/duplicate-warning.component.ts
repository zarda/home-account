import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { CategorizedImportTransaction, DuplicateCheck } from '../../../../models';
import { LocaleCurrencyPipe } from '../../../../shared/pipes/locale-currency.pipe';
import { DateFormatService } from '../../../../core/services/date-format.service';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { signedFigure, snapDisplayZero } from '../../../../core/utils/money-display.utils';

export interface DuplicateInfo {
  transaction: CategorizedImportTransaction;
  check: DuplicateCheck;
}

@Component({
  selector: 'app-duplicate-warning',
  standalone: true,
  imports: [
    LocaleCurrencyPipe,
    MatExpansionModule,
    MatIconModule,
    MatButtonModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './duplicate-warning.component.html',
  styleUrl: './duplicate-warning.component.scss'
})
export class DuplicateWarningComponent {
  private dateFormat = inject(DateFormatService);

  @Input() duplicates: DuplicateInfo[] = [];
  @Output() excludeAll = new EventEmitter<void>();
  @Output() includeAll = new EventEmitter<void>();

  /**
   * A row's amount with its side's sign joined to it: + for income, - for an
   * expense, and none on an amount that shows as zero. `figure` is the amount
   * as the template's currency pipe wrote it, so the sign follows what the
   * reader sees.
   */
  signedAmount(transaction: CategorizedImportTransaction, figure: string): string {
    const sign = transaction.type === 'income' ? '+' : '-';
    return signedFigure(sign, snapDisplayZero(transaction.amount, transaction.currency), figure);
  }

  /** A row's date as the filters write one: the account's Date format. */
  formatDate(date: Date): string {
    return this.dateFormat.formatDate(date);
  }

  getMatchIcon(matchType: DuplicateCheck['matchType']): string {
    switch (matchType) {
      case 'exact':
        return 'error';
      case 'likely':
        return 'warning';
      case 'possible':
        return 'help';
      case 'within_batch':
        return 'content_copy';
      case 'recurring_occurrence':
        return 'autorenew';
      default:
        return 'info';
    }
  }

  /**
   * Translation key for a match type.
   *
   * Returning a key rather than a string is what lets `check-i18n.mjs` see
   * these at all — it matches keys next to the translate pipe, so the English
   * literals this used to return were invisible to every i18n check the repo
   * has, and stayed untranslated in ja and tc without anything noticing.
   */
  getMatchLabelKey(matchType: DuplicateCheck['matchType']): string {
    switch (matchType) {
      case 'exact':
        return 'import.matchExact';
      case 'likely':
        return 'import.matchLikely';
      case 'possible':
        return 'import.matchPossible';
      case 'within_batch':
        return 'import.matchWithinBatch';
      case 'recurring_occurrence':
        return 'import.matchRecurringOccurrence';
      default:
        return 'import.matchUnknown';
    }
  }

  onExcludeAll(): void {
    this.excludeAll.emit();
  }

  onIncludeAll(): void {
    this.includeAll.emit();
  }
}
