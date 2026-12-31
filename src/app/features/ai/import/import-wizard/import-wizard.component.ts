import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ErrorHandler, Injector, OnDestroy, OnInit, ViewChild, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, concatMap, filter, from, map, merge, skipWhile, take, tap } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { MatStepperModule, MatStepper } from '@angular/material/stepper';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';

import { FailedSaveWordsService } from '../../../../core/services/failed-save-words.service';
import { AIImportService, AI_QUEUED_OFFLINE, IMPORT_NOT_STARTED, IMPORT_READBACK_FAILED } from '../../../../core/services/ai-import.service';
import { AIStrategyService } from '../../../../core/services/ai-strategy.service';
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
import { joinImportResults } from './join-import-results';
import { DuplicateWarningComponent, DuplicateInfo } from '../duplicate-warning/duplicate-warning.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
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
import { AIErrorInfo, AI_QUEUE_WRITE_PARTIAL } from '../../../../core/utils/ai-error.utils';
import { looksLikeImageFile } from '../../../../core/utils/file.utils';
import { signedFigure } from '../../../../core/utils/money-display.utils';
import { errorCode } from '../../../../core/utils/firebase-error.utils';
import {
  ReviewNotices,
  aiFailureLine,
  closeSentence,
  countSentences,
  importFailureKey,
  joinSentences,
  needsDateAnswer,
  queuedReceiptLine,
  reviewNoticesFrom,
  rowIsUnfilled,
  sumByCurrency,
  wholeImportFailureKey,
} from '../../../../core/utils/import-review.utils';
import { clearLostShareNote, lostShareNoted } from '../../../../core/utils/lost-share.utils';
import { swallowed } from '../../../../core/utils/swallowed.utils';

/** What a door puts in its navigation's state when it hands a review over. */
interface HandOffState {
  importResult?: ImportResult;
  fromCamera?: boolean;
  multiImage?: boolean;
  door?: Exclude<ReceiptDoor, 'queue'>;
}

type HandOff = HandOffState & { importResult: ImportResult };

/** One turn at the share source: what its failure to be read may still say. */
interface ShareDrain {
  /** The arrival says itself, by its `error=1`, that files were lost. */
  lost: boolean;
  /** Nobody is known to have shared, so a source that cannot be read is no lost share. */
  plain: boolean;
}

/**
 * How long a lost share waits for its turn at the share source to end, to be
 * said in one notice with what that turn finds. A source that has not
 * answered by then may never answer, so the lost share is said alone.
 */
