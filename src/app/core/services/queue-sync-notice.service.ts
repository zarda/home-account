import { Injectable, inject } from '@angular/core';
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
 * receipts over, and waits for no read: a read can hang, and each receipt
 * raises its own notice when it answers.
 */
@Injectable({ providedIn: 'root' })
export class QueueSyncNoticeService {
  private notifications = inject(NotificationService);
  private translation = inject(TranslationService);

  /**
   * One notice for what *Sync Now* did, in up to three sentences: how many
   * receipts went to the reader, how many were already out of tries, and that
   * the sync broke off. It is an error unless the first stands alone. A sync
   * with none of the three raises nothing. A notice of more than one sentence
   * stays up `NOTICE_MS_PER_EXTRA_SENTENCE` longer for each past the first.
   */
  afterSyncNow(outcome: QueueSyncOutcome, tries: number): void {
    this.raise(outcome, tries, true);
  }

  /**
   * One notice for a sync a returning connection started, in up to two
   * sentences: how many receipts were already out of tries, and that the sync
   * broke off. How many went to the reader is left unsaid: nobody asked for
   * the sync, and each of those receipts speaks when it is read. A sync that
   * only sent receipts, or did nothing, raises nothing.
   */
  afterReconnect(outcome: QueueSyncOutcome, tries: number): void {
    this.raise(outcome, tries, false);
  }

  private raise({ sent, failed, brokeOff }: QueueSyncOutcome, tries: number, sayReading: boolean): void {
    const t = (key: string, params?: Record<string, string | number>): string =>
      this.translation.t(key, params);
    const reading = sayReading && sent > 0 ? t('aiPage.queueSent', { count: sent }) : '';
    const spent = failed > 0 ? t('aiPage.queueOutOfTries', { count: failed, tries }) : '';
    const broken = brokeOff ? t('aiPage.queueSyncFailed') : '';
    const message = joinSentences(t, joinSentences(t, reading, spent), broken);
    if (!message) return;

    const tone = failed > 0 || brokeOff ? 'error' : 'info';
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
