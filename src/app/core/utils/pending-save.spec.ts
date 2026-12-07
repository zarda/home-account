import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PendingSave, pendingSave } from './pending-save';
import { AnnouncerService } from '../services/announcer.service';
import { NotificationService } from '../services/notification.service';
import { PwaService } from '../services/pwa.service';
import { SupportedLocale, TranslationService } from '../services/translation.service';
import { catalogTranslationStub, createTranslationStub } from '../services/testing';

describe('pendingSave', () => {
  let isOnline: WritableSignal<boolean>;
  let submitting: WritableSignal<boolean>;
  let issued: WritableSignal<boolean>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  function setUp(translation = createTranslationStub()): void {
    isOnline = signal(true);
    submitting = signal(false);
    issued = signal(false);
    announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['info', 'error', 'success']);
    TestBed.configureTestingModule({
      providers: [
        { provide: PwaService, useValue: { isOnline } },
        { provide: AnnouncerService, useValue: announcer },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
      ],
    });
  }

  function create(options: Partial<Parameters<typeof pendingSave>[0]> = {}): PendingSave {
    const pending = TestBed.runInInjectionContext(() => pendingSave({ submitting, ...options }));
    TestBed.tick();
    return pending;
  }

  function set(state: { submitting?: boolean; issued?: boolean; online?: boolean }): void {
    if (state.submitting !== undefined) submitting.set(state.submitting);
    if (state.issued !== undefined) issued.set(state.issued);
    if (state.online !== undefined) isOnline.set(state.online);
    TestBed.tick();
  }

  describe('waiting', () => {
    beforeEach(() => setUp());

    for (const row of [
      { submitting: false, online: true, waiting: false },
      { submitting: false, online: false, waiting: false },
      { submitting: true, online: true, waiting: false },
      { submitting: true, online: false, waiting: true },
    ]) {
      it(`is ${row.waiting} with submitting ${row.submitting} and online ${row.online}, no issued signal given`, () => {
        const pending = create();
        set(row);

        expect(pending.waiting()).toBe(row.waiting);
      });
    }

    for (const row of [
      { submitting: false, issued: false, online: false, waiting: false },
      { submitting: false, issued: true, online: false, waiting: false },
      { submitting: true, issued: false, online: true, waiting: false },
      { submitting: true, issued: false, online: false, waiting: false },
      { submitting: true, issued: true, online: true, waiting: false },
      { submitting: true, issued: true, online: false, waiting: true },
    ]) {
      it(`is ${row.waiting} with submitting ${row.submitting}, issued ${row.issued} and online ${row.online}`, () => {
        const pending = create({ issued });
        set(row);

        expect(pending.waiting()).toBe(row.waiting);
      });
    }
  });

  describe('the labels', () => {
    beforeEach(() => setUp());

    it("reads the form's own label and Cancel while nothing is being saved", () => {
      const pending = create();
      set({ online: false });

      expect(pending.buttonLabel('Create Budget')).toBe('Create Budget');
      expect(pending.cancelLabel()).toBe('common.cancel');
    });

    it('reads the saving words, and Cancel, while a save is pending online', () => {
      const pending = create();
      set({ submitting: true });

      expect(pending.buttonLabel('Create Budget')).toBe('common.saving');
      expect(pending.cancelLabel()).toBe('common.cancel');
    });

    it('reads the waiting words, and Close, while a save waits for a connection', () => {
      const pending = create();
      set({ submitting: true, online: false });

      expect(pending.buttonLabel('Create Budget')).toBe('common.savingWaiting');
      expect(pending.cancelLabel()).toBe('common.close');
    });

    it('reads the saving words, and Cancel, offline until the write is issued', () => {
      const pending = create({ issued });
      set({ submitting: true, online: false });

      expect(pending.buttonLabel('Add Transaction')).toBe('common.saving');
      expect(pending.cancelLabel()).toBe('common.cancel');

      set({ issued: true });

      expect(pending.buttonLabel('Add Transaction')).toBe('common.savingWaiting');
      expect(pending.cancelLabel()).toBe('common.close');
    });

    it("reads a form's own pending words when it names them", () => {
      const pending = create({ savingKey: 'about.feedback.sending', waitingKey: 'about.feedback.sendingWaiting' });
      set({ submitting: true });

      expect(pending.buttonLabel('Send')).toBe('about.feedback.sending');

      set({ online: false });

      expect(pending.buttonLabel('Send')).toBe('about.feedback.sendingWaiting');
    });
  });

  describe('the words in each catalog', () => {
    const WORDS: Record<SupportedLocale, { saving: string; waiting: string; close: string; sendingWaiting: string }> = {
      en: {
        saving: 'Saving…',
        waiting: 'Saving… waiting for a connection',
        close: 'Close',
        sendingWaiting: 'Sending… waiting for a connection',
      },
      ja: {
        saving: '保存中…',
        waiting: '保存中… 接続を待っています',
        close: '閉じる',
        sendingWaiting: '送信中… 接続を待っています',
      },
      tc: {
        saving: '儲存中…',
        waiting: '儲存中… 正在等待連線',
        close: '關閉',
        sendingWaiting: '傳送中… 正在等待連線',
      },
    };

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads and announces them in ${locale}`, () => {
        setUp(catalogTranslationStub(locale));
        const pending = create();
        const feedback = create({ waitingKey: 'about.feedback.sendingWaiting' });
        set({ submitting: true });

        expect(pending.buttonLabel('idle')).toBe(WORDS[locale].saving);

        set({ online: false });

        expect(pending.buttonLabel('idle')).toBe(WORDS[locale].waiting);
        expect(pending.cancelLabel()).toBe(WORDS[locale].close);
        expect(feedback.buttonLabel('idle')).toBe(WORDS[locale].sendingWaiting);
        expect(announcer.announce.calls.allArgs()).toEqual([
          [WORDS[locale].waiting],
          [WORDS[locale].sendingWaiting],
        ]);
      });
    }
  });

  describe('the announcement', () => {
    beforeEach(() => setUp());

    it('says nothing for a save that is pending online', () => {
      create();
      set({ submitting: true });
      set({ submitting: false });

      expect(announcer.announce).not.toHaveBeenCalled();
    });

    it('says the waiting words once, politely, when a save starts waiting', () => {
      create();
      set({ submitting: true, online: false });

      expect(announcer.announce.calls.allArgs()).toEqual([['common.savingWaiting']]);
    });

    it('says them once for a save whose connection comes and goes', () => {
      create();
      set({ submitting: true, online: false });
      set({ online: true });
      set({ online: false });

      expect(announcer.announce).toHaveBeenCalledTimes(1);
    });

    it('says them again for the next save', () => {
      create();
      set({ submitting: true, online: false });
      set({ submitting: false });
      set({ submitting: true });

      expect(announcer.announce).toHaveBeenCalledTimes(2);
    });

    it('waits for the write to be issued before saying them', () => {
      create({ issued });
      set({ submitting: true, online: false });

      expect(announcer.announce).not.toHaveBeenCalled();

      set({ issued: true });

      expect(announcer.announce.calls.allArgs()).toEqual([['common.savingWaiting']]);
    });
  });

  describe('closedWhileWaiting', () => {
    beforeEach(() => setUp());

    it('shows the notice once for a form closed on a save that is waiting', () => {
      const pending = create();
      set({ submitting: true, online: false });

      pending.closedWhileWaiting('It will be saved.');
      pending.closedWhileWaiting('It will be saved.');

      expect(notifications.info.calls.allArgs()).toEqual([['It will be saved.']]);
    });

    it('shows it again for the next save', () => {
      const pending = create();
      set({ submitting: true, online: false });
      pending.closedWhileWaiting('It will be saved.');
      set({ submitting: false });
      set({ submitting: true });

      pending.closedWhileWaiting('It will be saved.');

      expect(notifications.info).toHaveBeenCalledTimes(2);
    });

    for (const state of [
      { submitting: false, online: true },
      { submitting: false, online: false },
      { submitting: true, online: true },
    ]) {
      it(`shows nothing with submitting ${state.submitting} and online ${state.online}`, () => {
        const pending = create();
        set(state);

        pending.closedWhileWaiting('It will be saved.');

        expect(notifications.info).not.toHaveBeenCalled();
      });
    }

    it('shows nothing offline before the write is issued', () => {
      const pending = create({ issued });
      set({ submitting: true, online: false });

      pending.closedWhileWaiting('It will be saved.');

      expect(notifications.info).not.toHaveBeenCalled();
    });
  });
});