export const LOST_SHARE_WAIT_MS = 4000;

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
    PageHeaderComponent,
    FitTextDirective,
    TranslatePipe
  ],
  providers: [APP_STEPPER_INTL_PROVIDER],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-wizard.component.html',
  styleUrl: './import-wizard.component.scss'
})
export class ImportWizardComponent implements OnInit, AfterViewInit, OnDestroy {
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private announcer = inject(AnnouncerService);
  private importService = inject(AIImportService);
  private strategyService = inject(AIStrategyService);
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
   * What a reload of this entry may offer: the handed-over results none of
   * whose rows can have been written, with the door and the photo count the
   * entry carries beside them. A first hand-off as it arrived; then whatever
   * `keepForReload` last decided; nothing once a round reached the record or
   * the hand-off is over. The entry is written from this and never read back
   * for it: a door's navigation to the page already shown replaces the
   * entry's state, so an earlier scan is gone from it before the next joins,
   * and a browser may refuse any write. A write that never started puts this
   * back (`restoreHandedOverReview`), which is not always the review on the
   * step: over rows the wizard read itself it is the scans alone.
   */
  private keptForReload: HandOff | null = null;
  /**
   * The navigation whose hand-off this wizard has already taken, by its id:
   * the one that built the wizard, whose review `ngOnInit` reads from the
   * history entry, and then each one read on its `NavigationEnd`. The entry's
   * state is a fresh clone after every write, so identity cannot tell a new
   * result from the held one, and the same navigation seen twice joins
   * nothing.
   */
  private seenNavigationId: number | null = null;
  /**
   * Hand-offs that landed while the wizard could not take them: its first
   * review not yet on the step, a run reading files, or a confirm writing
   * rows. Each is taken, in order, when that ends.
   */
  private waitingHandOffs: HandOff[] = [];
  /** The review `ngOnInit` read is not on the step yet: `ngAfterViewInit` puts it there a task later. */
  private firstHandOffSettling = signal(false);
  /** The warnings behind the rows on the review step, as `showReviewNotices` last took them. */
  private reviewWarnings: readonly ImportWarning[] = [];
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
  processingErrorType = signal<AIErrorInfo['type']>('unknown');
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
   * the connection returns, or at Sync Now while Auto-sync is off, so the
   * step says so rather than offering a retry that would only queue them
   * again. A count rather than a flag because the doors that reach it are the
   * multi-image doors, and a user told "the image was queued" after dropping
   * four would re-shoot the other three.
   */
  queuedOfflineCount = signal(0);
  /** What each card says of those photos. */
  queuedForLaterText = computed(() =>
    queuedReceiptLine(
      (k, p) => this.t(k, p),
      this.t('import.queuedForLater', { count: this.queuedOfflineCount() }),
      this.strategyService.preferences().autoSync,
    )
  );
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
  /** The upload step is the one shown, as the stepper last reported. */
  atUpload = signal(true);
  /**
   * A share arrived while the wizard could not take it and waits at its
   * source. Raised before the source is counted, so a wizard that closes
   * during the count still answers for it, and lowered where nothing waits.
   */
  private shareDeferred = signal(false);
  /** How many waiting shares the last notice spoke for, so an arrival of the same ones says nothing. */
  private sharesSaidWaiting = 0;
  /**
   * An arrival said that files were lost, and no notice has told the reader
   * yet. The note says the same and lasts through a reload; this holds where
   * the browser keeps no note.
   */
  private lostUnsaid = false;
  /** Runs while a lost share waits to be said, for `LOST_SHARE_WAIT_MS` at most. */
  private lostWait: ReturnType<typeof setTimeout> | undefined;
  /** The turns at the share source that no address asks for: a plain visit's, and a deferred share's. */
  private drainRequests = new Subject<ShareDrain>();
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
   * state: a run of the wizard's own files gives it no count and clears the
   * one a hand-off left. A joined hand-off counts the photos of both.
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
   * A share cannot be taken now: taking one empties the rows, so it waits
   * for a review, for the run or the write that leads to one or out of it,
   * and for a handed-over review not on its step yet.
   */
  private shareHeldOff = computed(() =>
    this.firstHandOffSettling() || this.isImporting() || this.processingBusy()
    || this.extractedTransactions().length > 0
  );
  /**
   * Takes a deferred share once nothing holds it off and the reader is at
   * the upload step: a re-pick emptied the review, or a run ended with no
   * rows. The card such a run leaves on the next step stands until the
   * reader has left it.
   */
  private takeDeferredShare = effect(() => {
    if (!this.shareDeferred() || !this.atUpload() || this.shareHeldOff()) return;
    untracked(() => this.drainRequests.next({ lost: false, plain: false }));
  });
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
   *
   * Each line carries its side's sign through `signedFigure`, joined to the
   * figure so a narrow card cannot break between them, and the empty side's
   * zero carries none (#614).
   */
  incomeLines = computed(() => this.moneyLines('+', this.selectedTotals().map(t => [t.currency, t.income])));
  expenseLines = computed(() => this.moneyLines('-', this.selectedTotals().map(t => [t.currency, t.expenses])));

  private moneyLines(sign: '+' | '-', figures: [string, number][]): string[] {
    const lines = figures
      .filter(([, amount]) => amount > 0)
      .map(([currency, amount]) => signedFigure(sign, amount, this.currencyService.formatCurrency(amount, currency)));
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
      .filter(info => info.transaction && info.transaction.isDuplicate);
  });

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translationService.t(key, params);
  }

  /**
   * Opens the categories read the category selector needs. That read stays
   * open while its listener lives, so it must not outlive the wizard.
   *
   * Every turn at the share source goes through the one queue here, so no
   * two read it at once: a share's arrival, a plain visit's one turn, and a
   * deferred share's. A visit that opens on a handed-over review takes none,
   * unless a lost share is noted, whose sentence that turn says.
   *
   * A lost share is noted as it arrives, since the flag that says so is taken
   * off the address at once and a reload would find neither.
   */
  ngOnInit(): void {
    this.categoryService.loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();

    this.seenNavigationId = this.router.currentNavigation()?.id ?? null;
    const state = history.state as HandOffState | undefined;

    if (state?.importResult && state?.fromCamera) {
      this.firstHandOffSettling.set(true);
      this.holdHandOff({ ...state, importResult: state.importResult });
    }

    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.onNavigationEnd());

    const flagged = this.route.snapshot.queryParamMap.get('source') === 'share';
    const plainVisit = !flagged && (!this.firstHandOffSettling() || lostShareNoted());
    const arrivals = this.route.queryParamMap.pipe(
      filter(p => p.get('source') === 'share'),
      tap(p => {
        if (p.get('error') === '1') {
          this.lostUnsaid = true;
          this.shareIntake.sayLostShareLater();
          this.sayLostShareInTime();
        }
        this.stripShareParams();
      }),
      map((p): ShareDrain => ({ lost: p.get('error') === '1', plain: false }))
    );
    merge(arrivals, this.drainRequests).pipe(
      concatMap(drain => from(
        this.consumeSharedFiles(drain).catch((error: unknown) => this.errorHandler.handleError(error))
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe();
    if (lostShareNoted()) this.sayLostShareInTime();
    if (plainVisit) this.drainRequests.next({ lost: false, plain: true });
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

  private async consumeSharedFiles(drain: ShareDrain): Promise<void> {
    if (this.shareHeldOff()) {
      await this.deferShare(drain);
      return;
    }
    this.shareDraining.set(true);
    try {
      await this.drainShares(drain);
    } finally {
      this.shareDraining.set(false);
      this.takeWaitingHandOffs();
    }
  }

  /**
   * Leaves a share at its source and says that it waits, once: the app sends
   * the same share again at every activation on iOS, and only a further one
   * is said again. Nothing is said where nothing waits, nor over a page the
   * reader has moved on to, nor once the wizard is free, since the share is
   * then taken at the next turn. A share the count found expired is said in
   * the same notice, or alone where nothing else is to be said: left for the
   * wizard that opens on the waiting one, it would be raised over what became
   * of the import. A plain visit whose source cannot be counted defers
   * nothing: it was promised no share, so none can be lost.
   */
  private async deferShare({ plain }: ShareDrain): Promise<void> {
    this.shareDeferred.set(true);
    let waiting: number;
    try {
      waiting = await this.shareIntake.holdPending();
    } catch (error) {
      swallowed(error, 'a source that cannot be counted is not said to hold anything, and is read once the wizard is free');
      if (plain) this.shareDeferred.set(false);
      if (!this.destroyRef.destroyed) this.sayOfShares();
      return;
    }
    if (waiting === 0) this.shareDeferred.set(false);
    const further = waiting > this.sharesSaidWaiting;
    this.sharesSaidWaiting = Math.min(this.sharesSaidWaiting, waiting);
    if (this.destroyRef.destroyed) return;
    if (waiting > 0 && !this.shareHeldOff()) {
      this.sayOfShares();
      return;
    }
    if (further) this.sharesSaidWaiting = waiting;
    const expired = this.shareIntake.takeExpired();
    this.sayOfShares(
      further ? this.t('import.shareWaiting', { count: waiting }) : '',
      expired > 0 ? this.t('import.shareExpired', { count: expired }) : ''
    );
  }

  /** Nothing is deferred any more: the source was read, or could not be. */
  private endDeferral(): void {
    this.shareDeferred.set(false);
    this.sharesSaidWaiting = 0;
  }

  /**
   * The one notice of a turn at the share source: that files were lost, where
   * that is still to be said, by this wizard's own arrival or by one turned
   * away at the sign-in or the lock, and `sentences`, that shares wait or have
   * expired, an empty one saying nothing. They are raised together at the end
   * of the turn, since a second notice would take the first off the screen and
   * have a screen reader hear a joined sentence twice. A turn whose source has
   * not answered in time has the lost share said without them, and says only
   * its own sentences when it ends.
   */
  private sayOfShares(...sentences: string[]): void {
    const said = sentences.filter(Boolean);
    const lost = this.lostUnsaid || lostShareNoted();
    clearTimeout(this.lostWait);
    this.lostWait = undefined;
    this.lostUnsaid = false;
    clearLostShareNote();
    if (lost && said.length > 0) {
      this.raiseRoundNotice('error', [this.t('import.shareLost'), ...said]);
    } else if (lost) {
      this.notifications.error(this.t('import.shareLost'));
    } else if (said.length > 0) {
      this.raiseRoundNotice('info', said);
    }
  }

  /** Bounds how long a lost share waits for a turn at the share source to end; a wait already running is kept. */
  private sayLostShareInTime(): void {
    this.lostWait ??= setTimeout(() => this.sayOfShares(), LOST_SHARE_WAIT_MS);
  }

  /**
   * Takes what waits at the share source onto the zone, and says what became
   * of the rest. A wizard that closed before the source answered says nothing
   * over the page the reader moved on to, which may be the lock screen or the
   * sign-in: what is unsaid goes back to the share intake for the next page.
   */
  private async drainShares({ lost, plain }: ShareDrain): Promise<void> {
    let accepted: File[];
    let refused: RefusedShare[];
    let expired: number;
    try {
      ({ accepted, refused, expired } = await this.shareIntake.consumeAll());
    } catch (error) {
      if (this.destroyRef.destroyed) {
        swallowed(error, 'the wizard has closed, so the next page says what was lost');
        if (!plain && !lost) this.shareIntake.sayLostShareLater();
        return;
      }
      this.endDeferral();
      if (plain) {
        swallowed(error, 'a plain visit was promised no share, so a source it cannot read is nothing lost');
      } else if (!lost) {
        this.lostUnsaid = true;
      }
      this.sayOfShares();
      return;
    }
    if (this.destroyRef.destroyed) {
      if (expired > 0) this.shareIntake.sayExpiredLater(expired);
      return;
    }
    this.endDeferral();
    this.sayOfShares(expired > 0 ? this.t('import.shareExpired', { count: expired }) : '');
    if (accepted.length === 0 && refused.length === 0) return;
    const zone = this.dropzone();
    if (!zone) {
      if (accepted.length > 0) this.onFilesSelected(accepted);
      return;
    }
    if (zone.adopt(accepted, refused).length > 0) this.onFilesSelected(zone.selectedFiles());
    if (this.stepper && this.stepper.selectedIndex !== 0) this.stepper.selectedIndex = 0;
  }

  ngAfterViewInit(): void {
    if (this.fromCamera && this.cameraImportResult) {
      setTimeout(() => {
        this.showHeldRows();
        if (this.stepper) {
          this.stepper.selectedIndex = 2;
        }
        this.scrollShellToTop();
        this.firstHandOffSettling.set(false);
        this.takeWaitingHandOffs();
      });
    }
  }

  /** A handed-over result becomes the review this wizard holds: its door, its batch, its notices and its photo count. */
  private holdHandOff(handOff: HandOff): void {
    const result = handOff.importResult;
    this.fromCamera = true;
    this.resultDoor = handOff.door ?? 'camera';
    this.isMultiImage = handOff.multiImage ?? false;
    this.cameraImportResult = result;
    this.keptForReload = handOff;
    this.processedBatches = [{
      source: result.source,
      fileType: result.fileType,
      rows: result.transactions.length
    }];
    this.showReviewNotices(result.warnings ?? []);
    this.multiImageMetadata.set(result.multiImageMetadata ?? null);
  }

  /** The held result's rows go on the review step, every one that is no duplicate ticked. */
  private showHeldRows(): void {
    const result = this.cameraImportResult!;

    this.extractedTransactions.set(result.transactions);
    this.duplicateChecks.set(result.duplicates);
    this.receiptRowIds.set(new Set(result.transactions.map(t => t.id)));

    const nonDuplicateIds = new Set(
      result.transactions
        .filter(t => !t.isDuplicate)
        .map(t => t.id)
    );
    this.selectedTransactionIds.set(nonDuplicateIds);
    this.refreshTagVocabulary(result.transactions);
  }

  /**
   * A door's hand-off to the page already shown (#603). The camera dialog and
   * the transaction form navigate here with `onSameUrlNavigation: 'reload'`,
   * so the navigation runs and the router keeps this wizard; its state is
   * read from the navigation, once per navigation id. Any other navigation
   * that ends while the wizard lives carries no review and is left alone.
   *
   * Only a navigation the app began hands a result over (#680): both doors
   * call `router.navigate`, whose trigger is `'imperative'`. One the browser
   * began, a Back or Forward between two entries of this page or a change of
   * the hash, can bring back the state of an entry whose review was already
   * taken, so its state is not read at all. Its id is still recorded first,
   * as every ended navigation's is: a navigation's trigger never changes, so
   * the order cannot change which are taken, and the id stays the one thing
   * that makes a taking happen once.
   */
  private onNavigationEnd(): void {
    const navigation = this.router.lastSuccessfulNavigation();
    if (!navigation || navigation.id === this.seenNavigationId) return;
    this.seenNavigationId = navigation.id;
    if (navigation.trigger !== 'imperative') return;
    const state = navigation.extras.state as HandOffState | undefined;
    if (!state?.importResult || !state.fromCamera) return;
    this.waitingHandOffs.push({ ...state, importResult: state.importResult });
    this.takeWaitingHandOffs();
  }

  /**
   * Takes each waiting hand-off once the wizard can: not while its first
   * review is still on its way to the step, a run is reading files, a
   * confirm is writing rows or a share is still being drained, whose files
   * would otherwise empty the review the hand-off had just opened. Each of
   * those calls this again as it ends.
   */
  private takeWaitingHandOffs(): void {
    if (
      this.destroyRef.destroyed || this.firstHandOffSettling() || this.runInFlight() || this.isImporting()
      || this.shareDraining()
    ) return;
    for (const handOff of this.waitingHandOffs.splice(0)) {
      if (this.extractedTransactions().length === 0) {
        this.startOverWith(handOff);
      } else {
        this.joinHandOff(handOff);
      }
    }
  }

  /**
   * A hand-off to a wizard that holds no rows is a first hand-off: a review
   * of its own, with nothing of an earlier one left to answer for, and no
   * notice. The navigation already put it in the history entry.
   */
  private startOverWith(handOff: HandOff): void {
    this.endHandOff();
    this.overruled.clear();
    this.recheckStamp.clear();
    this.processingError.set(null);
    this.holdHandOff(handOff);
    this.showHeldRows();
    this.openReviewStep();
  }

  /**
   * Whatever hand-off the wizard held is over: no result, no door but the
   * field's own first one, no photo count, and nothing of it left to answer
   * for in the history entry or the record. A run of the wizard's own files
   * ends one this way (#680), after `consumeHandedOverReview` has taken its
   * review out of the entry, so the rows read next are named, sized and
   * recorded as files this wizard read; a first hand-off begins from the
   * same state before it holds its own.
   */
  private endHandOff(): void {
    this.fromCamera = false;
    this.cameraImportResult = null;
    this.isMultiImage = false;
    this.multiImageMetadata.set(null);
    this.resultDoor = 'camera';
    this.recordReached = false;
    this.keptForReload = null;
  }

  /**
   * A hand-off to a wizard that holds rows joins them (#603).
   *
   * The held side is read from the review as it stands, so the reviewer's
   * edits and ticks are kept: `joinImportResults` leaves a held row as the
   * object it was. The arrived rows are appended, counted as their own
   * batch, and marked receipt rows as a first hand-off's are. Duplicates are
   * settled by the re-check's own pass, which honours an overruled verdict
   * and rewrites only a row whose verdict changed; the selection then gains
   * the arrived rows that are no duplicate and follows a held row only where
   * its verdict flipped.
   *
   * A wizard that read its own files has no handed-over result to join to,
   * so one is built from its state first, and from then on the review is a
   * handed-over one under the wizard's door.
   */
  private joinHandOff(handOff: HandOff): void {
    const arrived = handOff.importResult;
    const held = this.heldResult();
    const joined = joinImportResults(held, { ...arrived, warnings: arrived.warnings ?? [] });
    const added = new Set(joined.transactions.slice(held.transactions.length).map(row => row.id));
    const wasFlagged = new Map(joined.transactions.map(row => [row.id, row.isDuplicate]));

    if (!this.fromCamera) {
      this.resultDoor = 'wizard';
      this.fromCamera = true;
    }
    this.processedBatches.push({
      source: arrived.source,
      fileType: arrived.fileType,
      rows: arrived.transactions.length
    });
    this.extractedTransactions.set(joined.transactions);
    this.receiptRowIds.update(ids => new Set([...ids, ...added]));
    this.settleVerdicts(joined.duplicates.filter(c => c.matchType !== 'within_batch'));

    const rows = this.extractedTransactions();
    const selection = new Set(this.selectedTransactionIds());
    for (const row of rows) {
      if (added.has(row.id)) {
        if (!row.isDuplicate) selection.add(row.id);
      } else if (row.isDuplicate !== wasFlagged.get(row.id)) {
        if (row.selected) selection.add(row.id); else selection.delete(row.id);
      }
    }
    this.selectedTransactionIds.set(selection);

    this.cameraImportResult = { ...joined, transactions: rows, duplicates: this.duplicateChecks() };
    this.showReviewNotices(joined.warnings);
    this.multiImageMetadata.set(joined.multiImageMetadata ?? null);
    this.isMultiImage = (joined.multiImageMetadata?.totalImages ?? 0) > 1;
    this.refreshTagVocabulary(rows);
    this.openReviewStep();
    this.notifications.info(this.t('import.scanJoined', { count: added.size }));
    this.keepForReload(handOff);
  }

  /**
   * The review this wizard holds, as one result a hand-off can join: the
   * handed-over one with the rows and checks as they stand now, or, for
   * files the wizard read itself, one built from its own state.
   */
  private heldResult(): ImportResult {
    const transactions = this.extractedTransactions();
    const duplicates = this.duplicateChecks();
    if (this.fromCamera && this.cameraImportResult) {
      return { ...this.cameraImportResult, transactions, duplicates, warnings: [...this.reviewWarnings] };
    }
    const batch = this.batchDescriptor();
    return {
      ...batch,
      transactions,
      confidence: transactions.reduce((sum, row) => sum + row.categoryConfidence, 0) / transactions.length,
      warnings: [...this.reviewWarnings],
      duplicates,
      sourceFiles: this.sourceImageFiles(),
      ...(this.imageDiagnostics ? { diagnostics: this.imageDiagnostics } : {}),
    };
  }

  /**
   * What a reload of this entry restores after a join.
   *
   * A review that came through a door, no round of it having reached the
   * record: both scans, as the review stood when the second joined.
   *
   * Otherwise the entry cannot hold the whole review. The held side is one
   * the wizard read itself (`resultDoor` is `'wizard'` only then,
   * `joinHandOff` being the one place that sets it), and a reload restores an
   * entry as one batch of receipt rows, which rows read from a CSV are not;
   * or a round reached the record, and the review still holds rows that may
   * have landed. Then the entry holds the arrived results alone, as their
   * doors handed them over and joined in the order they came, under the
   * first one's door: the one already kept with this one, or this one when
   * none is kept. So two scans over a CSV are both restored, and nothing
   * already imported is offered again.
   *
   * A browser that refuses the write leaves the entry as the navigation left
   * it; what was to be written is still held, for a later putting back.
   */
  private keepForReload(handOff: HandOff): void {
    const wholeReview = !this.recordReached && this.resultDoor !== 'wizard';
    const earlier = this.keptForReload;
    if (wholeReview) {
      this.keptForReload = { importResult: this.cameraImportResult!, door: this.resultDoor, multiImage: this.isMultiImage };
    } else if (!earlier) {
      this.keptForReload = {
        importResult: handOff.importResult,
        door: handOff.door ?? 'camera',
        multiImage: handOff.multiImage ?? false,
      };
    } else {
      const importResult = this.arrivalsJoined(earlier.importResult, handOff.importResult);
      this.keptForReload = {
        importResult,
        door: earlier.door ?? 'camera',
        multiImage: (importResult.multiImageMetadata?.totalImages ?? 0) > 1,
      };
    }
    this.writeKeptForReload();
  }

  /**
   * Two results as their doors handed them over, as one a reload can open:
   * joined as a review joins them, either side's warnings allowed to be
   * missing, and then given the pass for a row that repeats another of the
   * batch, which the review on the step gets from its own re-check, so one
   * receipt scanned twice is not offered ticked twice.
   */
  private arrivalsJoined(earlier: ImportResult, arrived: ImportResult): ImportResult {
    const joined = joinImportResults(
      { ...earlier, warnings: earlier.warnings ?? [] },
      { ...arrived, warnings: arrived.warnings ?? [] }
    );
    const repeats = this.duplicateService.findWithinBatchDuplicates(joined.transactions, joined.duplicates);
    if (repeats.length === 0) return joined;
    const flagged = new Set(repeats.map(check => check.transactionId));
    return {
      ...joined,
      duplicates: [...joined.duplicates, ...repeats],
      transactions: joined.transactions.map(row =>
        flagged.has(row.id) ? { ...row, isDuplicate: true, duplicateOf: undefined, selected: false } : row
      ),
    };
  }

  /**
   * Writes what a reload may offer into the current entry, beside the
   * entry's other keys, and says whether the browser took it. The door and
   * the photo count go in only where they are known: a first hand-off's
   * entry keeps the keys its door gave it.
   */
  private writeKeptForReload(): boolean {
    const kept = this.keptForReload;
    if (!kept) return false;
    try {
      history.replaceState({
        ...(history.state ?? {}),
        importResult: kept.importResult,
        fromCamera: true,
        ...(kept.door !== undefined ? { door: kept.door } : {}),
        ...(kept.multiImage !== undefined ? { multiImage: kept.multiImage } : {}),
      }, '');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Move to the review step from whichever step is shown, after the next
   * render: a wizard that was linear until this hand-off, or one whose steps
   * a write had locked, lets the move through only once the template has
   * caught up (`returnToReview`). The step then starts at its top, as a
   * first hand-off's does.
   */
  private openReviewStep(): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        if (this.stepper) {
          this.stepper.selectedIndex = 2;
        }
        this.scrollShellToTop();
      },
      { injector: this.injector }
    );
  }

  /**
   * The review step a hand-off opens starts at the top of the shell's
   * scroller (#602): the reader came from a page, or a step, scrolled
   * somewhere else, and the rows just handed over begin at the top. Only a
   * hand-off does this; a reader's own step change leaves the scroller where
   * it is.
   */
  private scrollShellToTop(): void {
    document.querySelector('.main-container')?.scrollTo({ top: 0 });
  }

  /**
   * A share still deferred outlives the wizard, whichever way the reader
   * left: a fresh wizard opens on it once the navigation that closed this one
   * has ended, and not before, since the two would replace each other. Where
   * that navigation is a notice's View, which lands on Transactions with a row
   * to open, the wizard waits until the reader leaves that page: opened at
   * once, it would take the page away while it still reads the row. The page
   * takes the row off its address with a navigation of its own, so what is
   * waited for is another path. A lost share no turn has said yet is left to
   * the page the first navigation opens.
   */
  ngOnDestroy(): void {
    this.revokePreviews();
    clearTimeout(this.lostWait);
    if (this.lostUnsaid) {
      this.lostUnsaid = false;
      this.shareIntake.sayLostShareLater();
    }
    if (!this.shareDeferred()) return;
    let toRow = false;
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      skipWhile(({ urlAfterRedirects }, index) => {
        const [path, query] = urlAfterRedirects.split(/[?#]/);
        if (index === 0) toRow = new URLSearchParams(query).has('tx');
        return toRow && path === '/transactions';
      }),
      take(1)
    ).subscribe(() => void this.shareIntake.openIfPending());
  }

  onFilesSelected(files: File[]): void {
    this.selectedFiles.set(files);
    this.showPreviewsOf(files);
    this.extractedTransactions.set([]);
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
   *
   * A run ends any hand-off the wizard held (#680): the handed-over review
   * leaves the history entry first, while the wizard still knows it holds
   * one, and then the hand-off itself is let go, so a run that fails has no
   * review to reload into, its rows having been emptied here already.
   */
  async processFiles(): Promise<void> {
    if (this.processingBusy() || this.shareDraining()) return;
    this.consumeHandedOverReview();
    this.endHandOff();
    this.runInFlight.set(true);
    this.processingError.set(null);
    this.queuedOfflineCount.set(0);
    this.answerIncomplete.set(false);
    this.pagesTruncated.set(null);
    this.extractedTransactions.set([]);
    this.receiptRowIds.set(new Set());
    this.duplicateChecks.set([]);
    this.overruled.clear();
    this.recheckStamp.clear();
    this.processedBatches = [];
    this.imageDiagnostics = null;

    const files = this.selectedFiles();
    const imageFiles = files.filter(f => looksLikeImageFile(f));
    const nonImageFiles = files.filter(f => !looksLikeImageFile(f));

    const receiptAttempt = imageFiles.length >= 1 && this.imageKind() === 'receipt'
      ? this.receiptAttempts.begin('wizard', 'receipt_image', imageFiles)
      : null;
    const warnings: ImportWarning[] = [];

    try {
      if (imageFiles.length >= 1) {
        try {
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
          const sentinel = error instanceof Error ? error.message : '';
          if (sentinel !== AI_QUEUED_OFFLINE && sentinel !== AI_QUEUE_WRITE_PARTIAL) {
            throw error;
          }
          receiptAttempt?.failed(error);
          this.selectedFiles.update(list => list.filter(f => !imageFiles.includes(f)));
          this.dropzone()?.forget(imageFiles);
          this.showPreviewsOf(this.selectedFiles());
          if (sentinel === AI_QUEUE_WRITE_PARTIAL) {
            throw error;
          }
          this.queuedOfflineCount.set(imageFiles.length);
        }
      }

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
      receiptAttempt?.failed(error);
    } finally {
      this.runInFlight.set(false);
      this.showReviewNotices(warnings);
      this.takeWaitingHandOffs();
    }
  }

  /** Both review-step notices, from one mapping of the warnings behind the rows. */
  private showReviewNotices(warnings: readonly ImportWarning[]): void {
    this.reviewWarnings = warnings;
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
      const flipped = this.settleVerdicts([
        ...this.duplicateChecks().filter(c =>
          c.matchType !== 'within_batch' && !appliedIds.has(c.transactionId)
        ),
        ...applied,
      ]);
      this.updateSelectedIds();
      if (flipped > 0) {
        this.announcer.announce(this.t('import.announceVerdictsChanged', { count: flipped }));
      }
    } finally {
      this.rechecksInFlight.update(n => n - 1);
    }
  }

  /**
   * The verdicts over the rows as they stand, from the stored checks given
   * and a within-batch pass run again from nothing, less the rows the
   * reviewer overruled. A row is rewritten only when its verdict changed.
   * The second half of a re-check, and the whole of what a joined hand-off
   * needs: its stored checks came with it. Returns how many rows flipped.
   */
  private settleVerdicts(storedOnly: DuplicateCheck[]): number {
    const rows = this.extractedTransactions();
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
    this.duplicateChecks.set(merged);
    this.extractedTransactions.set(reconciled);
    return reconciled.filter((row, i) => row.isDuplicate !== rows[i].isDuplicate).length;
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
   * The count of images is the capture's, or the upload's own when it is two
   * or more files and every one of them is an image; a mixed batch has none.
   */
  private batchDescriptor(): {
    source: ImportSource; fileType: ImportFileType; fileName: string; fileSize: number; imageCount?: number;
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

    const selected = this.selectedFiles();
    const imageCount = fromCamera
      ? this.cameraImportResult!.imageCount
      : selected.length > 1 && selected.every(f => looksLikeImageFile(f)) ? selected.length : undefined;

    return dominant
      ? { source: dominant.source, fileType: dominant.fileType, fileName, fileSize, imageCount }
      : { source: 'csv', fileType: 'generic_csv', fileName, fileSize, imageCount };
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
        provenance,
        batch.imageCount
      );
      this.reachRecord();

      if (this.processedBatches.some(b => b.fileType === 'receipt_image')) {
        try {
          this.analytics.trackReceiptConfirm(buildReceiptConfirmPayload(door, diagnostics, result));
        } catch (error) {
          swallowed(error, 'the import has landed, and a throw from its analytics event must not report it as failed');
        }
      }

      const photoSentences = [
        result.receiptsSkipped
          ? this.t('import.importPhotosSkipped', { count: result.receiptsSkipped })
          : '',
        result.receiptsFailed
          ? this.t('import.importPhotosFailed', { count: result.receiptsFailed })
          : '',
      ];

      if (result.errorCount > 0) {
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

      const message = this.t('import.importComplete', { count: result.successCount });
      const photoMissing = photoSentences.some(sentence => !!sentence);
      this.raiseRoundNotice(photoMissing ? 'info' : 'success', [message, ...photoSentences]);

      this.leaveForTransactions();
    } catch (error) {
      const notStarted = error instanceof Error && error.message === IMPORT_NOT_STARTED;
      if (!notStarted) this.reachRecord();
      if (error instanceof Error && error.message === IMPORT_READBACK_FAILED) {
        this.notifications.info(this.t('import.importSavedHistoryUnavailable'));
        this.leaveForTransactions();
        return;
      }
      if (notStarted) {
        this.restoreHandedOverReview();
        this.raiseRoundNotice('error', [this.failedSave.words(error, this.t('import.importFailed'))]);
        return;
      }
      const key = wholeImportFailureKey({
        message: error instanceof Error ? error.message : undefined,
        code: errorCode(error),
      });
      this.raiseRoundNotice('error', [this.t(key)]);

      this.keepOnlyRows(this.extractedTransactions().filter(t => !t.selected));

      if (!this.destroyRef.destroyed && this.waitingHandOffs.length === 0) {
        this.router.navigate(['/import/history'], { replaceUrl: true }).catch(() => undefined);
      }
    } finally {
      this.isImporting.set(false);
      this.takeWaitingHandOffs();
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
    } catch (error) {
      swallowed(error, 'a browser that refuses the history write leaves the handoff in place, and the import goes on');
    }
  }

  /**
   * A round reached the history record, so rows of the review may have
   * landed: nothing held for a reload may be offered again, and from here a
   * scan that joins is kept apart from the review (`keepForReload`).
   */
  private reachRecord(): void {
    this.recordReached = true;
    this.keptForReload = null;
  }

  /**
   * After a write that never started, put back into the wizard's history
   * entry what a reload may offer (`keptForReload`): nothing was written, so
   * a reload may offer it again, as it did before Import was pressed. That
   * is the handed-over review, or, over rows the wizard read itself, the
   * scans that joined them and not the review on the step (#685). Once a
   * round has reached the record nothing is held, so a later refusal puts
   * nothing back, unless a scan has joined since, which then goes back
   * alone. Every other ending leaves the entry consumed. A wizard torn down
   * during the write puts nothing back, since the current entry is then
   * another page's; and a browser that refuses the write leaves the entry as
   * it is, the way the consume does, with the value still held for the next
   * putting back.
   */
  private restoreHandedOverReview(): void {
    if (!this.fromCamera || this.destroyRef.destroyed) return;
    this.writeKeptForReload();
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
   * A confirm round's one notice, or a waiting or an expired share's: its parts joined, up
   * for the tone's own duration and `NOTICE_MS_PER_EXTRA_SENTENCE` more for
   * each sentence past the first, so the last is still on screen to be read. The sentences
   * are counted in the joined text rather than taken one a part, since a
   * part can carry two (`import.importPhotosFailed` does, in en and ja). An
   * empty part is no sentence and adds no time. A notice of several sentences
   * ends each with a stop, the last included; one of a single sentence stands
   * as its string is written.
   */
  private raiseRoundNotice(tone: NotificationTone, parts: readonly string[]): void {
    const t = (key: string, params?: Record<string, string | number>): string => this.t(key, params);
    const joined = parts.reduce((lead, next) => joinSentences(t, lead, next), '');
    const sentences = countSentences(joined);
    const message = sentences > 1 ? closeSentence(t, joined) : joined;
    const durationMs = NOTIFICATION_DURATION_MS[tone] + Math.max(0, sentences - 1) * NOTICE_MS_PER_EXTRA_SENTENCE;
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
    if (this.destroyRef.destroyed || this.waitingHandOffs.length > 0) return;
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
      case 'no_provider': return 'key_off';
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
    if (!key) return this.processingError() ?? '';
    return aiFailureLine((k, p) => this.t(k, p), key, this.strategyService.preferences().autoSync);
  }

  getErrorTitle(): string {
    switch (this.processingErrorType()) {
      case 'rate_limit': return this.t('import.errorTitleRateLimit');
      case 'auth': return this.t('import.errorTitleAuth');
      case 'no_provider': return this.t('import.errorTitleNoProvider');
      case 'network': return this.t('import.errorTitleNetwork');
      case 'quota': return this.t('import.errorTitleQuota');
      case 'server': return this.t('import.errorTitleServer');
      case 'timeout': return this.t('import.errorTitleTimeout');
      case 'incomplete': return this.t('import.errorTitleIncomplete');
      default: return this.t('import.errorTitleGeneral');
    }
  }

  retryProcessing(): void {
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
   * offers it when no provider is set up, and for a key that was refused or
   * has run out of quota.
   */
  goToSettings(): void {
    this.router.navigate(['/ai']);
  }
}
