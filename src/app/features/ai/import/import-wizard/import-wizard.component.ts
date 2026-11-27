import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ErrorHandler, Injector, OnDestroy, OnInit, ViewChild, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, filter, from, tap } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatStepperModule, MatStepper } from '@angular/material/stepper';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';

import { AIImportService, AI_QUEUED_OFFLINE, IMPORT_NOT_STARTED, IMPORT_READBACK_FAILED } from '../../../../core/services/ai-import.service';
import { DuplicateDetectionService } from '../../../../core/services/duplicate-detection.service';
import { CategoryService } from '../../../../core/services/category.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { APP_STEPPER_INTL_PROVIDER } from '../../../../core/services/app-material-intl';
import { CurrencyService } from '../../../../core/services/currency.service';
import {
  CategorizedImportTransaction,
  ImportError,
  ImportResult,
  ImportSource,
  ImportFileType,
  ImportWarning,
  DuplicateCheck,
  MultiImageMetadata,
  ReceiptDoor
} from '../../../../models';

import { FileDropzoneComponent } from '../file-dropzone/file-dropzone.component';
import { TransactionPreviewTableComponent } from '../transaction-preview-table/transaction-preview-table.component';
import { DuplicateWarningComponent, DuplicateInfo } from '../duplicate-warning/duplicate-warning.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  NOTIFICATION_DURATION_MS,
  NotificationService,
  NotificationTone,
} from '../../../../core/services/notification.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import {
  ReceiptAttemptService,
  buildReceiptConfirmPayload,
  provenanceOf,
} from '../../../../core/services/receipt-attempt.service';
import { AnalyticsService } from '../../../../core/services/analytics.service';
import { ReceiptAttemptDiagnostics } from '../../../../core/services/ai-types';
import { RefusedShare, ShareIntakeService } from '../../../../core/services/share-intake.service';
import { AI_QUEUE_WRITE_PARTIAL } from '../../../../core/utils/ai-error.utils';
import { looksLikeImageFile } from '../../../../core/utils/file.utils';
import { errorCode } from '../../../../core/utils/firebase-error.utils';
import {
  ReviewNotices,
  importFailureKey,
  joinSentences,
  needsDateAnswer,
  reviewNoticesFrom,
  rowIsUnfilled,
  sumByCurrency,
  wholeImportFailureKey,
} from '../../../../core/utils/import-review.utils';

/**
 * How much longer a confirm round's notice stays up for each sentence past
 * its first. The round's outcome, the rows it set aside and the photos that
 * did not attach share one snackbar, and a tone's own duration is sized for
 * one sentence.
 */
const ROUND_NOTICE_MS_PER_EXTRA_SENTENCE = 2000;

/**
 * Where a sentence ends: at a full-width stop wherever it stands, since
 * Japanese and Chinese put no space after one, and at a Latin stop only
 * before whitespace or the end, so the dots inside a figure or a dotted
 * name end nothing.
 */
const SENTENCE_END = /[。！？]|[.!?](?=\s|$)/;

/** How many sentences a text holds, a last one without a stop included. */
function countSentences(text: string): number {
  return text.split(SENTENCE_END).filter(sentence => !!sentence.trim()).length;
}

