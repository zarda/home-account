import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';

import { ImportHistoryService } from '../../../../core/services/import-history.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { DateFormatService } from '../../../../core/services/date-format.service';
import { StaleReadsService } from '../../../../core/services/stale-reads.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CurrencyService } from '../../../../core/services/currency.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ImportError, ImportHistory, ImportFileType, ImportStatus, LLMProvider, ReceiptEngine, ReceiptFailureClass, baseCurrencyOf } from '../../../../models';
import { importFailureKey, wholeImportFailureKey } from '../../../../core/utils/import-review.utils';
import { signedFigure } from '../../../../core/utils/money-display.utils';
import {
  AI_CLOUD_UNAVAILABLE,
  AI_NO_PROVIDER,
  AI_QUEUE_WRITE_FAILED,
  AI_QUEUE_WRITE_PARTIAL,
  parseAIError,
} from '../../../../core/utils/ai-error.utils';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../../shared/components/load-failed/load-failed.component';
import { readFailed } from '../../../../core/utils/firebase-error.utils';
import { LoadingSpinnerComponent } from '../../../../shared/components/loading-spinner/loading-spinner.component';
import { FailedSaveWordsService } from '../../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { LLM_PROVIDER_NAMES } from '../../../../core/config/llm-providers';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
} from '../../../../shared/utils/focus-when-rendered';

/**
 * A failed receipt attempt's error line, a sentence per failure class.
 *
 * The record stores the attempt's English (`classifyReceiptFailure`) next to
 * its class. Where that English is one of the app's own sentences, the line
 * reads it back to its own key (`OWN_SENTENCE_KEYS`); otherwise the class is
 * what is read. Most classes already had a sentence in the catalog; server
 * and timeout had only the short label the failure line above the list uses,
 * and got one of their own.
 */
export const FAILURE_SENTENCE_KEYS: Record<ReceiptFailureClass, string> = {
  rate_limit: 'import.errorHintRateLimit',
  auth: 'import.errorInvalidKey',
  network: 'errors.network',
  quota: 'import.errorHintQuota',
  server: 'import.errorServer',
  timeout: 'import.errorTimeout',
  incomplete: 'import.errorAnswerIncomplete',
  no_provider: 'import.errorNoProvider',
  nothing_extracted: 'import.noTransactionsFoundDescription',
  queue_write: 'import.errorQueueWrite',
  unknown: 'import.errorProcessingFailed',
};

/**
 * The classifier's sentence for each failure the app raises itself, mapped
 * back to the key it hands the screen.
 *
 * A class is too coarse for these: a drain that failed with no provider
 * reachable is class network wherever the attempt could not know the
 * provider was absent — offline, before the keys were read, or on a record
 * written before such a drain was filed as no_provider — and its class's
 * sentence would tell the reader to check a connection that may well work.
 * Its own sentence says only that cloud AI was not reachable. Built from
 * `parseAIError`'s own answers, so a reworded sentence moves both sides at
 * once.
 */
export const OWN_SENTENCE_KEYS = new Map(
  [AI_NO_PROVIDER, AI_CLOUD_UNAVAILABLE, AI_QUEUE_WRITE_FAILED, AI_QUEUE_WRITE_PARTIAL]
    .map(code => parseAIError(new Error(code)))
    .map(parsed => [parsed.message, parsed.messageKey] as const)
);

/**
 * The catalog key one stored error line reads as, or null when nothing on
 * the line says what it is.
 *
 * Three shapes are recognised: a failed receipt attempt, by its own
 * sentence where the app wrote one and by the class on its record otherwise;
 * `failImport`'s whole-import error, on a failed record with no class and
 * nothing naming a row, by `wholeImportFailureKey`; and a row the confirm
 * loop refused, by what names the row — its id since rows were matched by
 * id, its description on every record the loop ever wrote — read through
 * the wizard's own `importFailureKey`. Only those last two read the line
 * through `importFailureFamily`. A line a restore or a write from
 * outside the app left in some other shape — one naming no row on a record
 * that did not fail, a row's with no message — is none of these: a reason
 * would misdescribe it, so the caller falls back to the stored message
 * rather than guess.
 *
 * Every key returned here comes from `FAILURE_SENTENCE_KEYS`,
 * `OWN_SENTENCE_KEYS` or the two failure tables in `import-review.utils`,
 * which are exported for the spec that checks each one resolves in the
 * catalog — the i18n gate cannot see a key a function returns. A new branch
 * adds its keys to a table rather than returning a literal.
 */
