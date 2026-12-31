import { Injectable, NgZone, inject, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import {
  MAX_RETRY_COUNT,
  OfflineQueueService,
  queuedImageFile,
  queueRowTxId,
} from './offline-queue.service';
import { AIStrategyService } from './ai-strategy.service';
import {
  INVALID_AMOUNT_ERROR,
  RECEIPT_ATTACH_FAILED,
  RECEIPT_IMAGE_LIMIT_ERROR,
  SaveLandedError,
  TransactionService,
} from './transaction.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
  NOTIFICATION_DURATION_MS,
  NotificationService,
} from './notification.service';
import { TranslationService } from './translation.service';
import { AuthService } from './auth.service';
import { ClientGoneService } from './client-gone.service';
import { ReceiptAttemptService } from './receipt-attempt.service';
import { CategoryService } from './category.service';
import { ProcessedTransaction } from './ai-types';
import { imageMetadataOf, resolveImportDate, toCreateTransactionDTO } from '../utils/import-dto.utils';
import { closeSentence, countSentences, joinSentences, readerFlaggedType } from '../utils/import-review.utils';
import { planReceiptAttachments } from '../utils/receipt-attachment.utils';
import { gradeCategorySuggestion } from '../utils/categorization.utils';
import { baseCurrencyOf, CreateTransactionDTO, gradeNeedsVerification, ImagePositionMetadata } from '../../models';

/**
 * How long a pass of the drain may stay open before what has landed is said
 * without waiting for the rest. A read can hang, and one that does must not
 * keep the word on every other receipt.
 */
export const DRAIN_NOTICE_CAP_MS = 30_000;

/** What one try of a receipt has in the ledger, by row id, kept as each row lands or is found there. */
interface DrainProgress {
  landed: Set<string>;
  /** Of `landed`, the rows this try wrote rather than found. */
  written: Set<string>;
  /** Of `landed`, the rows whose type, amount or date the reader doubted. */
  doubted: Set<string>;
}

/**
 * How a receipt's last try in the pass ended: every row that can land in, or
 * failed and waiting for another try or out of tries, `partly` where some of
 * its rows are in the ledger.
 */
type ReceiptEnd = 'landed' | 'staying' | 'partlyStaying' | 'spent' | 'partlySpent';

/** What the try that landed a receipt left out: rows, and photos by why each is on no row. */
interface DrainLosses {
  /** Rows the ledger did not take. */
  rows: number;
  photosPastLimit: number;
  photosNotUploaded: number;
  /** Photos whose every row was refused, so none was left to carry them. */
  photosWithoutRow: number;
}

const NOTHING_LOST: DrainLosses = { rows: 0, photosPastLimit: 0, photosNotUploaded: 0, photosWithoutRow: 0 };

/** What the pass did with one receipt, over every try of it. */
interface ReceiptOutcome {
  end: ReceiptEnd;
  /** Rows said as imported. */
  imported: number;
  losses: DrainLosses;
  written: Set<string>;
  doubted: Set<string>;
}

/**
 * The receipts said together: every one handed over while the pass is open,
 * by one sync or by two. `inFlight` is how many tries have not ended yet, and
 * `tallies` holds what the ended ones did, by the account that queued the
 * receipt and then by the receipt, since a second sync may hand one that
 * failed over again while the pass is open.
 */
interface DrainPass {
  inFlight: number;
  tallies: Map<string, Map<string, ReceiptOutcome>>;
  cap?: ReturnType<typeof setTimeout>;
}

/**
 * Coordinates the asynchronous side of the offline queue.
 *
 * OfflineQueueService.syncQueue() marks queued items as `processing` and
 * dispatches a `process-queued-image` event, but it cannot await the actual
 * work. This service listens and does it: a queued image goes through the AI
 * strategy and the rows it yields are written to the ledger. The item's queue
 * status then comes from the real outcome — `completed` once every row that
 * can ever land is in the ledger, and `failed` (which increments its retry
 * count) while anything is still worth another attempt. The receipts drained
 * together are one pass, and what it did is said in one notice. Draining is
 * replayable: the same image processed twice writes its rows once, so an item
 * reclaimed after a crash can simply be run again.
 *
 * It is instantiated eagerly at startup (via provideAppInitializer in
 * app.config.ts) so its listener is attached before any sync fires.
 *
 * Rows are written through toCreateTransactionDTO, so what the reader filled
 * is what lands. A date the reader doubted is resolved to drain time the same
 * way the review lanes resolve theirs, but the confidence mark that decision
 * leaves behind is dropped here — there is no review surface on this door to
 * show it to. No grade is written with a row either. The doubt is said
 * instead: a landed row whose type or amount the reader doubted, or whose date
 * was resolved to drain time, is counted in the pass's notice among the rows
 * that need a second look.
 */
