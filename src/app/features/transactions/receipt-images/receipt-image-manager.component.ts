import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';

import { TransactionService } from '../../../core/services/transaction.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import {
  ReceiptToNoteService,
  RECEIPT_TO_NOTE_AI_UNAVAILABLE,
  RECEIPT_TO_NOTE_NO_DETAILS,
  RECEIPT_TO_NOTE_DOWNLOAD_FAILED,
} from '../../../core/services/receipt-to-note.service';
import { TranslationService } from '../../../core/services/translation.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { openReceiptViewer } from '../receipt-viewer/receipt-viewer-dialog.component';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { LocaleDatePipe } from '../../../shared/pipes/locale-date.pipe';
import { LocaleCurrencyPipe } from '../../../shared/pipes/locale-currency.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { quotedTransactionName } from '../../../core/utils/transaction-display.utils';
import { Transaction, receiptImageSlots } from '../../../models';

/** One stored image of a transaction, addressed by its storage slot. */
interface ReceiptImage {
  url: string;
  slot: number;
}

/** A transaction and every image it holds — one group in the manager. */
interface ReceiptGroup {
  transaction: Transaction;
  images: ReceiptImage[];
}

/** Where a row stands among the rows its names would be shared with. */
interface PlaceAmongAlike {
  place: number;
  count: number;
}

/**
 * Newest first, and two rows of one moment by their ids: the service sorts
 * by date alone over a query ordered by receiptUrl, which a convert rewrites,
 * so without the tie-break two such rows could change places between two
 * openings and each would take the other's place in its names.
 */
function byDateThenId(a: ReceiptGroup, b: ReceiptGroup): number {
  return b.transaction.date.toMillis() - a.transaction.date.toMillis()
    || (a.transaction.id < b.transaction.id ? -1 : a.transaction.id > b.transaction.id ? 1 : 0);
}

/**
 * Lists every stored receipt image, grouped by transaction, so the user can
 * free up quota one image at a time: view an image, remove it, or convert it
 * into detailed note text (which also removes it). The quota counts images,
 * not transactions, so the housekeeping acts on images too — a per-group
 * remove-all keeps the bulk path for clearing a whole transaction.
 */
