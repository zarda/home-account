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
import { ReceiptAttemptService } from './receipt-attempt.service';
import { CategoryService } from './category.service';
import { ProcessedTransaction } from './ai-types';
import { imageMetadataOf, resolveImportDate, toCreateTransactionDTO } from '../utils/import-dto.utils';
import { countSentences, joinSentences, readerFlaggedType } from '../utils/import-review.utils';
import { planReceiptAttachments } from '../utils/receipt-attachment.utils';
import { gradeCategorySuggestion } from '../utils/categorization.utils';
import { baseCurrencyOf, CreateTransactionDTO, gradeNeedsVerification, ImagePositionMetadata } from '../../models';

/**
 * How long a pass of the drain may stay open before what has landed is said
 * without waiting for the rest. A read can hang, and one that does must not
 * keep the word on every other receipt.
 */
export const DRAIN_NOTICE_CAP_MS = 30_000;

/** What one try of a receipt has in the ledger, kept as each row lands or is found there. */
interface DrainProgress {
  landed: number;
  /** Of `landed`, the rows whose type, amount or date the reader doubted. */
  rowsDoubted: number;
  firstDoubtedId?: string;
}

/** What a pass did with one account's receipts, as its notice says it. */
interface DrainTally {
  landed: number;
  skipped: number;
  rowsDoubted: number;
  firstDoubtedId?: string;
  /** Receipts that failed and wait for another try, with none of their rows in the ledger. */
  staying: number;
  /** The same, with some of their rows in. */
  partlyStaying: number;
  /** Receipts whose last try failed, with none of their rows in the ledger. */
  spent: number;
  /** The same, with some of their rows in. */
  partlySpent: number;
}

/**
 * The receipts said together: every one handed over while the pass is open,
 * by one sync or by two. `inFlight` is how many have not ended yet, and
 * `tallies` holds what the ended ones did, by the account that queued them.
 */
interface DrainPass {
  inFlight: number;
  tallies: Map<string, DrainTally>;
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

  /** The pass a receipt handed over now joins, until it ends or its cap comes. */
  private openPass: DrainPass | null = null;
  /** Every pass with a receipt still being read, the open one and those past their cap. */
  private passes = new Set<DrainPass>();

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
   * (`tallyFor`).
   */
  private startCap(pass: DrainPass): void {
    pass.cap = this.zone.runOutsideAngular(() => setTimeout(() => this.zone.run(() => {
      pass.cap = undefined;
      if (this.openPass === pass) this.openPass = null;
      this.say(pass);
    }), DRAIN_NOTICE_CAP_MS));
  }

  /** The account's tally in the pass, with a cap set running where the pass's own has gone. */
  private tallyFor(pass: DrainPass, owner: string): DrainTally {
    let tally = pass.tallies.get(owner);
    if (!tally) {
      tally = { landed: 0, skipped: 0, rowsDoubted: 0, staying: 0, partlyStaying: 0, spent: 0, partlySpent: 0 };
      pass.tallies.set(owner, tally);
    }
    if (pass.cap === undefined && this.passes.has(pass)) this.startCap(pass);
    return tally;
  }

  private addRows(tally: DrainTally, { landed, rowsDoubted, firstDoubtedId }: DrainProgress): void {
    tally.landed += landed;
    tally.rowsDoubted += rowsDoubted;
    tally.firstDoubtedId ??= firstDoubtedId;
  }

