import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { NEVER, Subject } from 'rxjs';

import { FeedbackDialogComponent } from './feedback-dialog.component';
import { FeedbackService } from '../../../core/services/feedback.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { PwaService } from '../../../core/services/pwa.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyControl,
  accessibleName,
  AUDIT_SCHEMES,
  channels,
  paintedBackground,
  ratio,
  withScheme,
  atExtraLarge,
  catalogTranslationStub,
  expectGlyphInIconSlot,
  provideNoMotion,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';

describe('FeedbackDialogComponent', () => {
  let component: FeedbackDialogComponent;
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let mockFeedback: jasmine.SpyObj<FeedbackService>;
  let mockNotification: jasmine.SpyObj<NotificationService>;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<FeedbackDialogComponent>>;

  beforeEach(async () => {
    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    mockFeedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['add']);
    mockNotification = jasmine.createSpyObj<NotificationService>('NotificationService', [
      'success', 'error', 'info'
    ]);
    mockDialogRef = jasmine.createSpyObj<MatDialogRef<FeedbackDialogComponent>>('MatDialogRef', [
      'close', 'beforeClosed'
    ]);
    mockDialogRef.beforeClosed.and.returnValue(NEVER);

    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        { provide: FeedbackService, useValue: mockFeedback },
        { provide: NotificationService, useValue: mockNotification },
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FeedbackDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('never sends a whitespace-only message', async () => {
    component.message = '   ';

    await component.submit();

    expect(mockFeedback.add).not.toHaveBeenCalled();
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('sends the chosen category and message, confirms, and closes', async () => {
    mockFeedback.add.and.resolveTo('entry-1');
    component.category = 'idea';
    component.message = 'a widget would be nice';

    await component.submit();

    expect(mockFeedback.add).toHaveBeenCalledWith('idea', 'a widget would be nice');
    expect(mockNotification.success).toHaveBeenCalledWith('about.feedback.sent');
    expect(mockDialogRef.close).toHaveBeenCalledWith(true);
  });

  it('stays open with the message intact when sending fails', async () => {
    mockFeedback.add.and.rejectWith(new Error('offline'));
    component.message = 'still here';

    await component.submit();

    expect(mockNotification.error).toHaveBeenCalledWith('about.feedback.sendFailed');
    expect(mockDialogRef.close).not.toHaveBeenCalled();
    expect(component.message).toBe('still here');
    expect(component.isSubmitting()).toBeFalse();
  });

  it('hides the sending spinner behind the visible label beside it', async () => {
    let release!: (id: string) => void;
    mockFeedback.add.and.returnValue(new Promise<string>(resolve => (release = resolve)));
    component.message = 'once only';

    const pending = component.submit();
    fixture.detectChanges();

    const spinner = fixture.nativeElement.querySelector('mat-spinner');
    expect(spinner.getAttribute('aria-hidden')).toBe('true');

    release('entry-1');
    await pending;
  });

  it('ignores a second submit while the first is in flight', async () => {
    let release!: (id: string) => void;
    mockFeedback.add.and.returnValue(new Promise<string>(resolve => (release = resolve)));
    component.message = 'once only';

    const first = component.submit();
    const second = component.submit();
    release('entry-1');
    await Promise.all([first, second]);

    expect(mockFeedback.add).toHaveBeenCalledTimes(1);
  });

  it('closes without a result when cancelled', () => {
    component.cancel();

    expect(mockDialogRef.close).toHaveBeenCalledWith(false);
    expect(mockFeedback.add).not.toHaveBeenCalled();
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(FeedbackDialogComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'feedback');
      expectStacked(stackedLook(container), 'feedback');
    });
  });

  it('its way out is a stroked button beside the filled primary', async () => {
    await readDialogActions(FeedbackDialogComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
  });

  describe('the Send button', () => {
    const send = () =>
      fixture.nativeElement.querySelector('mat-dialog-actions button[color="primary"]') as HTMLElement;

    for (const scale of [1, 1.3]) {
      it(`holds its glyph in the icon slot, level with its words, at text size ${scale}`, () => {
        if (scale === 1.3) atExtraLarge(fixture);
        expectGlyphInIconSlot(fixture.nativeElement, send(), `Send at ${scale}`);
        expect(send().querySelector('mat-icon')?.textContent?.trim()).toBe('send');
      });
    }

    it('names the button by its words alone', () => {
      expect(accessibleName(send())).toBe('about.feedback.send');
    });

    it('shows no glyph while it sends, the spinner first in the label before the words', () => {
      component.isSubmitting.set(true);
      fixture.detectChanges();

      const spinner = send().querySelector('mat-spinner') as HTMLElement;
      const label = send().querySelector('.mdc-button__label') as HTMLElement;
      expect(send().querySelector('mat-icon')).toBeNull();
      expect(spinner.parentElement).toBe(label);
      expect(label.firstElementChild).toBe(spinner);
      expect(label.textContent?.trim()).toBe('about.feedback.sending');
    });

    it('says it is busy while it sends, its spinner taking no focus', async () => {
      expect(send().getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

      component.isSubmitting.set(true);
      fixture.detectChanges();

      await expectBusyControl(send(), 'about.feedback.sending', 'the Send button');
    }, BUSY_CONTROL_TIMEOUT_MS);

    it("draws its spinner so it stands out of the button's fill, in both schemes", () => {
      component.message = 'once only';
      component.isSubmitting.set(true);
      fixture.detectChanges();
      const button = send() as HTMLButtonElement;

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          fixture.detectChanges();
          expect(button.disabled).withContext(`${scheme} disabled`).toBeFalse();
          const fill = paintedBackground(button);
          const arcs = Array.from(button.querySelectorAll('mat-spinner circle'));
          expect(arcs.length).withContext(`${scheme} arcs`).toBeGreaterThan(0);
          for (const arc of arcs) {
            expect(ratio(channels(getComputedStyle(arc).stroke).rgb, fill))
              .withContext(`${scheme} arc on the button's fill`)
              .toBeGreaterThanOrEqual(3);
          }
        });
      }
    });
  });
});

