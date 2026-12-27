import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { Timestamp } from '@angular/fire/firestore';
import { Transaction, Category } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { RowSharingService } from '../../../core/services/row-sharing.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { TransactionRowComponent } from '../../../shared/components/transaction-row/transaction-row.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

@Component({
  selector: 'app-recent-transactions',
  standalone: true,
  imports: [
    RouterLink,
    MatCardModule,
    MatIconModule,
    EmptyStateComponent,
    LoadFailedComponent,
    LoadingSpinnerComponent,
    TransactionRowComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recent-transactions.component.html',
  styleUrl: './recent-transactions.component.scss',
})
export class RecentTransactionsComponent {
  /** Modern Angular 21: signal-based inputs */
  transactions = input<Transaction[]>([]);
  categories = input<Map<string, Category>>(new Map());
  /**
   * True when the read of the rows failed before it answered: the card says
   * so, with a Retry, where its rows or its empty state would stand, since
   * an empty list then means nothing was read, not that the account holds
   * no transaction.
   */
  loadFailed = input(false);
  /**
   * True while the read of the rows is out and none has answered, the first
   * one or a Retry's: the card draws a small spinner that says the recent
   * transactions are loading, since it has nothing read to call empty.
   * `loadFailed` is drawn over it.
   */
  loading = input(false);
  /** Retry was pressed: the page opens the read of the rows again. */
  retry = output<void>();

  private router = inject(Router);
  private rowSharing = inject(RowSharingService);
  private readonly shareTargets = toSignal(this.rowSharing.targets(), { initialValue: [] });

  /**
   * The account's live households, id to name, so a shared row carries the
   * same share chip here as on the transactions page.
   */
  readonly householdNames = computed(
    () => new Map(this.shareTargets().map(target => [target.householdId, target.name]))
  );

  onAddTransaction(): void {
    this.router.navigate(['/transactions'], { queryParams: { action: 'add' } });
  }

  onTransactionClick(transaction: Transaction): void {
    const date = transaction.date instanceof Timestamp
      ? transaction.date.toDate()
      : new Date(transaction.date as unknown as Date);
    this.router.navigate(['/transactions'], { queryParams: { date: dayKey(date) } });
  }
}
