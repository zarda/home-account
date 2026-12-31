import { TestBed } from '@angular/core/testing';
import { GlobalErrorHandler, ERROR_NOTIFY_THROTTLE_MS } from './global-error-handler';
import { NotificationService } from './notification.service';
import { PAGE_RELOAD } from './page-reload';
import { TranslationService } from './translation.service';
import { ClientShutDownError } from '../utils/firebase-error.utils';

describe('GlobalErrorHandler', () => {
  let handler: GlobalErrorHandler;
  /** What reloads the page, null on a device; read when the first notice is worded. */
  let pageReload: (() => void) | null;
  let notifications: jasmine.SpyObj<NotificationService>;

  beforeEach(() => {
    pageReload = () => undefined;
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    TestBed.configureTestingModule({
      providers: [
        GlobalErrorHandler,
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: PAGE_RELOAD, useFactory: () => pageReload },
      ],
    });
    handler = TestBed.inject(GlobalErrorHandler);

    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 6, 1, 12, 0, 0));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('logs the error and shows one generic notification', () => {
    spyOn(console, 'error');

    handler.handleError(new Error('boom'));

    expect(console.error).toHaveBeenCalled();
    expect(notifications.error).toHaveBeenCalledWith('common.error');
  });

  for (const [where, reload, sentence] of [
    ['on the web', () => undefined, 'insights.clientGoneTitle'],
    ['on a device', null, 'insights.clientGoneReopen'],
  ] as const) {
    it(`says what a shut-down client needs when its refusal is caught by nobody, ${where}`, () => {
      spyOn(console, 'error');
      pageReload = reload;

      handler.handleError({ rejection: new ClientShutDownError(), message: 'Uncaught (in promise)' });

      expect(notifications.error.calls.allArgs()).toEqual([[sentence]]);
    });
  }

  it('unwraps zone-wrapped promise rejections for the log', () => {
    const logSpy = spyOn(console, 'error');
    const cause = new Error('the real cause');

    handler.handleError({ rejection: cause, message: 'Uncaught (in promise)' });

    expect(logSpy.calls.mostRecent().args).toContain(cause);
  });

  it('logs but does not notify for a plugin call with no native implementation', () => {
    spyOn(console, 'error');

    handler.handleError({ code: 'UNIMPLEMENTED', message: '"X.y()" is not implemented on ios' });

    expect(console.error).toHaveBeenCalled();
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('logs but does not notify for a zone-wrapped unimplemented plugin rejection', () => {
    const logSpy = spyOn(console, 'error');
    const cause = { code: 'UNIMPLEMENTED', message: '"X.y()" is not implemented on ios' };

    handler.handleError({ rejection: cause, message: 'Uncaught (in promise)' });

    expect(logSpy.calls.mostRecent().args).toContain(cause);
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('throttles the notification but never the log', () => {
    spyOn(console, 'error');

    handler.handleError(new Error('first'));
    handler.handleError(new Error('second'));
    handler.handleError(new Error('third'));

    expect(notifications.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(3);

    jasmine.clock().tick(ERROR_NOTIFY_THROTTLE_MS + 1);
    handler.handleError(new Error('later'));
    expect(notifications.error).toHaveBeenCalledTimes(2);
  });
});
