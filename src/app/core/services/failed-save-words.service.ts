import { Injectable, inject } from '@angular/core';
import { isClientShutDown } from '../utils/firebase-error.utils';
import { countSentences, joinSentences } from '../utils/import-review.utils';
import { ClientGoneService } from './client-gone.service';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { TranslationService } from './translation.service';

/**
 * What a notice says of a save that failed (#675). The place that raises the
 * notice hands over the error with its own words, and gets those words back
 * unless the save was refused because this page's Firestore client has shut
 * down. Trying again, or checking the connection, helps nothing there, so the
 * notice says what a failed read says: to reload the page, or on a device to
 * open the app again.
 *
 * The error is asked, not `ClientGoneService.gone`: a save can fail for a
 * reason of its own on a page whose client has gone, and keeps its own words
 * then.
 *
 * Work of several writes that was cut off partway keeps its own words as
 * well (`sayCutOff`): something of it landed, and *Reload to carry on* alone
 * would leave the reader thinking all of it had, or none.
 */
@Injectable({ providedIn: 'root' })
export class FailedSaveWordsService {
  private client = inject(ClientGoneService);
  private translation = inject(TranslationService);
  private notifications = inject(NotificationService);

  words(error: unknown, own: string): string {
    return isClientShutDown(error) ? this.clientGone() : own;
  }

  /** What is said of a client that has shut down: to reload the page, or on a device to open the app again. */
  clientGone(): string {
    return this.translation.t(this.client.canReload ? 'insights.clientGoneTitle' : 'insights.clientGoneReopen');
  }

  /**
   * Raises the error notice of work that may have landed in part. On any
   * failure but a shutdown it is `own` alone. After a shutdown it is
   * `cutOff`, which is `own` unless what is left needs other words there,
   * then the sentence that says to reload, up longer for each sentence past
   * the first.
   */
  sayCutOff(error: unknown, own: string, cutOff = own): void {
    if (!isClientShutDown(error)) {
      this.notifications.error(own);
      return;
    }
    const message = joinSentences((key, params) => this.translation.t(key, params), cutOff, this.clientGone());
    this.notifications.error(message, {
      durationMs: NOTIFICATION_DURATION_MS.error + (countSentences(message) - 1) * NOTICE_MS_PER_EXTRA_SENTENCE,
    });
  }
}
