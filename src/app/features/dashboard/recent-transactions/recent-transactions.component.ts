import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { Timestamp } from '@angular/fire/firestore';
import { Transaction, Category } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { RowSharingService } from '../../../core/services/row-sharing.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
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
    // Navigate to transactions page with add mode (SPA navigation, no full reload)
    this.router.navigate(['/transactions'], { queryParams: { action: 'add' } });
  }

  onTransactionClick(transaction: Transaction): void {
    const date = transaction.date instanceof Timestamp
      ? transaction.date.toDate()
      : new Date(transaction.date as unknown as Date);
    // A local day key, which the transactions page reads back with
    // parseDayKey. The two are exact inverses; a private copy of either half
    // is how the round trip came to write local and read UTC.
    this.router.navigate(['/transactions'], { queryParams: { date: dayKey(date) } });
  }
}