@Component({
  selector: 'app-receipt-image-manager',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    DialogHeaderComponent,
    LoadingSpinnerComponent,
    LocaleDatePipe,
    LocaleCurrencyPipe,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipt-image-manager.component.html',
  styleUrl: './receipt-image-manager.component.scss',
})
export class ReceiptImageManagerComponent implements OnInit {
  private dialogRef = inject(MatDialogRef<ReceiptImageManagerComponent>);
  private dialog = inject(MatDialog);
  private transactionService = inject(TransactionService);
  private receiptToNote = inject(ReceiptToNoteService);
  private translationService = inject(TranslationService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  quota = inject(ReceiptQuotaService);

  isLoading = signal(true);
  groups = signal<ReceiptGroup[]>([]);
  /** `${transactionId}:${slot}` keys with an in-flight remove/convert, plus
   * `${transactionId}:*` while a whole group is being cleared. Per-image so
   * converting one image does not lock its siblings. */
  busyKeys = signal<Set<string>>(new Set());

  usageText = computed(() => {
    const used = this.quota.imageCount()
      ?? this.groups().reduce((total, group) => total + group.images.length, 0);
    if (this.quota.hasUnlimitedImages()) {
      return this.translationService.t('receiptImages.usageUnlimited', { used });
    }
    return this.translationService.t('receiptImages.usage', {
      used,
      limit: this.quota.imageLimit(),
    });
  });

  /**
   * Each row that shares its name, the day it shows, its amount and its
   * currency with another, by transaction id: its place among them in the
   * list's order, and how many they are. Those rows' controls would
   * otherwise read alike. A row that is alone is not in it.
   */
  private placesAmongAlike = computed(() => {
    const alike = new Map<string, string[]>();
    for (const group of this.groups()) {
      const { id, amount, currency } = group.transaction;
      const day = this.dateOf(group);
      const key = JSON.stringify([
        this.quotedName(group), day.getFullYear(), day.getMonth(), day.getDate(), amount, currency,
      ]);
      alike.set(key, [...(alike.get(key) ?? []), id]);
    }
    const places = new Map<string, PlaceAmongAlike>();
    for (const ids of alike.values()) {
      if (ids.length < 2) continue;
      ids.forEach((id, index) => places.set(id, { place: index + 1, count: ids.length }));
    }
    return places;
  });

  async ngOnInit(): Promise<void> {
    try {
      const [transactions] = await Promise.all([
        this.transactionService.getTransactionsWithReceiptsOnce(),
        this.quota.refreshCount().catch(() => null),
      ]);
      this.groups.set(transactions
        .map(transaction => ({ transaction, images: receiptImageSlots(transaction) }))
        .sort(byDateThenId));
    } catch {
      this.notifications.error(this.translationService.t('receiptImages.loadFailed'));
    } finally {
      this.isLoading.set(false);
    }
  }

  isBusy(transactionId: string, slot?: number): boolean {
    const keys = this.busyKeys();
    return keys.has(`${transactionId}:*`)
      || (slot !== undefined && keys.has(`${transactionId}:${slot}`));
  }

  dateOf(group: ReceiptGroup): Date {
    return group.transaction.date.toDate();
  }

  /**
   * The transaction as remove-all, and each image's thumbnail alt, convert
   * and remove, name it, whose keys only tc quotes: its description in the
   * reader's own quotation marks, or the catalog's words for an untitled one,
   * bare (quotedTransactionName). The template reads it, which is why it is
   * protected.
   */
  protected quotedName(group: ReceiptGroup): string {
    return quotedTransactionName(group.transaction.description, (key, params) => this.translationService.t(key, params));
  }

  /**
   * A control's or an image's name, followed by its row's place among the
   * rows that would share it; a row that is alone keeps the name as it is.
   */
  protected nameAmongAlike(group: ReceiptGroup, name: string): string {
    const among = this.placesAmongAlike().get(group.transaction.id);
    return among ? this.translationService.t('receiptImages.amongAlike', { name, ...among }) : name;
  }

  /** Open the in-app viewer on one image, at the slot its thumbnail sits in. */
  openReceipt(group: ReceiptGroup, image: ReceiptImage): void {
    openReceiptViewer(this.dialog, { transaction: group.transaction, slot: image.slot });
  }

  async removeImage(group: ReceiptGroup, image: ReceiptImage): Promise<void> {
    const data: ConfirmDialogData = {
      title: this.translationService.t('receiptImages.removeOneConfirmTitle'),
      message: this.translationService.t('receiptImages.removeOneConfirmMessage'),
      confirmLabel: this.translationService.t('common.remove'),
      confirmColor: 'warn',
      icon: 'delete',
    };
    const confirmed = await firstValueFrom(
      this.dialog.open(ConfirmDialogComponent, { data }).afterClosed()
    );
    if (!confirmed) return;

    const id = group.transaction.id;
    this.setBusy(`${id}:${image.slot}`, true);
    try {
      await this.transactionService.removeReceiptAt(id, image.slot);
      this.dropImage(id, image.slot);
      this.notifications.success(this.translationService.t('receiptImages.removed'));
    } catch (error) {
      this.notifications.error(this.failedSave.words(error, this.translationService.t('receiptImages.removeFailed')));
    } finally {
      this.setBusy(`${id}:${image.slot}`, false);
    }
  }

  async removeAllImages(group: ReceiptGroup): Promise<void> {
    const count = group.images.length;
    const data: ConfirmDialogData = {
      title: this.translationService.t('receiptImages.removeAllConfirmTitle'),
      message: this.translationService.t('receiptImages.removeAllConfirmMessage', { count }),
      confirmLabel: this.translationService.t('common.remove'),
      confirmColor: 'warn',
      icon: 'delete',
    };
    const confirmed = await firstValueFrom(
      this.dialog.open(ConfirmDialogComponent, { data }).afterClosed()
    );
    if (!confirmed) return;

    const id = group.transaction.id;
    this.setBusy(`${id}:*`, true);
    try {
      await this.transactionService.removeAllReceipts(id);
      this.groups.update(list => list.filter(g => g.transaction.id !== id));
      this.notifications.success(
        this.translationService.t('receiptImages.removedAll', { count })
      );
    } catch (error) {
      this.notifications.error(this.failedSave.words(error, this.translationService.t('receiptImages.removeAllFailed', { count })));
    } finally {
      this.setBusy(`${id}:*`, false);
    }
  }

  /**
   * Turns one image into note text, which removes the image. The note that
   * comes back is carried onto the local row, so a second image of the same
   * transaction is appended to it, not to the note the dialog loaded with.
   */
  async convertToNote(group: ReceiptGroup, image: ReceiptImage): Promise<void> {
    const id = group.transaction.id;
    this.setBusy(`${id}:${image.slot}`, true);
    try {
      const note = await this.receiptToNote.convertReceiptToNote(
        group.transaction,
        image.slot
      );
      this.groups.update(list => list.map(g =>
        g.transaction.id === id
          ? { ...g, transaction: { ...g.transaction, note } }
          : g
      ));
      this.dropImage(id, image.slot);
      this.notifications.success(this.translationService.t('receiptImages.converted'));
    } catch (error) {
      this.notifications.error(this.convertErrorMessage(error));
    } finally {
      this.setBusy(`${id}:${image.slot}`, false);
    }
  }

  close(): void {
    this.dialogRef.close();
  }

  private convertErrorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    if (message === RECEIPT_TO_NOTE_AI_UNAVAILABLE) {
      return this.translationService.t('receiptImages.convertFailedNoAi');
    }
    if (message === RECEIPT_TO_NOTE_NO_DETAILS) {
      return this.translationService.t('receiptImages.convertFailedNoDetails');
    }
    if (message === RECEIPT_TO_NOTE_DOWNLOAD_FAILED) {
      return this.translationService.t('receiptImages.convertFailedDownload');
    }
    return this.failedSave.words(error, this.translationService.t('receiptImages.convertFailed'));
  }

  /** Drop one image from its group; a group with no images left leaves the list. */
  private dropImage(transactionId: string, slot: number): void {
    this.groups.update(list => list
      .map(group => group.transaction.id === transactionId
        ? { ...group, images: group.images.filter(image => image.slot !== slot) }
        : group)
      .filter(group => group.images.length > 0));
  }

  private setBusy(key: string, busy: boolean): void {
    this.busyKeys.update(keys => {
      const next = new Set(keys);
      if (busy) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}