@Injectable({ providedIn: 'root' })
export class OfflineQueueProcessorService implements OnDestroy {
  private queue = inject(OfflineQueueService);
  private aiStrategy = inject(AIStrategyService);
  private transactionService = inject(TransactionService);
  private notifications = inject(NotificationService);
  private translation = inject(TranslationService);
  private authService = inject(AuthService);
  private receiptAttempts = inject(ReceiptAttemptService);
  private categoryService = inject(CategoryService);
  private router = inject(Router);
  private zone = inject(NgZone);
  private client = inject(ClientGoneService);

  /** The pass a receipt handed over now joins, until it ends or its cap comes. */
  private openPass: DrainPass | null = null;
  /** Every pass with a receipt still being read, the open one and those past their cap. */
  private passes = new Set<DrainPass>();
  /** The rows a notice has already asked for a second look at, by row id, since the app was opened. */
  private askedAbout = new Set<string>();

  /**
   * Counts the receipt into its pass before anything is awaited: a sync
   * dispatches all its receipts in one synchronous loop, so the pass knows of
   * every one before the first can end.
   */
  private imageHandler = (event: Event): void => {
    const { id } = (event as CustomEvent<{ id: string }>).detail;
    const pass = this.joinPass();
    void this.processQueuedImage(id, pass).finally(() => this.leavePass(pass));
  };

  constructor() {
    window.addEventListener('process-queued-image', this.imageHandler);
  }

  ngOnDestroy(): void {
    window.removeEventListener('process-queued-image', this.imageHandler);
    for (const pass of this.passes) clearTimeout(pass.cap);
    this.passes.clear();
    this.openPass = null;
  }

  private joinPass(): DrainPass {
    let pass = this.openPass;
    if (!pass) {
      pass = { inFlight: 0, tallies: new Map() };
      this.openPass = pass;
      this.passes.add(pass);
      this.startCap(pass);
    }
    pass.inFlight++;
    return pass;
  }

  /** The last receipt to end closes the pass and has it said. */
  private leavePass(pass: DrainPass): void {
    pass.inFlight--;
    if (pass.inFlight > 0 || !this.passes.delete(pass)) return;
    clearTimeout(pass.cap);
    if (this.openPass === pass) this.openPass = null;
    this.say(pass);
  }

  /**
   * After `DRAIN_NOTICE_CAP_MS` says what the pass has so far and closes it to
   * newcomers, so a read that hangs holds up neither the receipts beside it
   * nor the next sync. The receipts still being read stay with the closed
   * pass: the last of them to end has what came late said in a notice of its
   * own, and where one never ends the late results wait one more cap
   * (`fileOutcome`).
   */
  private startCap(pass: DrainPass): void {
    pass.cap = this.zone.runOutsideAngular(() => setTimeout(() => this.zone.run(() => {
      pass.cap = undefined;
      if (this.openPass === pass) this.openPass = null;
      this.say(pass);
    }), DRAIN_NOTICE_CAP_MS));
  }