function errorLineKey(item: ImportHistory, error: ImportError): string | null {
  if (item.status === 'failed') {
    const own = OWN_SENTENCE_KEYS.get(error.message);
    if (own) return own;
    if (item.errorType) return FAILURE_SENTENCE_KEYS[item.errorType];
  }
  if (item.status === 'failed' && !item.errorType && !namesRow(error)) {
    return wholeImportFailureKey(error);
  }
  if (namesRow(error) && typeof error.message === 'string') {
    return importFailureKey(error);
  }
  return null;
}

/** Whether the error names the row it is about, by its id or by the description every record the loop ever wrote carries. */
function namesRow(error: ImportError): boolean {
  return error.transactionId !== undefined || error.originalValue !== undefined;
}

/**
 * Whether the import itself was refused, as `failImport` files it: a failed
 * record with no class, whose every error names no row.
 *
 * Its counts were never written. `failImport` stamps the status and the
 * error, and only `completeImport` writes `successCount` and the totals, so
 * a record whose completion was refused after the rows landed holds the 0
 * the record was opened with, and its error line says the transactions may
 * already be in the list. The card shows no figures for it: a 0 there would
 * be a count nothing took.
 *
 * Not a receipt attempt's failure, which has a class and where nothing
 * landed, and not a loop that refused its rows, whose errors name them and
 * whose counts were taken. A failed record with no error line says nothing
 * about how it ended, so its figures stay.
 */
export function isWholeImportFailure(item: ImportHistory): boolean {
  const errors = item.errors ?? [];
  return item.status === 'failed' && !item.errorType && errors.length > 0 && !errors.some(namesRow);
}

/**
 * Whether the record's counts were never written, so the card shows no
 * figures for it: a whole-import failure, or a record still pending. Only
 * `completeImport` writes the counts, and a record stays pending when its
 * completion was refused and the `failImport` after it was refused too or
 * never answered, or when the tab closed mid-write. Rows may have landed
 * either way, so the 0 it was opened with is a count nothing took.
 */
export function figuresUncounted(item: ImportHistory): boolean {
  return item.status === 'pending' || isWholeImportFailure(item);
}

/** The heading focus stands on while the read a Retry opened is out. */
const PAGE_HEADING = 'h1.page-title';