describe('FeedbackDialogComponent, a send that waits for a connection', () => {
  const WAITING = 'Sending… waiting for a connection';
  const NOTICE = "Your feedback will be sent when you're back online.";
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let component: FeedbackDialogComponent;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<FeedbackDialogComponent>>;
  let closing: Subject<boolean | undefined>;
  let isOnline: WritableSignal<boolean>;
  let land: (id: string) => void;

  const el = () => fixture.nativeElement as HTMLElement;
  const buttons = () => Array.from(el().querySelectorAll('mat-dialog-actions button')) as HTMLButtonElement[];
  const cancel = () => buttons()[0];
  const send = () => buttons()[1];

  /** The dialog with a message typed, its write held unanswered as Firestore holds one offline. */
  async function open(online: boolean): Promise<void> {
    isOnline = signal(online);
    feedback = jasmine.createSpyObj<FeedbackService>('FeedbackService', ['add']);
    feedback.add.and.returnValue(new Promise<string>(resolve => (land = resolve)));
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']);
    announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
    closing = new Subject<boolean | undefined>();
    dialogRef = jasmine.createSpyObj<MatDialogRef<FeedbackDialogComponent>>('MatDialogRef', ['close', 'beforeClosed']);
    dialogRef.beforeClosed.and.returnValue(closing);
    dialogRef.close.and.callFake(result => closing.next(result));

    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        { provide: FeedbackService, useValue: feedback },
        { provide: NotificationService, useValue: notifications },
        { provide: AnnouncerService, useValue: announcer },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
        { provide: PwaService, useValue: { isOnline } },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FeedbackDialogComponent);
    component = fixture.componentInstance;
    component.message = 'a widget would be nice';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function press(button: HTMLButtonElement): void {
    button.click();
    fixture.detectChanges();
  }

  it('names the pressed button by the waiting words, busy and still enabled, with focus left on it', async () => {
    await open(false);
    send().focus();

    press(send());

    expect(accessibleName(send())).toBe(WAITING);
    expect(send().getAttribute('aria-busy')).toBe('true');
    expect(send().hasAttribute('disabled')).withContext('disabled').toBeFalse();
    expect(send().getAttribute('aria-disabled')).withContext('aria-disabled').not.toBe('true');
    expect(send().querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement).withContext('focus').toBe(send());
  });

  it('announces the waiting words once, politely', async () => {
    await open(false);

    press(send());
    isOnline.set(true);
    fixture.detectChanges();
    isOnline.set(false);
    fixture.detectChanges();

    expect(announcer.announce.calls.allArgs()).toEqual([[WAITING]]);
  });

  it('starts no second write when the button is pressed again', async () => {
    await open(false);

    press(send());
    press(send());

    expect(feedback.add).toHaveBeenCalledTimes(1);
  });

  it('leaves Cancel enabled and reading Close, which closes the dialog and says once that the feedback will be sent', async () => {
    await open(false);
    press(send());

    expect(cancel().textContent?.trim()).toBe('Close');
    expect(cancel().disabled).toBeFalse();

    press(cancel());
    component.cancel();

    expect(dialogRef.close.calls.allArgs()).toEqual([[false], [false]]);
    expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
  });

  it("says the same from the header's close", async () => {
    await open(false);
    press(send());

    press(el().querySelector('app-dialog-header button') as HTMLButtonElement);

    expect(dialogRef.close).toHaveBeenCalledOnceWith(false);
    expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
  });

  it('says the same when Escape or the backdrop closes the dialog with no result', async () => {
    await open(false);
    press(send());

    closing.next(undefined);

    expect(notifications.info.calls.allArgs()).toEqual([[NOTICE]]);
  });

  it('online, reads the sending words alone: Cancel unchanged and enabled, nothing announced, no notice on closing', async () => {
    await open(true);
    send().focus();

    press(send());

    expect(accessibleName(send())).toBe('Sending…');
    expect(send().getAttribute('aria-busy')).toBe('true');
    expect(send().hasAttribute('disabled')).withContext('disabled').toBeFalse();
    expect(document.activeElement).withContext('focus').toBe(send());
    expect(cancel().textContent?.trim()).toBe('Cancel');
    expect(cancel().disabled).toBeFalse();

    press(cancel());

    expect(dialogRef.close).toHaveBeenCalledOnceWith(false);
    expect(announcer.announce).not.toHaveBeenCalled();
    expect(notifications.info).not.toHaveBeenCalled();
  });

  it('closes with the result and its thanks, and no notice, when the write lands with the dialog still open', async () => {
    await open(false);
    press(send());

    land('entry-1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
    expect(notifications.success).toHaveBeenCalledOnceWith('Thanks — your feedback was sent.');
    expect(notifications.info).not.toHaveBeenCalled();
  });

  it('keeps an empty message locked, and not busy, before any send', async () => {
    await open(false);
    const message = el().querySelector('textarea') as HTMLTextAreaElement;
    message.value = '   ';
    message.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(send().disabled).toBeTrue();
    expect(send().getAttribute('aria-busy')).toBe('false');
  });
});