  /**
   * Files how a try of a receipt ended in its owner's tally, in place of what
   * an earlier try of it in the same pass filed: the receipt is one receipt,
   * and only its last end is true. What the earlier try wrote stays counted,
   * and what it doubted, since those rows are in the ledger whatever the
   * later one read.
   *
   * A receipt that landed counts every row it has in the ledger as imported,
   * one an earlier drain wrote among them. A failed one counts only the rows
   * written in this pass: its sentence says it is partly in, and a count of
   * rows an earlier drain wrote would be said again on every try.
   *
   * Sets a cap running where the pass's own has gone.
   */
  private fileOutcome(
    pass: DrainPass, owner: string, id: string, end: ReceiptEnd, progress: DrainProgress, losses = NOTHING_LOST,
  ): void {
    const receipts = pass.tallies.get(owner) ?? new Map<string, ReceiptOutcome>();
    pass.tallies.set(owner, receipts);
    const before = receipts.get(id);
    const written = new Set([...(before?.written ?? []), ...progress.written]);
    receipts.set(id, {
      end,
      imported: end === 'landed' ? new Set([...written, ...progress.landed]).size : written.size,
      losses,
      written,
      doubted: new Set([...(before?.doubted ?? []), ...progress.doubted]),
    });
    if (pass.cap === undefined && this.passes.has(pass)) this.startCap(pass);
  }

  /**
   * One notice for what the pass did since it was last said, to the account
   * signed in now and about its own receipts alone. What it did for another
   * account is dropped: a tally never speaks to anyone but its owner. A pass
   * with nothing for this account says nothing.
   *
   * The sentences are always in one order: how many transactions are in the
   * ledger, with how many rows were skipped; how many receipt photos are on no
   * transaction, a sentence for each reason, since the transactions they
   * belong to did land; how many rows need a second look; then the receipts that failed, those that stay in the queue
   * before those out of tries. Those that stay are one sentence whichever of
   * their rows are in, since neither asks anything of the reader. Those out of
   * tries are told apart, none of their rows in before some, because a new
   * scan of a half-landed receipt would write its landed rows twice.
   *
   * Every doubted row of a receipt that landed is counted, on a replay again,
   * since the failure notice an earlier try raised had no *View* to press. Of
   * a receipt that failed, a row is counted where the pass wrote it or is the
   * first to doubt it: one an earlier notice asked about and this pass only
   * found in the ledger is not, or a receipt that keeps failing would ask
   * about the same row on every try. A row whose doubt was never said, its
   * owner gone before the notice or the app closed, is still asked about.
   *
   * No receipt is said to stay in a queue that holds nothing: it was cleared
   * while the pass was still reading. The rows written stay counted, and with
   * none there is nothing to say. A queue closed for an upgrade counts 0 over
   * entries still on disk, so there the sentence stands. One cleared and filled
   * again before the notice is not told apart from one never cleared.
   *
   * With a failure among them it is an error notice with nothing to press.
   * With rows to check and no failure it carries *View*, which opens the first
   * of them, since nobody was asked before they were written. Otherwise it
   * says the count, as a success, or as an info notice where a row or a photo
   * was left out. It stays up `NOTICE_MS_PER_EXTRA_SENTENCE` longer for each
   * sentence past its first, counted in the joined text.
   */
  private say(pass: DrainPass): void {
    const owner = this.authService.userId();
    const receipts = [...((owner && pass.tallies.get(owner)) || new Map<string, ReceiptOutcome>()).values()];
    pass.tallies.clear();
    if (!owner || receipts.length === 0) return;

    const ended = (end: ReceiptEnd): number => receipts.filter((receipt) => receipt.end === end).length;
    const importedRows = receipts.reduce((sum, receipt) => sum + receipt.imported, 0);
    const lost = (what: keyof DrainLosses): number =>
      receipts.reduce((sum, receipt) => sum + receipt.losses[what], 0);
    const skipped = lost('rows');
    const doubted = receipts.flatMap((receipt) =>
      [...receipt.doubted].filter((row) =>
        receipt.end === 'landed' || receipt.written.has(row) || !this.askedAbout.has(row)));
    const emptied = !this.queue.closedForUpgrade()
      && this.queue.pendingCount() + this.queue.readingCount() === 0;
    const staying = emptied ? 0 : ended('staying');
    const partlyStaying = emptied ? 0 : ended('partlyStaying');

    const t = (key: string, params?: Record<string, string | number>): string => this.translation.t(key, params);
    const counted = (key: string, count: number, params: Record<string, number> = {}): string =>
      count > 0 ? t(key, { count, ...params }) : '';
    const join = (...sentences: string[]): string =>
      sentences.reduce((lead, next) => joinSentences(t, lead, next), '');

    const imported = skipped > 0
      ? t('settings.transactionsImportedPartial', { count: importedRows, skipped })
      : counted('settings.transactionsImported', importedRows);
    const photos = join(
      counted('import.importPhotosSkipped', lost('photosPastLimit')),
      counted('import.importPhotosFailed', lost('photosNotUploaded')),
      counted('import.drainedPhotosNoRow', lost('photosWithoutRow')),
    );
    const toCheck = counted('import.drainedRowsToCheck', doubted.length);
    const failures = join(
      staying > 0 && partlyStaying > 0
        ? t('import.drainedReceiptsUnfinishedStay', { count: staying + partlyStaying })
        : join(
          counted('import.drainedReceiptsStay', staying),
          counted('import.drainedReceiptsPartlyStay', partlyStaying),
        ),
      counted('aiPage.queueOutOfTries', ended('spent'), { tries: MAX_RETRY_COUNT }),
      counted('aiPage.queuePartlyOutOfTries', ended('partlySpent'), { tries: MAX_RETRY_COUNT }),
    );
    const message = closeSentence(t, join(imported, photos, toCheck, failures));
    if (!message) return;
    for (const row of doubted) this.askedAbout.add(row);
    const extraMs = Math.max(0, countSentences(message) - 1) * NOTICE_MS_PER_EXTRA_SENTENCE;

    if (failures) {
      this.notifications.error(message, { durationMs: NOTIFICATION_DURATION_MS.error + extraMs });
    } else if (doubted.length > 0) {
      const view = t('common.view');
      const opens = t(
        doubted.length > 1 ? 'import.drainedActionOpensFirst' : 'transactions.savedActionOpens', { action: view },
      );
      const [txId] = doubted;
      this.notifications.withAction(message, view, {
        durationMs: NOTIFICATION_DURATION_MS.info + extraMs,
        announcement: join(message, opens),
      }).onAction(() => this.openRow(txId, owner));
    } else if (skipped > 0 || photos) {
      this.notifications.info(message, { durationMs: NOTIFICATION_DURATION_MS.info + extraMs });
    } else {
      this.notifications.success(message);
    }
  }