@Component({
  selector: 'app-import-wizard',
  standalone: true,
  imports: [
    CommonModule,
    MatStepperModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    MatChipsModule,
    MatTooltipModule,
    FileDropzoneComponent,
    TransactionPreviewTableComponent,
    DuplicateWarningComponent,
    TranslatePipe
  ],
  // The stepper's hidden words in the account's language. Provided here, not
  // at the root: this is the only stepper in the app and it is lazily routed,
  // so listing them in app.config.ts would carry Material's stepper into the
  // initial bundle.
  providers: [APP_STEPPER_INTL_PROVIDER],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-wizard.component.html',
  styleUrl: './import-wizard.component.scss'
})
export class ImportWizardComponent implements OnInit, AfterViewInit, OnDestroy {
  private notifications = inject(NotificationService);
  private announcer = inject(AnnouncerService);
  private importService = inject(AIImportService);
  private duplicateService = inject(DuplicateDetectionService);
  private receiptAttempts = inject(ReceiptAttemptService);
  private analytics = inject(AnalyticsService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);
  private currencyService = inject(CurrencyService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private shareIntake = inject(ShareIntakeService);
  private destroyRef = inject(DestroyRef);
  private errorHandler = inject(ErrorHandler);
  private injector = inject(Injector);

  @ViewChild('stepper') stepper!: MatStepper;
  /**
   * Reached from `onReviewContinue` rather than through an output: a held
   * press has no change to emit, only a row on the card beneath this
   * component's own template to find and scroll to (#430).
   */
  table = viewChild(TransactionPreviewTableComponent);
  /**
   * Reached from `processFiles` and for shares rather than through a
   * binding: the zone keeps a list of its own, so the photos the offline
   * queue stored have to leave it as they leave this selection, and a shared
   * file has to join it as it joins this one.
   */
  dropzone = viewChild(FileDropzoneComponent);

  /**
   * JSON here is the backup door (importFromJSON) — the share sheet stays
   * shorter (share-intake.service.ts) since a share is never where a backup
   * comes from.
   */
  acceptedFileTypes = '.csv,.pdf,.png,.jpg,.jpeg,.webp,.json';

  /**
   * Flag to track if the review data arrived already extracted, via router
   * state, rather than through this wizard's own processFiles.
   */
  fromCamera = false;
  isMultiImage = false;
  private cameraImportResult: ImportResult | null = null;
  /**
   * A round of this wizard reached the history record, so rows may have
   * landed: the handed-over review, which still holds them, must not go back
   * into the history entry after a later round that never started.
   */
  private recordReached = false;
  /**
   * Which door actually ran the extraction the state carries — the camera
   * dialog's own capture by default, since it is the door that predates
   * this field; a producer that is not the camera (the transaction form's
   * own multi-receipt review) names itself explicitly (#151). Only those two
   * hand a review over: the queue drain confirms nothing a reviewer saw.
   */
  private resultDoor: Exclude<ReceiptDoor, 'queue'> = 'camera';

  /**
   * What each processed result actually was, row-counted.
   *
   * The confirm step used to pass 'csv'/'generic_csv' constants, so every
   * wizard import — photos, PDFs, backups — was recorded in Import History
   * as a generic CSV. This is the evidence the record derives from instead.
   */
  private processedBatches: {
    source: ImportSource;
    fileType: ImportFileType;
    rows: number;
  }[] = [];

  /** How the image batch's engine ran, for the confirm-time record. Null when no image was processed. */
  private imageDiagnostics: ReceiptAttemptDiagnostics | null = null;

  /**
   * The files the next Process reads, the upload area's whole list; photos the
   * offline queue stored are taken out of it.
   */
  selectedFiles = signal<File[]>([]);
  /**
   * What the selected images are, which decides how they are read.
   *
   * A receipt photo and a statement screenshot are indistinguishable by MIME
   * type but need opposite handling, and guessing wrong is expensive in one
   * direction: a statement read as a receipt collapses a page of unrelated
   * charges into a single transaction. Receipts stay the default.
   */
  imageKind = signal<'receipt' | 'statement'>('receipt');
  readonly hasImageFiles = computed(() =>
    // MIME or extension: a shared photo can arrive typed
    // application/octet-stream and must still count as an image.
    this.selectedFiles().some(f => looksLikeImageFile(f))
  );
  extractedTransactions = signal<CategorizedImportTransaction[]>([]);
  selectedTransactionIds = signal<Set<string>>(new Set());
  /**
   * The rows a receipt reader produced, by id: the ones whose date is a
   * question the reviewer answers before Continue and Import enable
   * (needsDateAnswer). Per row, not a batch bit — one dropzone pick can put
   * a photo and a CSV in the same batch, and the CSV's historical rows are
   * never a question. Statement screenshots stay out for the same reason a
   * CSV does: every row of one is dated in the past, and a question on each
   * would train the reviewer to answer without looking. Rebuilt per batch;
   * the partial-import recovery keeps it, because a failed row keeps its id
   * and still owes its answer unless it already gave one.
   */
  receiptRowIds = signal<ReadonlySet<string>>(new Set());
  duplicateChecks = signal<DuplicateCheck[]>([]);
  /**
   * Every tag the account already files by, for the card's add control.
   * Filled once a batch's rows land, because the rows' own tags are part of
   * it. Nothing waits on it: the review step renders with whatever list it
   * has, and the field takes a hand-typed tag before the first read answers.
   */
  tagVocabulary = signal<readonly string[]>([]);
  /**
   * Rows whose duplicate verdict the reviewer overruled, kept clear through
   * later re-checks: the within-batch pass regenerates its verdicts from the
   * rows alone, so without this an overruled twin would be flagged again the
   * moment any other row was edited. A row leaves the set when it is itself
   * edited — its own change reopens the question.
   */
  private overruled = new Set<string>();
  /**
   * The re-check each row is waiting on, so an answer that arrives after a
   * newer one for the same row is dropped — per row, not per call: one
   * token for the whole call would discard row A's fresh verdict whenever
   * row B was edited before A's check came back.
   */
  private recheckStamp = new Map<string, number>();
  private recheckSeq = 0;
  processingError = signal<string | null>(null);
  /** Set when the app raised the error itself and can say it in the user's language. */
  processingErrorKey = signal<string | null>(null);
  processingErrorType = signal<string>('unknown');
  processingErrorRetryable = signal<boolean>(true);
  /**
   * Set when the reader's answer was cut short and only the rows it had
   * finished were kept. The rows on the review step are real; what is missing
   * is whatever came after the break, which is why this says so rather than
   * letting a short receipt look complete (#331).
   */
  answerIncomplete = signal(false);
  /**
   * Set when a PDF was longer than the reader takes and only its first pages
   * were read: the rows on the review step are those pages' rows and no more.
   * The first such PDF's figures, and how many others were cut the same way.
   */
  pagesTruncated = signal<ReviewNotices['pagesTruncated']>(null);
  /**
   * How many photos had nowhere to go and were stored instead. Not an
   * error: they are on the device and the queue processor imports them when
   * the connection returns, so the step says so rather than offering a retry
   * that would only queue them again. A count rather than a flag because the
   * doors that reach it are the multi-image doors, and a user told "the
   * image was queued" after dropping four would re-shoot the other three.
   */
  queuedOfflineCount = signal(0);
  /**
   * Raised when processFiles starts a run, and lowered on the first line of
   * its `finally`, before the review notices are set.
   *
   * The service raises `isProcessing` only once a reader runs, so a photo
   * being written to the offline queue leaves it lowered, and "not
   * processing, no rows, no error" is then what a run that found nothing
   * looks like too. The step names a finished state only after the wizard's
   * own run has settled.
   */
  runInFlight = signal(false);
  /**
   * Raised while a share is read out of the stash and onto the zone. The
   * busy guard is read before the stash answers, so a run started then would
   * read the selection the drain is about to change, and the drain would
   * empty the rows the run had appended: Process waits on it as on a run.
   */
  shareDraining = signal(false);
  isImporting = signal(false);
  /**
   * Re-checks still waiting on their stored-history read. Import waits on
   * it: confirmImport snapshots the rows the moment it is pressed, and an
   * edit followed straight by Import would ship a row whose fresh verdict
   * had not landed. One Firestore window query, so the wait is a moment
   * and gets no copy of its own.
   */
  readonly rechecksInFlight = signal(0);

  /**
   * What a handed-over result says of its photos, set only from the router
   * state: the wizard's own runs never set it.
   */
  multiImageMetadata = signal<MultiImageMetadata | null>(null);

  /**
   * The import service's flag, raised only once a reader runs, so a run still
   * writing photos to the offline queue leaves it lowered; `processingBusy`
   * reads it with `runInFlight`.
   */
  isProcessing = this.importService.isProcessing;
  processingStep = this.importService.processingStep;
  processingProgress = this.importService.processingProgress;
  processingRow = this.importService.processingRow;
  categories = this.categoryService.categories;

  /**
   * Image previews, minted once per selection.
   *
   * This used to be a `computed`, which mints a blob URL as a side effect of
   * being read: every re-pick orphaned the previous batch, and ngOnDestroy —
   * which read the computed again — could mint a fresh set and revoke those
   * instead of the ones the template had rendered. Four 4MB photos re-picked
   * three times pinned about 50MB for the life of the document, which on the
   * iOS WebView is the kind of pressure that gets the app killed mid-scan.
   *
   * A plain signal minted only through showPreviewsOf (a pick, or a queue
   * write that kept some photos) makes creation and revocation a pair, in
   * one place.
   */
  imagePreviewUrls = signal<{ name: string; url: string }[]>([]);

  /**
   * The processing step's line, resolved from the name the service set.
   *
   * A switch of literal keys rather than a lookup table: check-i18n.mjs walks
   * literal `t(` arguments and is blind to a key held in a variable, so a
   * table would take every one of these out of its sight.
   */
  processingStepText = computed(() => {
    const step = this.processingStep();
    switch (step?.name) {
      case 'reading': return this.t('import.readingFile');
      case 'readingImage': return this.t('import.readingImageOf', { done: step.done, total: step.total });
      case 'extracting': return this.t('import.extractingData');
      case 'categorizing': return this.t('import.categorizingTransactions');
      case 'duplicates': return this.t('import.checkingDuplicates');
      default: return '';
    }
  });
  uploadComplete = computed(() => this.selectedFiles().length > 0);
  /** The reader is working, or the run that will use it has not settled: the processing card stands. */
  processingBusy = computed(() => this.isProcessing() || this.runInFlight());
  processingComplete = computed(() =>
    !this.isProcessing() && this.extractedTransactions().length > 0
  );
  processingFinishedEmpty = computed(() =>
    !this.processingBusy() &&
    this.extractedTransactions().length === 0 &&
    !this.processingError() &&
    this.queuedOfflineCount() === 0 &&
    this.selectedFiles().length > 0
  );
  /**
   * Selected receipt rows still owing a date answer. "Today" is read at
   * recompute time, so a review left open across midnight is judged
   * against the day it was opened on until a row changes — accepted, since
   * every answer changes a row.
   */
  unansweredDates = computed(() => {
    const ids = this.receiptRowIds();
    return this.extractedTransactions().filter(t => needsDateAnswer(t, ids.has(t.id))).length;
  });
  /**
   * Selected rows still short of an amount or a description — a row the
   * reviewer added and has not finished typing, and a row from any door
   * that arrived without one. Held here rather than at the write, which
   * refuses a non-positive amount mid-import and re-offers the row by its id
   * only once the batch is done, and files an empty description under a name
   * of its own — so what lands is not a nameless row but a mis-named one,
   * past review. This holds Continue and Import exactly as the date question
   * does.
   */
  unfilledRows = computed(() => this.extractedTransactions().filter(rowIsUnfilled).length);
  /**
   * The linear stepper refuses next() on an incomplete step. The camera
   * hand-off's stepper is not linear and lets the header jump straight to
   * Confirm, which is why the Import button carries the same guard itself.
   * Reads selectedCount() rather than selectedTransactionIds(): the latter is
   * a mirror updated at each mutation's own call site, while selectedCount()
   * is read live off extractedTransactions() the way unansweredDates(),
   * unfilledRows() and the Import button's own guard already do — one row
   * count behind every gate on this step, not two that merely agree so far.
   */
  reviewComplete = computed(() =>
    this.selectedCount() > 0 && this.unansweredDates() === 0 && this.unfilledRows() === 0
  );

  /**
   * The Continue press, on a button `disabledInteractive` keeps clickable at
   * `aria-disabled` rather than truly disabled: a native `disabled` button
   * eats the click, and nothing else would carry a held press to the row
   * that is holding it. Clear advances exactly as the plain `stepper.next()`
   * this replaces did (#430).
   */
  onReviewContinue(): void {
    if (this.reviewComplete()) {
      this.stepper.next();
      return;
    }
    this.table()?.revealFirstBlocking();
  }

  /**
   * What the review card denominates a hand-added row in when there is no
   * row above it to copy a currency from. A field rather than a computed:
   * the route's guard has signed the user in before this component is
   * constructed, and nothing reachable from inside the wizard changes the
   * account's base. A degraded profile read is the one way it can go stale —
   * the auth service seats a fallback profile and swaps the real one in
   * later — and it costs one currency tap on a row added to an empty list.
   */
  readonly baseCurrency = this.importService.baseCurrency();

  selectedCount = computed(() => {
    return this.extractedTransactions().filter(t => t.selected).length;
  });

  /**
   * What the reviewer is about to import, one figure per currency. The same
   * fold the record is written through, so the card and the stored figure
   * cannot disagree — and never one figure across currencies, which is money
   * nobody spent rendered under one of the symbols.
   */
  selectedTotals = computed(() =>
    sumByCurrency(this.extractedTransactions().filter(t => t.selected), this.baseCurrency)
  );

  /**
   * One line per currency that has a figure on that side, formatted by the
   * app's own formatter rather than the `currency` pipe, which takes a code
   * nobody was passing it and printed every batch in dollars. A side nothing
   * is on still gets a line, in the base currency: the card is a fixed three
   * across and an empty one reads as a rendering fault.
   */
  incomeLines = computed(() => this.moneyLines(this.selectedTotals().map(t => [t.currency, t.income])));
  expenseLines = computed(() => this.moneyLines(this.selectedTotals().map(t => [t.currency, t.expenses])));

  private moneyLines(figures: [string, number][]): string[] {
    const lines = figures
      .filter(([, amount]) => amount > 0)
      .map(([currency, amount]) => this.currencyService.formatCurrency(amount, currency));
    return lines.length ? lines : [this.currencyService.formatCurrency(0, this.baseCurrency)];
  }

  duplicatesSkipped = computed(() => {
    return this.extractedTransactions().filter(t => t.isDuplicate && !t.selected).length;
  });

  /**
   * How many rows are folded from several: a receipt's line items that
   * consolidation merged, or two rows read from photos and merged on the
   * review card.
   */
  mergedItemsCount = computed(() => {
    return this.extractedTransactions().filter(t => t.imageMetadata?.wasMerged).length;
  });

  hasMultiImageData = computed(() => {
    return this.multiImageMetadata() !== null && (this.multiImageMetadata()?.totalImages ?? 0) > 1;
  });

  /** Independent of the photo count: a single photo can hold several receipts */
  receiptsDetectedCount = computed(() => {
    const ids = this.extractedTransactions()
      .map(t => t.imageMetadata?.receiptId)
      .filter((id): id is number => id != null);
    return new Set(ids).size;
  });

  sourceImagesCount = computed(() => {
    return this.multiImageMetadata()?.totalImages ?? 0;
  });

  duplicateInfos = computed((): DuplicateInfo[] => {
    const txns = this.extractedTransactions();
    const checks = this.duplicateChecks();

    return checks
      .filter(c => c.isDuplicate)
      .map(check => ({
        transaction: txns.find(t => t.id === check.transactionId)!,
        check
      }))
      // The row's own flag, as duplicatesSkipped reads it: a verdict the
      // reviewer overruled leaves the panel on the same emission.
      .filter(info => info.transaction && info.transaction.isDuplicate);
  });

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  /**
   * Opens the categories read the category selector needs. That read stays
   * open while its listener lives, so it must not outlive the wizard.
   */
  ngOnInit(): void {
    this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();

    // Check if we received an already-extracted import result via router
    // state — the camera dialog's capture, or the transaction form's own
    // multi-receipt review.
    const state = history.state as {
      importResult?: ImportResult;
      fromCamera?: boolean;
      multiImage?: boolean;
      door?: Exclude<ReceiptDoor, 'queue'>;
    } | undefined;

    if (state?.importResult && state?.fromCamera) {
      this.fromCamera = true;
      this.resultDoor = state.door ?? 'camera';
      this.isMultiImage = state.multiImage ?? false;
      this.cameraImportResult = state.importResult;
      this.processedBatches = [{
        source: state.importResult.source,
        fileType: state.importResult.fileType,
        rows: state.importResult.transactions.length
      }];

      // A handed-over result carries the same warnings a wizard import does;
      // the review step is the same step either way.
      this.showReviewNotices(state.importResult.warnings ?? []);

      // Set multi-image metadata if available
      if (state.importResult.multiImageMetadata) {
        this.multiImageMetadata.set(state.importResult.multiImageMetadata);
      }
    }

    // Files shared from another app: both share pipelines stage them (see
    // ShareIntakeService) and arrive here with ?source=share. They land on
    // the dropzone's list as a pick would and take a pick's path from there,
    // review step included. The share-target worker adds error=1 when it
    // could not stash the POST. A stream, not the snapshot: the router
    // reuses a wizard already open, so a share made then reaches it only as
    // new params. The strip's own navigation emits params without the flag,
    // which the filter drops. Drains run one at a time, so a queued one
    // reads the stash the one before it emptied.
    this.route.queryParamMap.pipe(
      filter(p => p.get('source') === 'share'),
      tap(p => {
        if (p.get('error') === '1') this.notifications.error(this.t('import.shareLost'));
        this.stripShareParams();
      }),
      // Still drained when this share was lost: an earlier one may be waiting.
      // A drain that throws is reported, not passed down the stream: an
      // error there would end it, and no later share would drain.
      concatMap(p => from(
        this.consumeSharedFiles(p.get('error') === '1').catch((error: unknown) => this.errorHandler.handleError(error))
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe();
  }

  /**
   * Both flags name something to do once (ADR 0082): left on the URL, a
   * reload or Back drains the stash again and repeats the lost notice.
   */
  private stripShareParams(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { source: null, error: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private async consumeSharedFiles(lostAlreadySaid: boolean): Promise<void> {
    // A run, rows on review and an import being written each rest on the
    // selection as it stands, and a change to it empties the rows. The
    // share stays in the stash, and the next drain takes it.
    if (this.isImporting() || this.processingBusy() || this.extractedTransactions().length > 0) return;
    this.shareDraining.set(true);
    try {
      await this.drainShares(lostAlreadySaid);
    } finally {
      this.shareDraining.set(false);
    }
  }

  private async drainShares(lostAlreadySaid: boolean): Promise<void> {
    let accepted: File[];
    let refused: RefusedShare[];
    try {
      ({ accepted, refused } = await this.shareIntake.consumeAll());
    } catch {
      // The files never reach the picker, so to the user this share is lost
      // as surely as one the worker could not stash.
      if (!lostAlreadySaid) {
        this.notifications.error(this.t('import.shareLost'));
      }
      return;
    }
    if (accepted.length === 0 && refused.length === 0) return;
    const zone = this.dropzone();
    if (!zone) {
      // Only the blanked template the unit suite renders has no zone; the
      // real one always does.
      if (accepted.length > 0) this.onFilesSelected(accepted);
      return;
    }
    // The zone lists them as a pick's, so its next add, remove or reorder
    // emits them with the rest, and names the refused in its own banner.
    // The selection is then written from its whole list, which keeps a
    // file picked while the stash was read.
    if (zone.adopt(accepted, refused).length > 0) this.onFilesSelected(zone.selectedFiles());
    // A run that settled on a card of its own (an error, photos queued for
    // later, nothing found) leaves the stepper past the upload step. The
    // share is on the zone, so the stepper goes back to it: the file or the
    // refusal is on screen, and no card's Done leaves over a share nobody
    // saw. The guard above keeps the upload step editable.
    if (this.stepper && this.stepper.selectedIndex !== 0) this.stepper.selectedIndex = 0;
  }

  ngAfterViewInit(): void {
    // If we have camera import result, populate the data and skip to review step
    if (this.fromCamera && this.cameraImportResult) {
      // Use setTimeout to avoid ExpressionChangedAfterItHasBeenCheckedError
      setTimeout(() => {
        const result = this.cameraImportResult!;

        // Populate the transactions
        this.extractedTransactions.set(result.transactions);
        this.duplicateChecks.set(result.duplicates);
        // This door only ever carries receipts.
        this.receiptRowIds.set(new Set(result.transactions.map(t => t.id)));

        // Auto-select non-duplicates
        const nonDuplicateIds = new Set(
          result.transactions
            .filter(t => !t.isDuplicate)
            .map(t => t.id)
        );
        this.selectedTransactionIds.set(nonDuplicateIds);
        this.refreshTagVocabulary(result.transactions);

        // Skip to review step (index 2)
        if (this.stepper) {
          this.stepper.selectedIndex = 2;
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.revokePreviews();
  }

  onFilesSelected(files: File[]): void {
    this.selectedFiles.set(files);
    this.showPreviewsOf(files);
    // Reset processing state
    this.extractedTransactions.set([]);
    // The set names the batch's receipt rows, so it is written wherever the
    // batch is — inert here, because the set is only ever read against the
    // rows emptied on the line above, but a reader of this method should not
    // have to go to processFiles to know that.
    this.receiptRowIds.set(new Set());
    this.processingError.set(null);
  }

  /**
   * The answer to what the picked images are. The listbox lets a press on the
   * chip already picked take the pick away, and then reports no value at all.
   * The question always has an answer, the one the photos are read by, so the
   * pick goes back on that chip rather than leaving neither selected (or, from
   * Statement, falling back to receipts unseen). The listbox's value setter
   * selects without a user-input event, so nothing is reported again.
   */
  chooseImageKind({ source, value }: MatChipListboxChange): void {
    if (value === 'receipt' || value === 'statement') {
      this.imageKind.set(value);
    } else {
      source.value = this.imageKind();
    }
  }

  /**
   * Revoke before minting, so a re-pick releases the previous batch rather
   * than leaving it alive with nothing pointing at it. Each tile is minted
   * from its own File, never matched to an old one by name: two iOS
   * captures are both image.jpg. A queue write that settles once the wizard
   * is destroyed mints no tiles, since no ngOnDestroy is left to revoke them.
   */
  private showPreviewsOf(files: readonly File[]): void {
    this.revokePreviews();
    // A queue write that settles after the wizard is gone would mint tiles
    // no ngOnDestroy is left to revoke.
    if (this.destroyRef.destroyed) return;
    this.imagePreviewUrls.set(
      files
        .filter(f => looksLikeImageFile(f))
        .map(f => ({ name: f.name, url: URL.createObjectURL(f) }))
    );
  }

  private revokePreviews(): void {
    this.imagePreviewUrls().forEach(p => URL.revokeObjectURL(p.url));
    this.imagePreviewUrls.set([]);
  }

  /**
   * A capture the offline queue stored only in part is still a failure, for
   * the error card, and it is raised before the files that need no reader are
   * read: they stay selected and the stored photos do not, so a second Process
   * reads exactly them and stores nothing twice.
   */
  async processFiles(): Promise<void> {
    // One run at a time: a second one during the queue write would queue the
    // same photos again, and the drain would write each of them twice. Nor
    // while a share is read onto the zone, which changes the selection.
    if (this.processingBusy() || this.shareDraining()) return;
    this.runInFlight.set(true);
    this.processingError.set(null);
    this.queuedOfflineCount.set(0);
    this.answerIncomplete.set(false);
    this.pagesTruncated.set(null);
    this.extractedTransactions.set([]);
    this.receiptRowIds.set(new Set());
    // The checks go with the rows: each batch below appends its own, and
    // without this a re-pick's would pile on the last batch's. The overrule
    // set and the stamps go too — a re-check still in flight belongs to rows
    // that are gone, and neither its answer nor an overrule kept from them
    // may reach the batch that replaces them.
    this.duplicateChecks.set([]);
    this.overruled.clear();
    this.recheckStamp.clear();
    this.processedBatches = [];
    this.imageDiagnostics = null;

    const files = this.selectedFiles();
    const imageFiles = files.filter(f => looksLikeImageFile(f));
    const nonImageFiles = files.filter(f => !looksLikeImageFile(f));

    // Only receipts are receipt attempts. A statement screenshot runs
    // through this same method and used to be counted as one; the handle is
    // opened for the receipt kind alone, and it settles from the image
    // batch's own result — never from the running row total, which a CSV
    // in the same batch could have filled.
    const receiptAttempt = imageFiles.length >= 1 && this.imageKind() === 'receipt'
      ? this.receiptAttempts.begin('wizard', 'receipt_image', imageFiles)
      : null;
    // Every result's warnings, read once after the last file: a notice the
    // photos raised must not be lowered by a CSV beside them with nothing to
    // say. Read in `finally`, so the rows that landed before a later file
    // threw — still offered for review — keep the notices they came with.
    const warnings: ImportWarning[] = [];

    try {
      if (imageFiles.length >= 1) {
        try {
          // Receipt and statement images need opposite treatment and look alike
          // to a MIME check, so the user says which they have. Receipts go
          // through the receiptId-aware pipeline, which merges the line items of
          // one purchase; statements skip it, because their rows are unrelated
          // charges that must stay apart.
          const result = this.imageKind() === 'statement'
            ? await this.importService.importFromStatementImages(imageFiles)
            : await this.importService.importFromMultipleImages(imageFiles);
          this.imageDiagnostics = result.diagnostics ?? null;
          warnings.push(...result.warnings);
          this.extractedTransactions.update(txns => [...txns, ...result.transactions]);
          this.duplicateChecks.update(checks => [...checks, ...result.duplicates]);
          if (this.imageKind() === 'receipt') {
            this.receiptRowIds.set(new Set(result.transactions.map(t => t.id)));
          }
          this.processedBatches.push({
            source: result.source,
            fileType: result.fileType,
            rows: result.transactions.length
          });
          if (receiptAttempt) {
            if (result.transactions.length > 0) {
              receiptAttempt.succeeded(result);
            } else {
              receiptAttempt.failed('nothing_extracted');
            }
          }
        } catch (error) {
          // Caught here rather than around the batch: the queued sentinel is
          // the one throw that leaves the rest worth running, and a CSV
          // picked alongside the photos needs no reader at all — skipping it
          // would drop rows nothing else announces. A write that stored only
          // part of the capture is caught beside it because the pages it did
          // get through are stored just as firmly. A write that kept nothing
          // is not: the photos stay in the picker, where a second Process is
          // the way out and cannot store anything twice.
          const sentinel = error instanceof Error ? error.message : '';
          if (sentinel !== AI_QUEUED_OFFLINE && sentinel !== AI_QUEUE_WRITE_PARTIAL) {
            throw error;
          }
          receiptAttempt?.failed(error);
          // Out of the picker, so neither Back nor a second Process can store
          // them again: the queue keys nothing on a photo's content, and two
          // rows for one capture become two transactions when the drain runs.
          // Out of the dropzone's list too: it keeps one of its own and emits
          // the whole of it on its next change, which would hand the stored
          // photos straight back to this selection. Both drop the batch the
          // queue was handed, not the photos picked now: one added while the
          // write ran was never stored, and taking it would lose it unseen.
          this.selectedFiles.update(list => list.filter(f => !imageFiles.includes(f)));
          this.dropzone()?.forget(imageFiles);
          // The tiles follow what is still selected, so a photo added
          // mid-run keeps its own.
          this.showPreviewsOf(this.selectedFiles());
          // Still a failure, so it goes to the error card; how many pages
          // were kept is not reported, which is why no count is set here and
          // the card's own wording is what says some were. Raised before the
          // files that need no reader are read, which deliberately abandons
          // them: they are still selected and the photos are not, so a second
          // Process reads exactly them and can store nothing twice.
          if (sentinel === AI_QUEUE_WRITE_PARTIAL) {
            throw error;
          }
          this.queuedOfflineCount.set(imageFiles.length);
        }
      }

      // Process non-image files individually
      for (const file of nonImageFiles) {
        const result: ImportResult = await this.importService.importFromFile(file);
        warnings.push(...result.warnings);
        this.extractedTransactions.update(txns => [...txns, ...result.transactions]);
        this.duplicateChecks.update(checks => [...checks, ...result.duplicates]);
        this.processedBatches.push({
          source: result.source,
          fileType: result.fileType,
          rows: result.transactions.length
        });
      }

      // Every file's rows are in one array now, which is the only point a
      // duplicate spanning two files can be seen. Per-file checks compare
      // against stored history and are blind to each other.
      const batchDuplicates = this.duplicateService.findWithinBatchDuplicates(
        this.extractedTransactions(),
        this.duplicateChecks()
      );
      if (batchDuplicates.length > 0) {
        const flagged = new Set(batchDuplicates.map(c => c.transactionId));
        this.duplicateChecks.update(checks => [...checks, ...batchDuplicates]);
        this.extractedTransactions.update(txns =>
          txns.map(t =>
            flagged.has(t.id)
              ? { ...t, isDuplicate: true, duplicateOf: undefined, selected: false }
              : t
          )
        );
      }

      // Auto-select non-duplicates
      const nonDuplicateIds = new Set(
        this.extractedTransactions()
          .filter(t => !t.isDuplicate)
          .map(t => t.id)
      );
      this.selectedTransactionIds.set(nonDuplicateIds);
      this.refreshTagVocabulary(this.extractedTransactions());
    } catch (error) {
      const parsed = this.importService.parseAIError(error);
      this.processingError.set(parsed.message);
      this.processingErrorKey.set(parsed.messageKey ?? null);
      this.processingErrorType.set(parsed.type);
      this.processingErrorRetryable.set(parsed.retryable);
      // A throw from the image batch settles the handle here; a throw from a
      // later file finds it already settled and this is a no-op.
      receiptAttempt?.failed(error);
    } finally {
      this.runInFlight.set(false);
      this.showReviewNotices(warnings);
    }
  }

  /** Both review-step notices, from one mapping of the warnings behind the rows. */
  private showReviewNotices(warnings: readonly ImportWarning[]): void {
    const notices = reviewNoticesFrom(warnings);
    this.answerIncomplete.set(notices.answerIncomplete);
    this.pagesTruncated.set(notices.pagesTruncated);
  }

  /**
   * Ask for the vocabulary the rows just landed with. Not awaited by either
   * caller: the review step is ready without it, and the service holds the
   * contract that this never rejects.
   */
  private refreshTagVocabulary(rows: CategorizedImportTransaction[]): void {
    void this.importService.tagVocabulary(rows).then(vocabulary => this.tagVocabulary.set(vocabulary));
  }

  /**
   * The card's edits: every row again, an edited row by a new identity.
   *
   * Detection ran inside the import doors, on inputs the reviewer could not
   * change, so a row whose date, amount, type or description differs from
   * the row it replaces is checked again; a flag that went from true to
   * false is the reviewer's overrule. Only ids present before and after are
   * compared, with one exception: an id that is new but the batch is not —
   * a row split off an existing one, filled the moment it is born — is
   * checked once, the same as an edit, because nothing else ever will. A
   * first population is still not a change (`before` is empty then, so the
   * exception cannot fire), and neither is a hand-added row appearing blank
   * (`rowIsUnfilled`, 0103's rule) — its first edit is what checks it.
   * Dates compare by instant under Object.is: no door produces an Invalid
   * Date any more, and the guard stays so a future one cannot make a row
   * "changed" on every emission, which NaN !== NaN would. Currency, notes,
   * category, tags, location, the rule link and selection are not detection
   * inputs and trigger nothing.
   *
   * The pruning half: an id present before and gone after — a merge, or any
   * other edit that drops a row outright — owes no verdict and no overrule.
   * `overruled` and `recheckStamp` are dropped for it whatever removed it;
   * `duplicateChecks` loses its entry too, but only when something actually
   * left, since the filter below is a fresh array on every call otherwise.
   * Left standing, a stored (non-`within_batch`) check for a gone id would
   * ride `recheckDuplicates`'s `storedOnly` fold forever — nothing else ever
   * drops a check once `applied` stops naming it. A `recheckStamp` pruned
   * out from under an in-flight re-check makes `standing(id)` false for it,
   * so a reply that lands afterwards is dropped by the mechanism already
   * there rather than a second one here.
   *
   * A `within_batch` verdict is about a pair, not a row: it flags the later
   * twin and names the earlier one as `existingTransactionId`. Half the
   * pair leaving the batch invalidates the verdict as surely as an edit to
   * the row itself does, but the survivor's own fields never change, so
   * the comparison loop above would never add it to `changed` on its own.
   * Its id is folded into `changed` here instead, once, whether or not the
   * row was independently edited in the same emission — the same
   * `recheckDuplicates` call, run against the batch with the departed twin
   * already gone, either finds a new pairing or finds none and drops the
   * stale flag; a second call path would just re-derive the same answer.
   */
  onTransactionsUpdated(transactions: CategorizedImportTransaction[]): void {
    const before = new Map(this.extractedTransactions().map(t => [t.id, t]));
    const present = new Set(transactions.map(t => t.id));
    const gone = [...before.keys()].filter(id => !present.has(id));
    const changed = new Set<string>();
    const overrules = new Set<string>();
    for (const row of transactions) {
      const prev = before.get(row.id);
      if (!prev) {
        if (before.size > 0 && !rowIsUnfilled(row)) changed.add(row.id);
        continue;
      }
      if (
        !Object.is(+prev.date, +row.date) ||
        prev.amount !== row.amount ||
        prev.type !== row.type ||
        prev.description !== row.description
      ) {
        changed.add(row.id);
      }
      if (prev.isDuplicate && !row.isDuplicate) {
        overrules.add(row.id);
      }
    }
    if (gone.length > 0) {
      const goneIds = new Set(gone);
      for (const check of this.duplicateChecks()) {
        if (
          check.matchType === 'within_batch' &&
          check.existingTransactionId !== undefined &&
          goneIds.has(check.existingTransactionId) &&
          present.has(check.transactionId)
        ) {
          changed.add(check.transactionId);
        }
      }
    }
    this.extractedTransactions.set(transactions);
    if (overrules.size > 0) {
      for (const id of overrules) this.overruled.add(id);
      // The check entry follows the row: a re-check folds the standing
      // entries in with the fresh ones, and a stale "duplicate" here would
      // put the flag straight back.
      this.duplicateChecks.update(checks => checks.map(c =>
        overrules.has(c.transactionId)
          ? { transactionId: c.transactionId, isDuplicate: false, matchType: 'none' as const, confidence: 0 }
          : c
      ));
    }
    for (const id of changed) this.overruled.delete(id);
    if (changed.size > 0) {
      void this.recheckDuplicates(changed);
    }
    for (const id of gone) {
      this.overruled.delete(id);
      this.recheckStamp.delete(id);
    }
    if (gone.length > 0) {
      this.duplicateChecks.update(checks => checks.filter(c => present.has(c.transactionId)));
    }
    this.keepReceiptRows(present);
  }

  /**
   * The set names the batch's receipt rows and is written once per batch,
   * so it is pruned wherever a row leaves rather than left to describe a
   * batch that moved on. The same `Set` is returned when nothing left, so
   * `unansweredDates` — a computed keyed on this signal — is not recomputed
   * for a no-op.
   */
  private keepReceiptRows(present: Set<string>): void {
    this.receiptRowIds.update(ids => {
      const kept = new Set([...ids].filter(id => present.has(id)));
      return kept.size === ids.size ? ids : kept;
    });
  }

  /**
   * Fresh verdicts for the rows in `ids`, folded into the standing ones.
   *
   * The stored-history read is the one await, and rechecksInFlight covers
   * it from before the read to after the rows are rewritten. A refusal, a
   * network fault or an answer that is not an array keeps the standing
   * verdicts — the last honest answer — and says so once. Silent was the
   * first design; it left the reviewer trusting a verdict nobody had
   * refreshed on the very row they were about to import, when the overrule
   * on the badge is theirs if they know better. A failure whose every stamp
   * a later edit superseded says nothing: that edit's own call answers for
   * the row.
   *
   * What comes back is applied only for the rows whose stamp this call
   * still holds. The read answers one check per row, so an empty applied
   * set means every stamp was superseded, or the batch replaced, and there
   * is nothing to rewrite. Then, against the rows as they are now, the
   * within-batch pass is run again from nothing — its verdicts derive from
   * the rows alone, so the standing ones are dropped rather than merged;
   * kept, a twin entry for a row the pass no longer flags would win by id
   * — minus the rows the reviewer overruled. A row is rewritten only when
   * its verdict changed; an unchanged verdict leaves the row, and the
   * reviewer's own selection of it, alone. A twin gets no duplicateOf, as
   * processFiles gives it none: the check names a batch row, not a document.
   *
   * A flip can land on a row the reviewer edited earlier and moved on from
   * — the within-batch pass re-derives every row's verdict, not only the
   * one just edited — so however many flipped is announced once the rewrite
   * is applied, the same way a failed read already says so (#430).
   */
  private async recheckDuplicates(ids: Set<string>): Promise<void> {
    const seq = ++this.recheckSeq;
    for (const id of ids) this.recheckStamp.set(id, seq);
    const changed = this.extractedTransactions().filter(t => ids.has(t.id));
    const standing = (id: string) => this.recheckStamp.get(id) === seq;
    this.rechecksInFlight.update(n => n + 1);
    try {
      let stored: DuplicateCheck[] | undefined;
      try {
        stored = await this.duplicateService.checkDuplicates(changed);
      } catch {
        stored = undefined;
      }
      if (!Array.isArray(stored)) {
        if ([...ids].some(standing)) {
          this.notifications.info(this.t('import.recheckFailed'));
        }
        return;
      }

      const applied = stored.filter(c => standing(c.transactionId));
      if (applied.length === 0) return;
      const appliedIds = new Set(applied.map(c => c.transactionId));
      const rows = this.extractedTransactions();
      const storedOnly = [
        ...this.duplicateChecks().filter(c =>
          c.matchType !== 'within_batch' && !appliedIds.has(c.transactionId)
        ),
        ...applied,
      ];
      const withinBatch = this.duplicateService
        .findWithinBatchDuplicates(rows, storedOnly)
        .filter(c => !this.overruled.has(c.transactionId));
      const merged = [...storedOnly, ...withinBatch];
      const byId = new Map(merged.map(c => [c.transactionId, c]));
      const reconciled = rows.map(row => {
        const check = byId.get(row.id);
        const flagged = check?.isDuplicate ?? false;
        if (flagged === row.isDuplicate) return row;
        const duplicateOf = check?.matchType === 'within_batch' ? undefined : check?.existingTransactionId;
        return { ...row, isDuplicate: flagged, duplicateOf, selected: !flagged };
      });
      const flipped = reconciled.filter((row, i) => row.isDuplicate !== rows[i].isDuplicate).length;
      this.duplicateChecks.set(merged);
      this.extractedTransactions.set(reconciled);
      this.updateSelectedIds();
      if (flipped > 0) {
        this.announcer.announce(this.t('import.announceVerdictsChanged', { count: flipped }));
      }
    } finally {
      this.rechecksInFlight.update(n => n - 1);
    }
  }

  onSelectionChanged(selectedIds: Set<string>): void {
    this.selectedTransactionIds.set(selectedIds);
  }

  excludeAllDuplicates(): void {
    this.extractedTransactions.update(txns =>
      txns.map(t => ({
        ...t,
        selected: t.isDuplicate ? false : t.selected
      }))
    );
    this.updateSelectedIds();
  }

  /**
   * Re-select the rows that were auto-deselected for being duplicates.
   *
   * Only the duplicates: this used to select every row, so a user who had
   * worked through the list and unticked a few ordinary rows lost that work the
   * moment they decided to keep the duplicates — and the button says "include
   * duplicates", not "select everything".
   */
  includeAllDuplicates(): void {
    this.extractedTransactions.update(txns =>
      txns.map(t => ({
        ...t,
        selected: t.isDuplicate ? true : t.selected
      }))
    );
    this.updateSelectedIds();
  }

  private updateSelectedIds(): void {
    const selectedIds = new Set(
      this.extractedTransactions()
        .filter(t => t.selected)
        .map(t => t.id)
    );
    this.selectedTransactionIds.set(selectedIds);
  }

  /**
   * What this batch was, for the history record.
   *
   * A mixed batch takes the dominant kind by row count — the record's own
   * numbers are row-denominated, so the label follows the same measure, and
   * a first-file rule would let one stray photo relabel a 200-row CSV. Ties
   * keep the first kind processed. The size covers every file imported, not
   * just the first; the camera flow reports what the capture handed over.
   */
  private batchDescriptor(): {
    source: ImportSource; fileType: ImportFileType; fileName: string; fileSize: number;
  } {
    const fromCamera = this.fromCamera && this.cameraImportResult;
    const fileName = fromCamera
      ? this.cameraImportResult!.fileName
      : this.selectedFiles()[0]?.name || 'import';
    const fileSize = fromCamera
      ? this.cameraImportResult!.fileSize
      : this.selectedFiles().reduce((sum, f) => sum + f.size, 0);

    const dominant = this.processedBatches.reduce(
      (best, b) => (best === null || b.rows > best.rows ? b : best),
      null as { source: ImportSource; fileType: ImportFileType; rows: number } | null
    );

    return dominant
      ? { source: dominant.source, fileType: dominant.fileType, fileName, fileSize }
      : { source: 'csv', fileType: 'generic_csv', fileName, fileSize };
  }

  /**
   * The image files the extraction actually ran over, in that order.
   *
   * A row's imageIndex indexes this subset, not selectedFiles — a mixed
   * batch (CSV plus photos) would otherwise attach the wrong file. The
   * camera flow holds no selected files at all; its photos ride the result
   * it handed over.
   */
  private sourceImageFiles(): File[] {
    if (this.fromCamera && this.cameraImportResult?.sourceFiles?.length) {
      return this.cameraImportResult.sourceFiles;
    }
    return this.selectedFiles().filter(f => looksLikeImageFile(f));
  }

  /**
   * Writes the reviewed rows. A throw from the receipt confirmation's usage report is swallowed:
   * usage statistics are never a precondition, and the rows have landed.
   */
  async confirmImport(): Promise<void> {
    this.isImporting.set(true);
    this.consumeHandedOverReview();

    try {
      const batch = this.batchDescriptor();
      // The seal keeps the list unchanged during the write: every step is
      // [editable]="!isImporting()", and the CDK stepper refuses a move back
      // onto a step that is not editable, so the review UI cannot be reached
      // and edited while the write is in flight — `extractedTransactions()`
      // read after the await is still the set that was submitted.
      // The receipt attempt's provenance rides the record for image batches;
      // a CSV-only batch has none, and an absent slot means nobody looked.
      const diagnostics = this.fromCamera
        ? this.cameraImportResult?.diagnostics ?? null
        : this.imageDiagnostics;
      const door = this.fromCamera ? this.resultDoor : 'wizard';
      const provenance = this.processedBatches.some(b => b.source === 'image')
        ? provenanceOf(door, diagnostics)
        : undefined;
      const result = await this.importService.confirmImport(
        this.extractedTransactions(),
        batch.fileName,
        batch.fileSize,
        batch.source,
        batch.fileType,
        this.sourceImageFiles(),
        provenance
      );
      this.recordReached = true;

      // A batch holding a receipt reports how many of the types its readers
      // flagged landed and how many the reviewer flipped, as the record read
      // back counted them. Sent before the round's outcome is sorted, so a
      // partial round reports too, and in a try of its own, so a throw here
      // can never relabel rows that landed as a failed import. A statement
      // screenshot is an image and not a receipt, so the kind decides.
      if (this.processedBatches.some(b => b.fileType === 'receipt_image')) {
        try {
          this.analytics.trackReceiptConfirm(buildReceiptConfirmPayload(door, diagnostics, result));
        } catch {
          // Usage statistics are never a precondition: the rows have landed.
        }
      }

      // Rows that saved without their photos. Said as sentences of their own
      // rather than folded into a failure count, because "partial" here would
      // invite re-importing rows that already landed; and the two reasons stay
      // apart because the next step differs — the image quota is a plan
      // limit, a failed upload a file to re-attach from the transaction
      // (#334). They ride the round's one notice below, whichever it is: a
      // snackbar replaces the one before it, so a notice of their own would
      // leave either them or the round's outcome unread.
      const photoSentences = [
        result.receiptsSkipped
          ? this.t('import.importPhotosSkipped', { count: result.receiptsSkipped })
          : '',
        result.receiptsFailed
          ? this.t('import.importPhotosFailed', { count: result.receiptsFailed })
          : '',
      ];

      if (result.errorCount > 0) {
        // Some rows were rejected (a zero-amount summary line, a rules
        // denial). Navigating away would destroy the only copy of them and
        // report success, leaving the user's reconciliation silently short.
        // Only the saved rows leave, so a second confirm cannot double-import
        // them. A row the reviewer deselected was never submitted and is
        // named in no record, so it stays as it was, unticked, for the
        // reviewer to change their mind. A failed row comes back with its
        // duplicate mark and its duplicate check cleared, because it is
        // being offered for a second try — ticked on its first failure, but
        // set aside, unticked, once a second failure shows the same
        // resubmission is not going to work; re-selecting it from there is
        // the reviewer's own choice, not something a third automatic attempt
        // should assume (#430).
        //
        // The record names its failed rows by id, so matching `result.errors`
        // back onto rows is a lookup, not a re-run of the service's own
        // "selected" filter. Read the same way for the reason each names —
        // the whole error, not just its message, since `importFailureKey`
        // reads `code` first — since a batch can carry more than one error
        // and matching by position would attribute the wrong one to the
        // wrong row.
        const failureErrors = new Map(
          (result.errors ?? [])
            .filter((e): e is ImportError & { transactionId: string } => !!e.transactionId)
            .map(e => [e.transactionId, e])
        );
        const failedIds = new Set(failureErrors.keys());
        const setAside: CategorizedImportTransaction[] = [];
        const kept = this.extractedTransactions()
          .filter(t => failedIds.has(t.id) || !t.selected)
          .map(t => {
            if (!failedIds.has(t.id)) return t;
            const importAttempts = (t.importAttempts ?? 0) + 1;
            const row: CategorizedImportTransaction = {
              ...t,
              selected: importAttempts < 2,
              isDuplicate: false,
              importAttempts,
              importFailure: importFailureKey(failureErrors.get(t.id) ?? { message: '' }),
            };
            if (!row.selected) setAside.push(row);
            return row;
          });
        this.keepOnlyRows(kept, failedIds);

        // One notice for the round, since a snackbar replaces the one before
        // it: the rows set aside this round — counted, not named, since each
        // row's own reason renders on its card — and the photo sentences ride
        // in the same notice as the round's count rather than a second one
        // that would wipe it out.
        const partial = this.t('import.importPartial', {
          success: result.successCount,
          failed: result.errorCount,
          total: result.successCount + result.errorCount,
        });
        const setAsideSentence = setAside.length
          ? this.t('import.importPartialSetAside', { count: setAside.length })
          : '';
        this.raiseRoundNotice('error', [partial, setAsideSentence, ...photoSentences]);

        this.returnToReview();
        return;
      }

      // Every selected row saved. A photo that did not come with its row is
      // something to act on — not a failure of the import, and not a plain
      // success either — so a round carrying a photo sentence is info-toned.
      const message = this.t('import.importComplete', { count: result.successCount });
      const photoMissing = photoSentences.some(sentence => !!sentence);
      this.raiseRoundNotice(photoMissing ? 'info' : 'success', [message, ...photoSentences]);

      // Navigate back to transactions with showAll to see imported data.
      this.leaveForTransactions();
    } catch (error) {
      const notStarted = error instanceof Error && error.message === IMPORT_NOT_STARTED;
      if (!notStarted) this.recordReached = true;
      if (error instanceof Error && error.message === IMPORT_READBACK_FAILED) {
        // The rows were saved; only the summary read-back failed. Presenting
        // that as a failed import would invite a retry that duplicates the
        // batch — say what happened and continue to the list. The full
        // record, including any per-row errors, is on the Import History page.
        this.notifications.info(this.t('import.importSavedHistoryUnavailable'));
        this.leaveForTransactions();
        return;
      }
      if (notStarted) {
        // Refused before the history record opened — signed out, or the
        // record turned away — so nothing was written. The rows, the
        // selection and the step stay exactly as they were: pressing Import
        // again retries a write that never happened rather than repeating
        // one that did, and a handed-over review goes back into the history
        // entry, so a reload offers it again, unless an earlier round reached
        // the record and may have landed some of its rows. The refusal itself
        // rides on `cause`; the sentence says what the reader can act on, in
        // their language.
        this.restoreHandedOverReview();
        this.raiseRoundNotice('error', [this.t('import.importFailed')]);
        return;
      }
      // Anything else came after the record opened, where the rows may have
      // landed: a refused completion, or a failure part-way through the
      // write. Read the way Import History reads the same record, by the
      // error's code and then its message, and never by the thrown text,
      // which is a client sentence in English.
      const key = wholeImportFailureKey({
        message: error instanceof Error ? error.message : undefined,
        code: errorCode(error),
      });
      this.raiseRoundNotice('error', [this.t(key)]);

      // The submitted rows are dropped before the wizard leaves, so even a
      // navigation that never arrives offers no second Import over rows the
      // write may already have taken: the service writes them with no id of
      // their own, and a second confirm would land every one again. The seal
      // above keeps the list unchanged during the write, so the selected
      // rows are the ones submitted. A row the reviewer deselected was never
      // submitted and stays as it was, the way the partial path keeps it.
      this.keepOnlyRows(this.extractedTransactions().filter(t => !t.selected));

      // Import History holds the record, failed, with the reason it names.
      // Not awaited, and a failed chunk load swallowed here: left to the
      // global handler it would replace the notice above with a generic one.
      // A wizard destroyed while the write was in flight has nowhere to
      // leave from, and navigating from it would pull a reader who has
      // already moved on to another page away from it.
      if (!this.destroyRef.destroyed) {
        this.router.navigate(['/import/history'], { replaceUrl: true }).catch(() => undefined);
      }
    } finally {
      this.isImporting.set(false);
    }
  }

  /**
   * Take a handed-over review out of the wizard's history entry, once, before
   * the write (ADR 0082, the rule `stripShareParams` follows). The camera and
   * form doors put the whole review in that entry, and ngOnInit reads it on
   * every construction: left there, Back or a reload into the entry would
   * offer every row again, whichever way the write ended — the header's back
   * arrow mid-write, a partial import that keeps only the failed rows, a
   * failed navigation. Run while the entry is still the current one, and only
   * for a handed-over review. The entry's other keys stay, the router's own
   * among them, and the review itself stays in memory, so a write that never
   * started is retried with its photos, and goes back into the entry for a
   * reload when no earlier round reached the record
   * (`restoreHandedOverReview`).
   *
   * Through `history` itself, the object ngOnInit reads the review from, and
   * not Angular's Location: under test the platform's location is a stand-in
   * that never reaches the browser history, so a consume made through it would
   * leave the entry ngOnInit reads untouched there.
   *
   * A browser that refuses the write (WebKit throws a SecurityError when the
   * history is written too often) leaves the handoff where it was: the import
   * goes on, unsealed when it ends, and a reload may then offer the review
   * again, as it did before this consume. Only on that rare path can rows
   * already written be offered a second time.
   */
  private consumeHandedOverReview(): void {
    if (!this.fromCamera) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- _consumed only names the review the rest leaves out
    const { importResult: _consumed, ...rest } = (history.state ?? {}) as Record<string, unknown>;
    try {
      history.replaceState(rest, '');
    } catch {
      // The handoff stays; see above.
    }
  }

  /**
   * Put a handed-over review back into the wizard's history entry after a
   * write that never started, when no earlier round of this wizard reached
   * the record: nothing was written, so a reload may offer the review again,
   * as it did before Import was pressed. Once a round has reached the record,
   * as a partial import does, the handoff still holds rows that may have
   * landed, so a later refusal puts nothing back. Every other ending leaves
   * it consumed. A wizard torn down during the write puts nothing back, since
   * the current entry is then another page's; and a browser that refuses the
   * write leaves the entry as it is, the way the consume does.
   */
  private restoreHandedOverReview(): void {
    if (!this.fromCamera || !this.cameraImportResult || this.destroyRef.destroyed || this.recordReached) return;
    try {
      history.replaceState({ ...(history.state ?? {}), importResult: this.cameraImportResult }, '');
    } catch {
      // The entry stays consumed; see above.
    }
  }

  /**
   * Narrow the review to `kept`: the rows themselves, their receipt marks,
   * the duplicate checks that describe them and the mirror of the ticked
   * ones, all from the one list, so no part of the review goes on describing
   * a row that has left. `dropChecksFor` names rows that stay but whose
   * check is cleared, since a verdict about a failed write says nothing
   * about the second try it is being offered for.
   */
  private keepOnlyRows(
    kept: CategorizedImportTransaction[],
    dropChecksFor?: ReadonlySet<string>
  ): void {
    const keptIds = new Set(kept.map(t => t.id));
    this.extractedTransactions.set(kept);
    this.keepReceiptRows(keptIds);
    this.duplicateChecks.update(checks =>
      checks.filter(c => keptIds.has(c.transactionId) && !dropChecksFor?.has(c.transactionId))
    );
    this.selectedTransactionIds.set(new Set(kept.filter(t => t.selected).map(t => t.id)));
  }

  /**
   * A confirm round's one notice: its parts joined, up for the tone's own
   * duration and `ROUND_NOTICE_MS_PER_EXTRA_SENTENCE` more for each sentence
   * past the first, so the last is still on screen to be read. The sentences
   * are counted in the joined text rather than taken one a part, since a
   * part can carry two (`import.importPhotosFailed` does, in en and ja). An
   * empty part is no sentence and adds no time.
   */
  private raiseRoundNotice(tone: NotificationTone, parts: readonly string[]): void {
    const message = parts.reduce((lead, next) => joinSentences((k, p) => this.t(k, p), lead, next), '');
    const durationMs =
      NOTIFICATION_DURATION_MS[tone] + Math.max(0, countSentences(message) - 1) * ROUND_NOTICE_MS_PER_EXTRA_SENTENCE;
    this.notifications[tone](message, { durationMs });
  }

  /**
   * Put the failed rows back on the review step.
   *
   * Every step is editable only while nothing is being written, and the CDK
   * stepper takes a backward move only onto an editable step. The unlock is
   * a template binding, so it reaches the step at the next render and not
   * before: setting the index in the same task as the unlock would be
   * refused silently, leaving the reviewer on a summary card that describes
   * only the rows that failed, with no sign the move was attempted. The
   * finally's own set(false) that follows is then a no-op.
   *
   * Registering a render hook on a destroyed injector throws NG0911, which
   * is what the guard is for.
   */
  private returnToReview(): void {
    this.isImporting.set(false);
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        if (this.stepper) {
          this.stepper.selectedIndex = 2;
        }
      },
      { injector: this.injector }
    );
  }

  /**
   * Leave a finished import for the transaction list, showing every row so
   * the imported ones are in view.
   *
   * The review is replaced in history rather than left behind it: Back from
   * the list would otherwise land on a wizard whose rows were just written,
   * and a second Import there would write them all again. The submitted rows
   * are dropped first, the way a refused completion drops them, so even a
   * navigation that never arrives leaves no Import armed over them; and it is
   * not awaited, with a failed chunk load swallowed, since the global handler
   * would replace the round's notice with a generic one. A wizard destroyed
   * during the write has nowhere to leave from, and the reader has already
   * moved on, so nothing is navigated.
   */
  private leaveForTransactions(): void {
    this.keepOnlyRows(this.extractedTransactions().filter(t => !t.selected));
    if (this.destroyRef.destroyed) return;
    this.router.navigate(['/transactions'], {
      replaceUrl: true,
      queryParams: { showAll: 'true' }
    }).catch(() => undefined);
  }

  goBack(): void {
    this.router.navigate(['/transactions']);
  }

  getErrorIcon(): string {
    switch (this.processingErrorType()) {
      case 'rate_limit': return 'schedule';
      case 'auth': return 'vpn_key_off';
      case 'network': return 'wifi_off';
      case 'quota': return 'account_balance_wallet';
      case 'server': return 'cloud_off';
      case 'timeout': return 'hourglass_empty';
      case 'incomplete': return 'content_cut';
      default: return 'error_outline';
    }
  }

  /**
   * What to show as the error body. A provider's own wording cannot be
   * translated, so it is shown as-is; anything the app raised itself has a
   * key and is shown in the user's language.
   */
  getErrorMessage(): string {
    const key = this.processingErrorKey();
    return key ? this.t(key) : (this.processingError() ?? '');
  }

  getErrorTitle(): string {
    switch (this.processingErrorType()) {
      case 'rate_limit': return this.t('import.errorTitleRateLimit');
      case 'auth': return this.t('import.errorTitleAuth');
      case 'network': return this.t('import.errorTitleNetwork');
      case 'quota': return this.t('import.errorTitleQuota');
      case 'server': return this.t('import.errorTitleServer');
      case 'timeout': return this.t('import.errorTitleTimeout');
      case 'incomplete': return this.t('import.errorTitleIncomplete');
      default: return this.t('import.errorTitleGeneral');
    }
  }

  retryProcessing(): void {
    // Cleared while no run can start, the card would claim nothing was found.
    if (this.processingBusy() || this.shareDraining()) return;
    this.processingError.set(null);
    this.queuedOfflineCount.set(0);
    this.processingErrorKey.set(null);
    this.processingErrorType.set('unknown');
    this.processingErrorRetryable.set(true);
    this.processFiles();
  }

  /**
   * Opens the AI screen, the one that holds the provider keys: the error card
   * offers it for a key that was refused or has run out of quota.
   */
  goToSettings(): void {
    // /profile was never a registered route, so this silently landed on the
    // dashboard via the catch-all. The API keys live on the AI screen.
    this.router.navigate(['/ai']);
  }
}