@Component({
  selector: 'app-import-history',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    EmptyStateComponent,
    LoadFailedComponent,
    PageHeaderComponent,
    CommonModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatChipsModule,
    MatMenuModule,
    FitTextDirective,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-history.component.html',
  styleUrl: './import-history.component.scss'
})
export class ImportHistoryComponent implements OnInit, OnDestroy {
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private staleReads = inject(StaleReadsService);
  private importHistoryService = inject(ImportHistoryService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private dateFormat = inject(DateFormatService);
  private currencyService = inject(CurrencyService);
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * The record a confirmed delete takes off the list, and its card's place
   * among the cards, from the confirm until the list comes back without it.
   */
  private readonly leaving = signal<{ id: string; index: number } | null>(null);

  /**
   * Set by a confirmed Clear history that went through, until the list has
   * come back empty and focus has been handed to the empty state.
   */
  private readonly cleared = signal(false);

  importHistory = signal<ImportHistory[]>([]);
  isLoading = signal(true);

  /**
   * Whether the history read failed before it answered (#564): the page says
   * so, with a Retry, in place of the empty state.
   */
  readonly loadFailed = signal(false);

  /** Bound as a field because the template cannot reach an imported function. */
  readonly figuresUncounted = figuresUncounted;

  private subscription?: Subscription;

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  constructor() {
    effect(() => {
      const leaving = this.leaving();
      if (!leaving || this.importHistory().some(item => item.id === leaving.id)) return;
      untracked(() => this.focusPastDeleted(leaving.index));
    });

    effect(() => {
      if (!this.cleared() || this.importHistory().length > 0) return;
      untracked(() => {
        this.cleared.set(false);
        focusWhenRendered(this.focus, ['app-empty-state button'], { onlyIfDropped: true });
      });
    });
  }

  ngOnInit(): void {
    this.loadHistory();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  /**
   * Opens the history read. A stop before its first answer that is a failure
   * (readFailed) is owned up to; a refusal or an abort is not, and a stop
   * after an answer leaves the page as it stood. `retried` marks the read a
   * Retry opened, whose landing hands focus on.
   */
  private loadHistory(retried = false): void {
    let answered = false;
    this.isLoading.set(true);
    this.subscription = this.importHistoryService.getImportHistory().subscribe({
      next: (history) => {
        const first = !answered;
        answered = true;
        this.importHistory.set(history);
        this.isLoading.set(false);
        if (first && retried) this.focusAfterRetry();
      },
      error: (error: unknown) => {
        this.loadFailed.set(!answered && readFailed(error));
        this.isLoading.set(false);
        if (!answered && retried) this.focusAfterRetry();
      }
    });
  }

  /**
   * The history read as the shell's *Refresh* and *Retry* reach it while it stands
   * failed: run again, on a new listener, as a first load runs.
   */
  private readonly failedHistory = this.staleReads.registerFailed({
    stands: () => this.loadFailed(),
    reopen: retried => {
      this.loadFailed.set(false);
      this.subscription?.unsubscribe();
      this.loadHistory(retried);
    },
  });

  /** Opens the history read again, and with it every other read of the app that stopped. */
  retry(): void {
    this.holdFocusOnHeading();
    this.staleReads.reopenStopped(this.failedHistory);
  }

  /**
   * Stands focus on the page's heading as the Retry leaves the page with
   * focus on it, until the read lands and hands focus on (focusAfterRetry).
   * Called before the read is opened: one that answers as it is subscribed
   * to queues both landings for one render, and they run in the order they
   * were queued. The heading stands above everything the read draws, so the
   * page is not scrolled to it. Focus the reader holds anywhere else stays
   * there.
   */
  private holdFocusOnHeading(): void {
    this.hold = holdFocusWhenRendered(this.focus, PAGE_HEADING, this.hold);
  }

  /**
   * The hold the last Retry made, for the landing of its read to end
   * (focusAfterRetry): it knows whether focus on the heading is still the
   * hold's or the reader's own, and where the press was made.
   */
  private hold: FocusHold | null = null;

  /**
   * Once the read a Retry opened has landed, focus, held on the page's
   * heading meanwhile, goes to the first card's first button; with no record, to
   * the empty state's Start import; and to the Retry again if the read
   * failed again. Focus the reader has put anywhere else stays there. Focus on the heading
   * moves on only while it is the hold's: a reader who went to the heading
   * themselves, or left it and came back, stays. A landing out of view is
   * focused where it stands, the page left with the reader, while the place
   * the Retry was pressed from is still in view.
   */
  private focusAfterRetry(): void {
    focusWhenRendered(this.focus, ['.history-list button', 'app-empty-state button', '.load-failed-landing'], {
      onlyIfDropped: true,
      held: this.hold,
    });
  }

  getStatusIcon(status: ImportStatus): string {
    switch (status) {
      case 'completed':
        return 'check_circle';
      case 'partial':
        return 'warning';
      case 'failed':
        return 'error';
      case 'processing':
        return 'hourglass_empty';
      default:
        return 'help';
    }
  }

  getStatusClass(status: ImportStatus): string {
    return status;
  }

  getStatusLabel(status: ImportStatus): string {
    switch (status) {
      case 'completed':
        return this.t('import.statusCompleted');
      case 'partial':
        return this.t('import.statusPartial');
      case 'failed':
        return this.t('import.statusFailed');
      case 'processing':
        return this.t('import.statusProcessing');
      default:
        return status;
    }
  }

  /**
   * fileType, not source: receipts and statement screenshots share
   * source 'image' and are exactly the two kinds worth telling apart.
   */
  getFileTypeLabel(fileType: ImportFileType): string {
    switch (fileType) {
      case 'receipt_image':
        return this.t('import.kindReceipt');
      case 'screenshot':
        return this.t('import.kindStatement');
      case 'bank_pdf':
        return this.t('import.kindPdf');
      case 'backup_json':
        return this.t('import.kindBackup');
      default:
        return this.t('import.kindCsv');
    }
  }

  getFileTypeIcon(fileType: ImportFileType): string {
    switch (fileType) {
      case 'receipt_image':
        return 'receipt_long';
      case 'screenshot':
        return 'photo_library';
      case 'bank_pdf':
        return 'picture_as_pdf';
      case 'backup_json':
        return 'settings_backup_restore';
      default:
        return 'table_view';
    }
  }

  /** The engine, and the pair when the preferred one lost. */
  getEngineLabel(item: { engine?: ReceiptEngine; fellBackFrom?: ReceiptEngine }): string {
    if (item.fellBackFrom === 'native') return this.t('import.engineCloudAfterNative');
    if (item.fellBackFrom === 'cloud') return this.t('import.engineNativeAfterCloud');
    return this.t(item.engine === 'native' ? 'import.engineNative' : 'import.engineCloud');
  }

  getEngineIcon(engine: ReceiptEngine): string {
    return engine === 'native' ? 'phone_iphone' : 'cloud';
  }

  /** Brand names are not translated. */
  getProviderLabel(provider: LLMProvider): string {
    return LLM_PROVIDER_NAMES[provider];
  }

  formatDuration(durationMs: number): string {
    if (durationMs < 1000) {
      return this.t('import.durationUnderOneSecond');
    }
    return this.t('import.durationSeconds', { seconds: Math.floor(durationMs / 1000) });
  }

  getFailureLabel(errorType: ReceiptFailureClass): string {
    const keys: Record<ReceiptFailureClass, string> = {
      rate_limit: 'import.failureRateLimit',
      auth: 'import.failureAuth',
      network: 'import.failureNetwork',
      quota: 'import.failureQuota',
      server: 'import.failureServer',
      timeout: 'import.failureTimeout',
      incomplete: 'import.failureIncomplete',
      no_provider: 'import.failureNoProvider',
      nothing_extracted: 'import.failureNothingExtracted',
      queue_write: 'import.failureQueueWrite',
      unknown: 'import.failureUnknown',
    };
    return this.t(keys[errorType]);
  }

  /** One line of a record's error list, in the reader's language where its shape allows (ADR 0036). */
  errorLine(item: ImportHistory, error: ImportError): string {
    const key = errorLineKey(item, error);
    return key ? this.t(key) : (error.message ?? '');
  }

  /**
   * The count the count tile's label is chosen by. Required by the type, but
   * not by `firestore.rules`, so a restore or a write from outside the app
   * can leave a record without one. en's label is a plural, which resolves
   * to nothing without a number and would read its catalog key, so such a
   * record reads the plural's other form, as the label before it did.
   */
  labelCount(item: ImportHistory): number {
    return item.successCount ?? 0;
  }

  /**
   * What a record is called, on its heading and in its buttons' names. One
   * made from several images since the count was kept reads the count and
   * its first image's name in the catalog's words, in the reader's language.
   * Every other record reads the name it was stored under, which for a
   * record of several images stored before then is an English sentence the
   * writer composed: no count can be read back out of it with certainty, so
   * it is left as stored.
   */
  recordName(item: ImportHistory): string {
    return item.imageCount !== undefined && item.imageCount > 1
      ? this.t('import.imagesRecordName', { count: item.imageCount, name: item.fileName })
      : item.fileName;
  }

  /**
   * A record's day and time as one string, for the names of its buttons:
   * the day as the header writes it (the account's Date format) and the time
   * in the active language, after one space, so a button names the record by
   * the date its header shows.
   */
  formatDate(timestamp: Timestamp): string {
    return this.dateFormat.formatDateTime(timestamp.toDate());
  }

  /** A record's day, as its header shows it before the time: in the account's Date format, as the filters write a date. */
  formatDay(timestamp: Timestamp): string {
    return this.dateFormat.formatDate(timestamp.toDate());
  }

  /**
   * A record's time of day, which its header keeps on one line: en writes
   * its period after a space, and a narrow header broke there, leaving AM
   * on a line of its own.
   */
  formatTimeOfDay(timestamp: Timestamp): string {
    return this.localeFormat.formatTime(timestamp.toDate());
  }

  /**
   * One side of a record's money, a line per currency it is in.
   *
   * A record written before `totalsByCurrency` holds one raw sum across
   * whatever currencies the batch carried, so the account's base is the least
   * wrong symbol for it — and the right one for the one-currency imports that
   * are nearly all of them. Either way the figure is formatted rather than
   * handed to the bare `currency` pipe, which defaulted every record to
   * dollars.
   *
   * Each line carries its side's sign, + for income and - for expenses,
   * joined to the figure through `signedFigure`, and a side with nothing on
   * it reads as a bare zero: a failed record with no rows read +$0.00 and
   * -$0.00.
   */
  totalLines(item: ImportHistory, kind: 'income' | 'expenses'): string[] {
    const base = baseCurrencyOf(this.authService.currentUser());
    const sign = kind === 'income' ? '+' : '-';
    const perCurrency = (item.totalsByCurrency ?? [])
      .filter(total => total[kind] > 0)
      .map(total => signedFigure(sign, total[kind], this.currencyService.formatCurrency(total[kind], total.currency)));
    if (perCurrency.length) return perCurrency;
    const legacy = (kind === 'income' ? item.totalIncome : item.totalExpenses) ?? 0;
    const amount = item.totalsByCurrency ? 0 : legacy;
    return [signedFigure(sign, amount, this.currencyService.formatCurrency(amount, base))];
  }

  /**
   * A record's size in the reader's language, through the formatter the
   * upload area's rows read too.
   */
  formatFileSize(bytes: number): string {
    return this.localeFormat.formatFileSize(bytes);
  }

  deleteHistory(item: ImportHistory): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('import.deleteHistory'),
        message: this.t('import.deleteHistoryConfirm'),
        confirmLabel: this.t('common.delete'),
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (confirmed) {
        this.leaving.set({ id: item.id, index: this.importHistory().findIndex(listed => listed.id === item.id) });
        try {
          await this.importHistoryService.deleteImportHistory(item.id);
          const message = this.t('import.historyDeleted');
          this.notifications.success(message);
        } catch (error) {
          const message = this.failedSave.words(error, this.t('import.deleteHistoryFailed'));
          this.notifications.error(message);
        }
      }
    });
  }

  /**
   * Hands focus on once a deleted record's card has left the list: to the
   * Delete of the card now in its place, else of the card before it, else to
   * the empty state's Start import. The confirm gives focus back to the
   * card's own Delete, which leaves with the card and drops focus to the
   * document; only then does it move, and focus the reader has put anywhere
   * else stays there.
   */
  private focusPastDeleted(index: number): void {
    this.leaving.set(null);
    const deleteOf = (place: number) => `.history-list > :nth-child(${place}) .record-delete`;
    focusWhenRendered(this.focus, [deleteOf(index + 1), deleteOf(index), 'app-empty-state button'], {
      onlyIfDropped: true,
    });
  }

  clearHistory(): void {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.t('import.clearHistory'),
        message: this.t('import.clearHistoryConfirm'),
        confirmLabel: this.t('common.delete'),
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().subscribe(async (confirmed) => {
      if (confirmed) {
        try {
          await this.importHistoryService.clearImportHistory();
          this.notifications.success(this.t('import.historyCleared'));
          this.cleared.set(true);
        } catch (error) {
          this.notifications.error(this.failedSave.words(error, this.t('import.clearHistoryFailed')));
        }
      }
    });
  }

  goBack(): void {
    this.router.navigate(['/settings']);
  }

  goToImport(): void {
    this.router.navigate(['/settings/import']);
  }

  /**
   * The menu's entries are positional — the record stores no per-row data —
   * so every id, however it arrives, opens the same way.
   */
  openTransaction(id: string): void {
    this.router.navigate(['/transactions'], { queryParams: { tx: id } });
  }
}