  /** Opens the row on Transactions, for the account whose ledger holds it. */
  private openRow(tx: string, owner: string): void {
    if (owner !== this.authService.userId()) return;
    const onTransactions = this.router.url.split(/[?#]/)[0] === '/transactions';
    void this.router.navigate(
      ['/transactions'],
      onTransactions
        ? { queryParams: { tx }, queryParamsHandling: 'merge', replaceUrl: true }
        : { queryParams: { tx } },
    );
  }

  /**
   * Run a queued receipt image through the AI strategy and record the outcome.
   *
   * What the model read is written straight to the ledger instead of being
   * parked for review: this runs without a review step — a reconnect or the
   * manual Sync Now, with no camera dialog open and possibly no one looking —
   * so there is nothing to route a review through, and a receipt held back
   * for one would sit unread until the user happened to go looking. The
   * snackbar is how they find out, and the rows are editable like any other.
   *
   * What came of it goes into `pass`, whose one notice says it with the
   * receipts drained beside it (`say`). A receipt that landed adds the rows it
   * has in the ledger, the rows and photos it lost and the rows its reader
   * doubted. One that could not be imported, for a read that found nothing, a
   * read that threw, or rows the ledger did not take after a good read, is
   * added by `markNotImported`; a `completed` mark that throws after every row
   * landed is added the same way. A failure is added only when the `failed`
   * mark landed, so never for an entry removed mid-read or on a closed queue,
   * and nothing is added for an entry that was never peeked or that is handed
   * back as `pending`, as one is whose owner is no longer the account signed
   * in once its try has thrown, after a sign-out or a switch of account while
   * the read was out. An owner who leaves while
   * the `failed` mark is written keeps the mark and is told nothing: the
   * notice would tell whoever is on the page of a receipt that is not theirs.
   *
   * The owner is asked for at every step that would otherwise act for
   * whoever is signed in: when the entry is peeked, after the wait for the
   * providers, once the read has answered, inside `createTransactions` before
   * each row's check, each row's write and the bare rewrite of a row whose
   * photo was refused, then before the `completed` mark, before the outcome
   * is added to the pass, and once more when the pass is said. The ledger
   * writes under whoever is signed in at that moment, so a drain that
   * outlasted its owner's session would otherwise put the rows and the photo
   * into the next account and tell it they were imported, or, with nobody
   * signed in, throw and spend a try. An entry whose owner has gone
   * before the `completed` mark is handed back as `pending`: no further row,
   * no photo, no notice and no try spent, and its attempt is left unsettled,
   * since there is nobody to record it for. The receipt is read again on its
   * owner's next drain, where the rows that landed before the owner left are
   * found by their ids and skipped. An owner who leaves while the `completed`
   * mark is written keeps the mark and is told nothing. A read that throws
   * after its owner left is handed back the same way, as is anything else
   * the try throws once the owner has gone: the `failed` mark spends one of
   * the entry's `MAX_RETRY_COUNT` tries, and three sign-outs mid-read would
   * retire a receipt nobody had seen fail. Its attempt is not settled
   * either, since a failure record is filed under the account signed in,
   * which is no longer the receipt's.
   *
   * A Firestore client that has shut down ends the drain the same way (#675).
   * No row can be written until the page is reloaded, so an entry is handed
   * back before it is sent to be read, and one the shutdown caught later is
   * handed back in place of its `failed` mark, with the rows that had landed
   * and no try spent: three syncs on such a page would otherwise retire a
   * receipt that never failed. Nothing is said from here, since nothing came
   * of the receipt: a *Sync Now* on such a page is answered by the sync itself
   * (`OfflineQueueService.syncQueue`), and the shell's line says to reload.
   */
  private async processQueuedImage(id: string, pass: DrainPass): Promise<void> {
    let owner: string | undefined;
    let triesBefore: number | undefined;
    const progress: DrainProgress = { landed: new Set(), written: new Set(), doubted: new Set() };
    let landedBefore = 0;
    try {
      const queued = await this.queue.peekQueuedImage(id);
      if (!queued) {
        this.warnIfDropped(id, await this.queue.updateImageStatus(id, 'failed', 'Image not found in queue'));
        return;
      }
      owner = queued.userId;
      triesBefore = queued.retryCount;
      landedBefore = queued.landed ?? 0;
      if (queued.userId !== this.authService.userId() || this.client.gone()) {
        await this.handBack(id);
        return;
      }

      const file = queuedImageFile(queued);

      if (
        !(await this.aiStrategy.cloudProvidersReady())
        || queued.userId !== this.authService.userId()
        || this.client.gone()
      ) {
        await this.handBack(id);
        return;
      }

      const attempt = this.receiptAttempts.begin('queue', 'receipt_image', [file]);
      try {
        const result = await this.aiStrategy.processReceipt(file);
        if (queued.userId !== this.authService.userId()) {
          await this.handBack(id);
          return;
        }
        if (result.transactions.length === 0) {
          attempt.failed('nothing_extracted');
          await this.markNotImported(
            id, 'No transaction could be read from this receipt', pass, owner, triesBefore, progress, landedBefore,
          );
          return;
        }

        const losses = await this.createTransactions(
          { id, rowSeed: queued.rowSeed, owner: queued.userId },
          result.transactions,
          file,
          progress,
        );
        if (losses === null || queued.userId !== this.authService.userId()) {
          await this.handBack(id, progress.landed.size);
          return;
        }
        attempt.succeeded(result);
        this.warnIfDropped(id, await this.queue.updateImageStatus(id, 'completed'));
        if (queued.userId !== this.authService.userId()) return;
        this.fileOutcome(pass, queued.userId, id, 'landed', progress, losses);
      } catch (error) {
        if (queued.userId === this.authService.userId() && !this.client.gone()) attempt.failed(error);
        throw error;
      }
    } catch (error) {
      if (owner !== undefined && (owner !== this.authService.userId() || this.client.gone())) {
        await this.handBack(id, progress.landed.size);
        return;
      }
      await this.markNotImported(id, this.errorMessage(error), pass, owner, triesBefore, progress, landedBefore);
    }
  }

  /**
   * Return the entry to `pending`, which spends no try. A queue write that
   * throws here is logged and goes no further: the entry was not read, or was
   * read for an owner who has gone or on a client that has shut down, so marking it `failed` in answer would
   * charge a try on no failure of the receipt's, and letting the throw out
   * would leave a rejection nobody handles, since the drain is not awaited.
   * The entry then stands as `processing` until the next launch sweeps it back.
   *
   * `landed` is how many of the receipt's rows this try saw in the ledger
   * before the owner left or the client went; above zero it is written to the entry with the
   * hand-back, so a later try whose read fails still knows of them.
   */
  private async handBack(id: string, landed = 0): Promise<void> {
    try {
      if (landed > 0) await this.queue.updateImageStatus(id, 'pending', undefined, landed);
      else await this.queue.updateImageStatus(id, 'pending');
    } catch (error) {
      console.error('[OfflineQueueProcessor] The entry was not handed back', id, error);
    }
  }

  /**
   * Mark the entry `failed` and, when the mark landed on an entry that had been
   * peeked, add the failure to the pass for its owner's notice. `owner` is the
   * account that queued it and `triesBefore` the retry count it held before
   * this try, both `undefined` when it never was peeked. The owner is compared
   * with the account signed in once the mark is recorded: with another there,
   * or none, the mark stands and nothing is said.
   *
   * How many of the receipt's rows are in the ledger as this try ends, the
   * ones an earlier try wrote among them, is the larger of what this try
   * counted and `landedBefore`, the count the entry held when it was peeked.
   * A try counts only once it reaches the ledger, so one whose read
   * threw or found nothing counts none itself and stands on the stored count;
   * without it the last try of a receipt whose first try landed rows would say
   * *Scan it again*. Above zero the count is written to the entry with the
   * mark and the receipt is counted as partly imported: *couldn't be
   * imported* alone would send its reader to enter rows that are already
   * there. The pass's transactions imported take only the rows this try wrote
   * (`fileOutcome`). A mark whose write throws is logged and
   * nothing is said either, since the entry did not move.
   */
  private async markNotImported(
    id: string,
    reason: string,
    pass: DrainPass,
    owner: string | undefined,
    triesBefore: number | undefined,
    progress: DrainProgress,
    landedBefore: number,
  ): Promise<void> {
    const landed = Math.max(progress.landed.size, landedBefore);
    let recorded: boolean;
    try {
      recorded = landed > 0
        ? await this.queue.updateImageStatus(id, 'failed', reason, landed)
        : await this.queue.updateImageStatus(id, 'failed', reason);
    } catch (error) {
      console.error('[OfflineQueueProcessor] The failed mark was not written', id, error);
      return;
    }
    this.warnIfDropped(id, recorded);
    if (!recorded || triesBefore === undefined || !owner || owner !== this.authService.userId()) return;
    const lastTry = triesBefore + 1 >= MAX_RETRY_COUNT;
    const end = landed > 0
      ? (lastTry ? 'partlySpent' : 'partlyStaying')
      : (lastTry ? 'spent' : 'staying');
    this.fileOutcome(pass, owner, id, end, progress);
  }

  /**
   * A `completed`/`failed` write the queue dropped, because it is closed or
   * the entry is gone, still needs saying.
   */
  private warnIfDropped(id: string, recorded: boolean): void {
    if (!recorded) {
      console.warn('[OfflineQueueProcessor] Outcome not recorded; the queue is closed or the entry is gone', id);
    }
  }

  /**
   * Write the rows read off a queued receipt to the ledger, at most once each.
   *
   * Every row is written at the id `queueRowTxId` derives from the queued
   * entry and the row's position rather than at a fresh auto-id. Both survive
   * a crash — the entry's seed (or, on an entry the previous build queued,
   * its queue id) is stored with its image, the position is where the row sat
   * in what the model read — so a receipt that is reclaimed and drained again
   * aims at exactly the documents the first pass wrote. The ids are worked
   * out once, before anything is written, and the planner, the check and the
   * write all use them. Each id is checked before it is used
   * and an existing document is left alone: overwriting would be idempotent in
   * the ledger's shape but not in its content, since the write is a full
   * replace that would reset `createdAt` and discard any edit the user made to
   * the row in between.
   *
   * A row that could not be written is sorted by whether another pass could
   * ever change the answer. A transient failure — the network, a contended
   * write — fails the whole image, which sends it back through the queue's
   * bounded retries; the skip above means that retry writes only the
   * remainder rather than duplicating what landed. A refusal the ledger will
   * repeat forever (an amount that rounds to nothing in its currency) is
   * counted and stepped over instead, because failing the image for it only
   * keeps the rows beside it out of the ledger too, receipt after receipt,
   * until the retries run out. Nothing records the refusal: the row has no
   * document, so a later pass attempts it, is refused again, and counts it
   * again — which is the same answer, not a new loss. When nothing at all
   * landed the refusal is thrown after all, so an image that produced no
   * transaction is never reported as done.
   *
   * The photo travels with the rows rather than being appended afterwards:
   * the upload is keyed on the row's own id, so it precedes the document
   * write and a replay lands on the same slot instead of orphaning bytes.
   * No reader behind this door numbers a receipt or places a row on a photo,
   * so every drained row is taken as read off the one file the drain holds.
   * `planReceiptAttachments` decides which rows carry it — two rows off one
   * receipt would otherwise each upload the same picture — and a plan whose
   * row is refused is handed on to the next row of the same receipt rather
   * than lost with it. A row already in the ledger consumes its plan without
   * writing, since the pass that put it there consumed it too. A photo the
   * upload refuses costs the photo and not the transaction: the row is
   * rewritten bare and the loss is counted (#334's ruling, on this door).
   *
   * A row whose write landed while its budget step failed
   * (SaveLandedError) is a row written: it counts as landed and is not
   * written again, with or without its photo. A replay would only find it
   * in the ledger and count it the same.
   *
   * The answer is what this pass lost, the rows and the photos apart. A replay
   * cannot count a photo again, because an already-landed row it skips via
   * `hasTransaction` does not show a photo an earlier pass dropped for it.
   *
   * `item.owner` is the account that queued the receipt. The ledger answers
   * and writes for whoever is signed in when it is called, so the owner is
   * compared with that account before each row's check, before each row's
   * write, which is also its photo's upload, and before the bare rewrite of a
   * row whose photo was refused. Once they differ the loop stops and `null`
   * is returned: nothing more is asked or written, and the caller hands the
   * entry back.
   *
   * `progress` is the caller's, and is filled as each row lands or is found
   * there. It is how the caller knows what a pass that then throws had
   * written, since the throw carries the ledger's own error and nothing else,
   * and it still holds the rows when a later write to the queue throws. Its
   * `landed` includes the rows that were skipped: it is what the receipt
   * produced, not a tally of this try's writes, which `written` is. Its
   * `doubted` are the landed rows that need a second look: the reader flagged
   * the type, graded the amount under the bar (`gradeNeedsVerification`), or
   * left a date that was resolved to drain time. A row an earlier pass wrote
   * is among them on a replay, because the doubt is read off what the reader
   * answered this pass and the ledger keeps none; `say` leaves out the ones
   * already asked about where the receipt failed. A refused row never is,
   * since there is nothing in the ledger to look at.
   */
  private async createTransactions(
    item: { id: string; rowSeed: string | undefined; owner: string },
    transactions: ProcessedTransaction[],
    file: File,
    progress: DrainProgress,
  ): Promise<DrainLosses | null> {
    const ownerLeft = (): boolean => item.owner !== this.authService.userId();
    const rowTxIds = await Promise.all(transactions.map((_, index) => queueRowTxId(item, index)));
    const metas = transactions.map((tx): ImagePositionMetadata => imageMetadataOf(tx) ?? {
      imageIndex: 0,
      imageId: 'image_0',
      confidenceScore: tx.confidence,
    });
    const plans = planReceiptAttachments(
      transactions.map((tx, index) => ({
        id: rowTxIds[index],
        imageMetadata: metas[index],
      })),
      1,
    );
    const groupKeys = transactions.map((_, index) => {
      const receiptId = metas[index]?.receiptId;
      return receiptId !== undefined ? `receipt:${receiptId}` : 'images';
    });
    /** Plans whose row was refused, waiting for another row of the same receipt. */
    const orphanedPlans = new Map<string, number[]>();

    const losses: DrainLosses = { ...NOTHING_LOST };
    let anyFailed = false;
    let firstError: unknown;
    let firstRefusal: unknown;

    for (const [index, tx] of transactions.entries()) {
      const rowTxId = rowTxIds[index];
      const groupKey = groupKeys[index];
      let plan = plans[index];
      if (plan.length === 0) {
        const waiting = orphanedPlans.get(groupKey);
        if (waiting) {
          plan = waiting;
          orphanedPlans.delete(groupKey);
        }
      }
      try {
        const resolved = resolveImportDate(tx.date, tx.fieldConfidence?.date);
        const countLanded = (): void => {
          progress.landed.add(rowTxId);
          const doubted = resolved.dateAssumed
            || readerFlaggedType(tx) !== undefined
            || gradeNeedsVerification(tx.fieldConfidence?.amount);
          if (doubted) progress.doubted.add(rowTxId);
        };
        if (ownerLeft()) return null;
        if (await this.transactionService.hasTransaction(rowTxId)) {
          countLanded();
          continue;
        }
        if (ownerLeft()) return null;

        const { suggestedCategoryId } =
          gradeCategorySuggestion(tx, tx.type, this.categoryService.categoriesOrDefaults());
        const bareDto = toCreateTransactionDTO({
          ...tx,
          categoryId: suggestedCategoryId,
          note: tx.notes,
          date: resolved.date,
        }, baseCurrencyOf(this.authService.currentUser()));
        const withPhoto = plan.length > 0;

        try {
          await this.transactionService.addTransaction(
            withPhoto ? { ...bareDto, receiptFiles: [file] } : bareDto,
            { id: rowTxId },
          );
        } catch (error) {
          if (error instanceof SaveLandedError) {
            console.warn('[OfflineQueue] Row written, with its budgets not recalculated:', error);
          } else {
            const message = this.errorMessage(error);
            const imagesOnly =
              message === RECEIPT_IMAGE_LIMIT_ERROR || message === RECEIPT_ATTACH_FAILED;
            if (!withPhoto || !imagesOnly) throw error;
            if (ownerLeft()) return null;
            await this.writeBare(bareDto, rowTxId);
            losses[message === RECEIPT_IMAGE_LIMIT_ERROR ? 'photosPastLimit' : 'photosNotUploaded']++;
          }
        }
        progress.written.add(rowTxId);
        countLanded();
      } catch (error) {
        if (this.errorMessage(error) === INVALID_AMOUNT_ERROR) {
          losses.rows++;
          firstRefusal ??= error;
          if (plan.length > 0) orphanedPlans.set(groupKey, plan);
          continue;
        }
        anyFailed = true;
        firstError ??= error;
      }
    }

    if (ownerLeft()) return null;
    if (anyFailed) {
      throw firstError instanceof Error ? firstError : new Error(this.errorMessage(firstError));
    }
    if (progress.landed.size === 0 && losses.rows > 0) {
      throw firstRefusal instanceof Error ? firstRefusal : new Error(this.errorMessage(firstRefusal));
    }

    losses.photosWithoutRow = orphanedPlans.size;

    return losses;
  }

  /** The row rewritten without its photo; a write that lands with its budget step failed is the row written. */
  private async writeBare(dto: CreateTransactionDTO, id: string): Promise<void> {
    try {
      await this.transactionService.addTransaction(dto, { id });
    } catch (error) {
      if (!(error instanceof SaveLandedError)) throw error;
      console.warn('[OfflineQueue] Row written, with its budgets not recalculated:', error);
    }
  }

  /**
   * The error's message, or `Unknown error` for a thrown value that is no
   * `Error` or whose message is empty, so the reason handed to the queue with a
   * `failed` mark is never the empty string.
   */
  private errorMessage(error: unknown): string {
    return (error instanceof Error && error.message) || 'Unknown error';
  }
}
