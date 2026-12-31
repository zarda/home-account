import { Injectable, inject } from '@angular/core';
import { FailedSaveWordsService } from './failed-save-words.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
  NOTIFICATION_DURATION_MS,
  NotificationService,
} from './notification.service';
import { TranslationService } from './translation.service';
import { countSentences, joinSentences } from '../utils/import-review.utils';

/** What one sync of the offline queue did, as `OfflineQueueService.syncQueue()` answers it. */
export interface QueueSyncOutcome {
  sent: number;
  failed: number;
  brokeOff: boolean;
  /** Of `failed`, how many have rows in the ledger already. Absent reads as none. */
  partly?: number;
  /** True when the sync stopped, or sent nothing, because the page's Firestore client has shut down. */
  clientGone?: boolean;
}

/**
 * Says what a sync of the offline queue did, for both of its doors: *Sync
 * Now*, which somebody pressed, and a connection that came back, which nobody
 * did.
 *
 * It holds the sentences in one place so the two doors cannot drift, and it
 * stands at the root because a reconnect drains with no page open. It asks
 * nothing of the queue and is handed `tries`, the queue's `MAX_RETRY_COUNT`,
 * by its caller, so the queue can hold it without the two files importing
 * each other.
 *
 * Either notice is raised by its caller as soon as the sync has handed its
 * receipts over, and waits for no read: a read can hang, and the drain says
 * in a notice of its own what came of the receipts.
 */
@Injectable({ providedIn: 'root' })
export class QueueSyncNoticeService {
  private notifications = inject(NotificationService);
  private translation = inject(TranslationService);
  private failedSave = inject(FailedSaveWordsService);

  /**
   * One notice for what *Sync Now* did, in up to five parts: how many
   * receipts went to the reader, how many were already out of tries with
   * nothing imported, how many were out of tries with some of their rows in
   * the ledger, that the sync broke off, and that the page has to be
   * reloaded before any receipt can be read. The two out-of-tries parts are
   * told apart because the first ends *Scan them again* and a new scan of the
   * second would write its landed rows twice; that one says to check the
   * rows against the receipt and add what is missing. It is an error unless
   * the first part stands alone. A sync with none of the five raises nothing. A notice of more than one sentence
   * stays up `NOTICE_MS_PER_EXTRA_SENTENCE` longer for each past the first.
   */
  afterSyncNow(outcome: QueueSyncOutcome, tries: number): void {
    this.raise(outcome, tries, true);
  }

  /**
   * One notice for a sync a returning connection started, in up to three
   * parts: how many receipts were already out of tries with nothing imported,
   * how many with some of their rows in the ledger, and that the sync broke
   * off. How many went to the reader is left unsaid: nobody asked for
   * the sync, and the drain's own notice says what came of them. A sync that
   * only sent receipts, or did nothing, raises nothing. Nor does one a client
   * that shut down stopped: the shell's line already says to reload.
   */
  afterReconnect(outcome: QueueSyncOutcome, tries: number): void {
    this.raise(outcome, tries, false);
  }

  private raise({ sent, failed, brokeOff, partly = 0, clientGone }: QueueSyncOutcome, tries: number, asked: boolean): void {
    const t = (key: string, params?: Record<string, string | number>): string =>
      this.translation.t(key, params);
    const reading = asked && sent > 0 ? t('aiPage.queueSent', { count: sent }) : '';
    const half = Math.min(Math.max(partly, 0), failed);
    const spent = failed > half ? t('aiPage.queueOutOfTries', { count: failed - half, tries }) : '';
    const halfSpent = half > 0 ? t('aiPage.queuePartlyOutOfTries', { count: half, tries }) : '';
    const broken = brokeOff ? t('aiPage.queueSyncFailed') : '';
    const reload = asked && clientGone ? this.failedSave.clientGone() : '';
    const message = [reading, spent, halfSpent, broken, reload]
      .reduce((lead, next) => joinSentences(t, lead, next), '');
    if (!message) return;

    const tone = failed > 0 || brokeOff || reload ? 'error' : 'info';
    const extra = countSentences(message) - 1;
    if (extra > 0) {
      this.notifications[tone](message, {
        durationMs: NOTIFICATION_DURATION_MS[tone] + extra * NOTICE_MS_PER_EXTRA_SENTENCE,
      });
    } else {
      this.notifications[tone](message);
    }
  }
}
