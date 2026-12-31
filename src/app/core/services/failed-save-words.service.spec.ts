import { TestBed } from '@angular/core/testing';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { ClientGoneService } from './client-gone.service';
import { FailedSaveWordsService } from './failed-save-words.service';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { PAGE_RELOAD } from './page-reload';
import { catalogTranslationStub } from './testing';
import { TranslationService } from './translation.service';

describe('FailedSaveWordsService', () => {
  let notifications: jasmine.SpyObj<NotificationService>;

  const serviceOver = (reload: (() => void) | null): FailedSaveWordsService => {
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    });
    return TestBed.inject(FailedSaveWordsService);
  };

  it('says to reload for a save refused by a client that shut down', () => {
    expect(serviceOver(() => undefined).words(new ClientShutDownError(), 'own words')).toBe('insights.clientGoneTitle');
  });

  it('says to open the app again on a device, which has no page to reload', () => {
    expect(serviceOver(null).words(new ClientShutDownError(), 'own words')).toBe('insights.clientGoneReopen');
  });

  it('reads the refusal under an error a service raised over it', () => {
    const raised = new Error('the household service wording', { cause: new ClientShutDownError() });

    expect(serviceOver(() => undefined).words(raised, 'own words')).toBe('insights.clientGoneTitle');
  });

  describe('of work cut off partway', () => {
    it('says what was cut off and then to reload, for as long as the sentences take', () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });

      serviceOver(() => undefined).sayCutOff(new ClientShutDownError(), "Couldn't split this purchase");

      expect(notifications.error).toHaveBeenCalledOnceWith(
        "Couldn't split this purchase. This page lost its connection to your data. Reload to carry on.",
        { durationMs: NOTIFICATION_DURATION_MS.error + 2 * NOTICE_MS_PER_EXTRA_SENTENCE }
      );
    });

    it('takes other words for what is left where the shutdown needs them', () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });

      serviceOver(null).sayCutOff(new ClientShutDownError(), 'Failed', 'Saved, not all of it recalculated.');

      expect(notifications.error.calls.mostRecent().args[0]).toBe(
        'Saved, not all of it recalculated. This page lost its connection to your data. Close the app and open it again.'
      );
    });

    it('says its own words alone on any other failure', () => {
      serviceOver(() => undefined).sayCutOff(new Error('offline'), 'own words', 'cut off words');

      expect(notifications.error.calls.allArgs()).toEqual([['own words']]);
    });
  });

  it('leaves any other failure its own words, on a client known gone too', () => {
    const service = serviceOver(() => undefined);
    const missingIndex = Object.assign(new Error('no index'), { code: 'failed-precondition' });
    TestBed.inject(ClientGoneService).mark();

    expect(service.words(missingIndex, 'own words')).toBe('own words');
    expect(service.words(undefined, 'own words')).toBe('own words');
  });
});