  /**
   * One notice for what the pass did since it was last said, to the account
   * signed in now and about its own receipts alone. What it did for another
   * account is dropped: a tally never speaks to anyone but its owner. A pass
   * with nothing for this account says nothing.
   *
   * The sentences are always in one order: how many transactions are in the
   * ledger, with how many rows and photos were skipped; how many rows need a
   * second look; then the receipts that failed, those that stay in the queue
   * before those out of tries, and in each pair those with none of their rows
   * in before those with some. The two are told apart on the last try because
   * a new scan of a half-landed receipt would write its landed rows twice.
   *
   * With a failure among them it is an error notice with nothing to press.
   * With rows to check and no failure it carries *View*, which opens the first
   * of them, since nobody was asked before they were written. Otherwise it
   * says the count, as a success, or as an info notice where something was
   * skipped. It stays up `NOTICE_MS_PER_EXTRA_SENTENCE` longer for each
   * sentence past its first, counted in the joined text.
   */
  private say(pass: DrainPass): void {
    const owner = this.authService.userId();
    const tally = owner ? pass.tallies.get(owner) : undefined;
    pass.tallies.clear();
    if (!owner || !tally) return;

    const t = (key: string, params?: Record<string, string | number>): string => this.translation.t(key, params);
    const counted = (key: string, count: number, params: Record<string, number> = {}): string =>
      count > 0 ? t(key, { count, ...params }) : '';
    const join = (...sentences: string[]): string =>
      sentences.reduce((lead, next) => joinSentences(t, lead, next), '');

    const imported = tally.skipped > 0
      ? t('settings.transactionsImportedPartial', { count: tally.landed, skipped: tally.skipped })
      : counted('settings.transactionsImported', tally.landed);
    const toCheck = counted('import.drainedRowsToCheck', tally.rowsDoubted);
    const failures = join(
      counted('import.drainedReceiptsStay', tally.staying),
      counted('import.drainedReceiptsPartlyStay', tally.partlyStaying),
      counted('aiPage.queueOutOfTries', tally.spent, { tries: MAX_RETRY_COUNT }),
      counted('aiPage.queuePartlyOutOfTries', tally.partlySpent, { tries: MAX_RETRY_COUNT }),
    );
    const message = join(imported, toCheck, failures);
    const extraMs = Math.max(0, countSentences(message) - 1) * NOTICE_MS_PER_EXTRA_SENTENCE;

    if (failures) {
      this.notifications.error(message, { durationMs: NOTIFICATION_DURATION_MS.error + extraMs });
    } else if (tally.firstDoubtedId !== undefined) {
      const view = t('common.view');
      const opens = t(
        tally.rowsDoubted > 1 ? 'import.drainedActionOpensFirst' : 'transactions.savedActionOpens', { action: view },
      );
      const txId = tally.firstDoubtedId;
      this.notifications.withAction(message, view, {
        durationMs: NOTIFICATION_DURATION_MS.info + extraMs,
        announcement: join(message, opens),
      }).onAction(() => this.openRow(txId, owner));
    } else if (tally.skipped > 0) {
      this.notifications.info(message);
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
   * mark landed, so never for an entry removed mid-read or
   * on a closed queue, and nothing is added for an entry that was never
   * peeked or that is handed back as `pending`, as one is whose owner is no
   * longer the account signed in once its try has thrown, after a sign-out or
   * a switch of account while the read was out. An owner who leaves while
   * the `failed` mark is written keeps the mark and is told nothing: the
   * notice would tell whoever is on the page of a receipt that is not theirs.
   *
   * The owner is asked for at every step that would otherwise act for
   * whoever is signed in: when the entry is peeked, after the wait for the
   * providers, once the read has answered, inside `createTransactions` before
   * each row's check, each row's write and the bare rewrite of a row whose
   * photo was refused, then before the `completed` mark, before the outcome
   * is added to the pass, and once more when the pass is said. The ledger
   * writes under whoever is signed in at that moment, so a drain that outlasted its owner's session would otherwise put the rows and
   * the photo into the next account and tell it they were imported, or, with
   * nobody signed in, throw and spend a try. An entry whose owner has gone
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
   */
  private async processQueuedImage(id: string, pass: DrainPass): Promise<void> {
    let owner: string | undefined;
    let triesBefore: number | undefined;
    const progress: DrainProgress = { landed: 0, rowsDoubted: 0 };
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
      if (queued.userId !== this.authService.userId()) {
        await this.handBack(id);
        return;
      }

      const file = queuedImageFile(queued);

      if (!(await this.aiStrategy.cloudProvidersReady()) || queued.userId !== this.authService.userId()) {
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
            id, 'No transaction could be read from this receipt', pass, owner, triesBefore, { ...progress, landed: landedBefore },
          );
          return;
        }

        const written = await this.createTransactions(
          { id, rowSeed: queued.rowSeed, owner: queued.userId },
          result.transactions,
          file,
          progress,
        );
        if (written === null || queued.userId !== this.authService.userId()) {
          await this.handBack(id, progress.landed);
          return;
        }
        attempt.succeeded(result);
        this.warnIfDropped(id, await this.queue.updateImageStatus(id, 'completed'));
        if (queued.userId !== this.authService.userId()) return;
        const tally = this.tallyFor(pass, queued.userId);
        this.addRows(tally, written);
        tally.skipped += written.refused + written.receiptsSkipped;
      } catch (error) {
        if (queued.userId === this.authService.userId()) attempt.failed(error);
        throw error;
      }
    } catch (error) {
      if (owner !== undefined && owner !== this.authService.userId()) {
        await this.handBack(id, progress.landed);
        return;
      }
      await this.markNotImported(
        id, this.errorMessage(error), pass, owner, triesBefore,
        { ...progress, landed: Math.max(progress.landed, landedBefore) },
      );
    }
  }

  /**
   * Return the entry to `pending`, which spends no try. A queue write that
   * throws here is logged and goes no further: the entry was not read, or was
   * read for an owner who has gone, so marking it `failed` in answer would
   * charge a try on no failure of the receipt's, and letting the throw out
   * would leave a rejection nobody handles, since the drain is not awaited.
   * The entry then stands as `processing` until the next launch sweeps it back.
   *
   * `landed` is how many of the receipt's rows this try saw in the ledger
   * before the owner left; above zero it is written to the entry with the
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
   * `progress.landed` is how many of the receipt's rows are in the ledger as
   * this try ends, the ones an earlier try wrote among them: the larger of
   * what this try counted and the `landed` count the entry held when it was
   * peeked. A try counts only once it reaches the ledger, so one whose read
   * threw or found nothing counts none itself and stands on the stored count;
   * without it the last try of a receipt whose first try landed rows would say
   * *Scan it again*. Above zero the count is written to the entry with the
   * mark, joins the pass's transactions imported, and the receipt is counted
   * as partly imported: *couldn't be imported* alone would send its reader to
   * enter rows that are already there. A mark whose write throws is logged and
   * nothing is said either, since the entry did not move.
   */
  private async markNotImported(
    id: string,
    reason: string,
    pass: DrainPass,
    owner: string | undefined,
    triesBefore: number | undefined,
    progress: DrainProgress,
  ): Promise<void> {
    const { landed } = progress;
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
    const tally = this.tallyFor(pass, owner);
    this.addRows(tally, progress);
    const lastTry = triesBefore + 1 >= MAX_RETRY_COUNT;
    if (landed > 0) tally[lastTry ? 'partlySpent' : 'partlyStaying']++;
    else tally[lastTry ? 'spent' : 'staying']++;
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
   * `landed` includes the rows that were skipped: it is what the receipt
   * produced, which is what the user is told about, not a tally of this
   * particular pass's writes. `receiptsSkipped` is the exception: it counts
   * only this pass's losses, because a replay that skips an already-landed
   * row via `hasTransaction` has no way to see a photo an earlier pass
   * already dropped for it.
   *
   * `rowsDoubted` is how many of the rows counted in `landed` need a second
   * look: the reader flagged the type, graded the amount under the bar
   * (`gradeNeedsVerification`), or left a date that was resolved to drain
   * time. A row doubted on more than one of them is one row. `firstDoubtedId`
   * is the ledger's id of the first. Both follow `landed`: a row an earlier
   * pass wrote is counted again on a replay, because the doubt is read off
   * what the reader answered this pass and the ledger keeps none, and a
   * refused row is never counted, since there is nothing in the ledger to
   * look at.
   *
   * `item.owner` is the account that queued the receipt. The ledger answers
   * and writes for whoever is signed in when it is called, so the owner is
   * compared with that account before each row's check, before each row's
   * write, which is also its photo's upload, and before the bare rewrite of a
   * row whose photo was refused. Once they differ the loop stops and `null`
   * is returned: nothing more is asked or written, and the caller hands the
   * entry back.
   *
   * `progress` is the caller's, and is kept at the count of rows in the
   * ledger, and of the doubted ones, as each one lands or is found there. It is how the caller
   * knows what a pass that then throws had written, since the throw carries
   * the ledger's own error and nothing else, and it still holds the count
   * when a later write to the queue throws.
   */
  private async createTransactions(
    item: { id: string; rowSeed: string | undefined; owner: string },
    transactions: ProcessedTransaction[],
    file: File,
    progress: DrainProgress,
  ): Promise<DrainProgress & { refused: number; receiptsSkipped: number } | null> {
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

    let refused = 0;
    let receiptsSkipped = 0;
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
          progress.landed++;
          const doubted = resolved.dateAssumed
            || readerFlaggedType(tx) !== undefined
            || gradeNeedsVerification(tx.fieldConfidence?.amount);
          if (!doubted) return;
          progress.rowsDoubted++;
          progress.firstDoubtedId ??= rowTxId;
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
            receiptsSkipped++;
          }
        }
        countLanded();
      } catch (error) {
        if (this.errorMessage(error) === INVALID_AMOUNT_ERROR) {
          refused++;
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
    if (progress.landed === 0 && refused > 0) {
      throw firstRefusal instanceof Error ? firstRefusal : new Error(this.errorMessage(firstRefusal));
    }

    receiptsSkipped += orphanedPlans.size;

    return { ...progress, refused, receiptsSkipped };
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
