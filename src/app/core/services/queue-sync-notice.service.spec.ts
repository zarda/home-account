import { TestBed } from '@angular/core/testing';
import { QueueSyncNoticeService } from './queue-sync-notice.service';
import { PAGE_RELOAD } from './page-reload';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { TranslationService } from './translation.service';
import { catalogTranslator } from './testing/catalog-translator';

describe('QueueSyncNoticeService', () => {
  let notice: QueueSyncNoticeService;
  let notifications: jasmine.SpyObj<NotificationService>;
  let translation: jasmine.SpyObj<TranslationService>;

  const TRIES = 3;
  const plus = (tone: 'error' | 'info', extra: number) =>
    ({ durationMs: NOTIFICATION_DURATION_MS[tone] + extra * NOTICE_MS_PER_EXTRA_SENTENCE });

  function speak(locale: 'en' | 'ja' | 'tc'): void {
    translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
  }

  beforeEach(() => {
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']);
    translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
      ],
    });
    notice = TestBed.inject(QueueSyncNoticeService);
    speak('en');
  });

  describe('on a page whose Firestore client has shut down', () => {
    const GONE = { sent: 0, failed: 0, brokeOff: false, clientGone: true };

    it('answers Sync Now with the sentence that says to reload, as an error', () => {
      notice.afterSyncNow(GONE, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([
        ['This page lost its connection to your data. Reload to carry on.', plus('error', 1)],
      ]);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('says it after what the sync had found out of tries before the shutdown', () => {
      notice.afterSyncNow({ ...GONE, failed: 1 }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        '1 queued receipt couldn\'t be imported after 3 tries. Scan it again. This page lost its connection to your data. Reload to carry on.',
        plus('error', 3),
      ]]);
    });

    it('says nothing after a reconnect, which nobody asked for', () => {
      notice.afterReconnect(GONE, TRIES);

      expect(notifications.error).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    });
  });

  it('answers Sync Now on a device, which has no page to reload, by saying to open the app again', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: PAGE_RELOAD, useValue: null },
      ],
    });

    TestBed.inject(QueueSyncNoticeService).afterSyncNow({ sent: 0, failed: 0, brokeOff: false, clientGone: true }, TRIES);

    expect(notifications.error.calls.mostRecent().args[0])
      .toBe('This page lost its connection to your data. Close the app and open it again.');
  });

  describe('after Sync Now', () => {
    it('says how many receipts went to the reader, as an info notice of the usual length', () => {
      notice.afterSyncNow({ sent: 2, failed: 0, brokeOff: false }, TRIES);

      expect(notifications.info.calls.allArgs()).toEqual([['Reading 2 queued receipts.']]);
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('says one receipt in the singular', () => {
      notice.afterSyncNow({ sent: 1, failed: 0, brokeOff: false }, TRIES);

      expect(notifications.info.calls.allArgs()).toEqual([['Reading 1 queued receipt.']]);
    });

    it('says one receipt out of tries in the singular, with the count of tries it was handed', () => {
      notice.afterSyncNow({ sent: 0, failed: 1, brokeOff: false }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([
        ['1 queued receipt couldn\'t be imported after 3 tries. Scan it again.', plus('error', 1)],
      ]);
    });

    it('says several out of tries in the plural', () => {
      notice.afterSyncNow({ sent: 0, failed: 2, brokeOff: false }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([
        ['2 queued receipts couldn\'t be imported after 3 tries. Scan them again.', plus('error', 1)],
      ]);
    });

    it('joins all three sentences in one error notice that stays up for each past the first', () => {
      notice.afterSyncNow({ sent: 1, failed: 2, brokeOff: true }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        'Reading 1 queued receipt. 2 queued receipts couldn\'t be imported after 3 tries. Scan them again. Failed to sync queue.',
        plus('error', 3),
      ]]);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('says a receipt out of tries with rows in the ledger to be checked, and never to scan it again', () => {
      notice.afterSyncNow({ sent: 0, failed: 1, brokeOff: false, partly: 1 }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        '1 queued receipt was partly imported and couldn\'t be finished after 3 tries. Check its transactions against the receipt and add what is missing.',
        plus('error', 1),
      ]]);
    });

    it('says the two kinds of receipt out of tries apart, each with its own count', () => {
      notice.afterSyncNow({ sent: 1, failed: 3, brokeOff: true, partly: 2 }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        'Reading 1 queued receipt. 1 queued receipt couldn\'t be imported after 3 tries. Scan it again. '
        + '2 queued receipts were partly imported and couldn\'t be finished after 3 tries. Check their transactions against the receipts and add what is missing. '
        + 'Failed to sync queue.',
        plus('error', 5),
      ]]);
    });

    it('says a sync that broke off alone, at the usual length', () => {
      notice.afterSyncNow({ sent: 0, failed: 0, brokeOff: true }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([['Failed to sync queue.']]);
    });

    it('says nothing of a sync that did nothing', () => {
      notice.afterSyncNow({ sent: 0, failed: 0, brokeOff: false }, TRIES);

      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    });
  });

  describe('after a reconnect', () => {
    it('says nothing of the receipts it sent to the reader', () => {
      notice.afterReconnect({ sent: 3, failed: 0, brokeOff: false }, TRIES);

      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('says how many are out of tries and leaves the receipts it sent unsaid', () => {
      notice.afterReconnect({ sent: 3, failed: 1, brokeOff: false }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([
        ['1 queued receipt couldn\'t be imported after 3 tries. Scan it again.', plus('error', 1)],
      ]);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('says a sync that broke off', () => {
      notice.afterReconnect({ sent: 1, failed: 0, brokeOff: true }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([['Failed to sync queue.']]);
    });

    it('says both in one notice', () => {
      notice.afterReconnect({ sent: 1, failed: 2, brokeOff: true }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        '2 queued receipts couldn\'t be imported after 3 tries. Scan them again. Failed to sync queue.',
        plus('error', 2),
      ]]);
    });

    it('says a receipt out of tries with rows in the ledger to be checked', () => {
      notice.afterReconnect({ sent: 2, failed: 1, brokeOff: false, partly: 1 }, TRIES);

      expect(notifications.error.calls.allArgs()).toEqual([[
        '1 queued receipt was partly imported and couldn\'t be finished after 3 tries. Check its transactions against the receipt and add what is missing.',
        plus('error', 1),
      ]]);
    });

    for (const [locale, words] of [
      ['ja', 'キューの領収書1件は一部の取引だけ取り込まれ、3回試しても最後まで完了できませんでした。領収書と見比べて、足りない取引を追加してください。'],
      ['tc', '佇列中的 1 張收據只匯入了部分交易，試了 3 次仍未能完成。請對照收據，補上缺少的交易。'],
    ] as const) {
      it(`says it in ${locale}`, () => {
        speak(locale);

        notice.afterReconnect({ sent: 0, failed: 1, brokeOff: false, partly: 1 }, TRIES);

        expect(notifications.error.calls.allArgs()).toEqual([[words, plus('error', 1)]]);
      });
    }

    for (const [locale, words] of [
      ['ja', 'キューの領収書1件は3回試しても取り込めませんでした。もう一度スキャンしてください。キューの同期に失敗しました。'],
      ['tc', '佇列中的 1 張收據試了 3 次仍無法匯入。請重新掃描。同步佇列失敗。'],
    ] as const) {
      it(`joins the two with the language's own stop in ${locale}`, () => {
        speak(locale);

        notice.afterReconnect({ sent: 0, failed: 1, brokeOff: true }, TRIES);

        expect(notifications.error.calls.allArgs()).toEqual([[words, plus('error', 2)]]);
      });
    }
  });
});
