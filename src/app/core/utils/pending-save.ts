import { Signal, computed, effect, inject, untracked } from '@angular/core';

import { AnnouncerService } from '../services/announcer.service';
import { NotificationService } from '../services/notification.service';
import { PwaService } from '../services/pwa.service';
import { TranslationService } from '../services/translation.service';

export interface PendingSaveOptions {
  /** True from the press that starts a save until its write is answered or refused. */
  submitting: Signal<boolean>;
  /**
   * For a form whose save does work the connection is needed for before its
   * write is handed to Firestore: true once the write has been handed over,
   * and reset by the form at each submit. Until then nothing is queued, so
   * the save is not called waiting. A form whose first step is the write
   * itself leaves this out.
   */
  issued?: Signal<boolean>;
  /** The catalog key of the button's words while a save is pending online. `common.saving` when left out. */
  savingKey?: string;
  /** The catalog key of the button's words, and of the announcement, while a save waits. `common.savingWaiting` when left out. */
  waitingKey?: string;
}

export interface PendingSave {
  /**
   * True while a save's write sits in Firestore's queue with no connection
   * to carry it: submitting, issued when the form tracks that, and offline.
   */
  readonly waiting: Signal<boolean>;
  /** The words of the form's Cancel: `common.close` while waiting, since closing no longer cancels anything. */
  readonly cancelLabel: Signal<string>;
  /**
   * The words of the submit button, which are its accessible name:
   * `idleLabel` at rest, the saving words while a save is pending, and the
   * waiting words while it waits for a connection.
   */
  buttonLabel(idleLabel: string): string;
  /**
   * For the form's cancel and close paths, called before it closes: while
   * waiting it shows `notice`, already translated, once for the save in
   * progress. At any other time it does nothing.
   */
  closedWhileWaiting(notice: string): void;
}

/**
 * What a form says of a save whose write waits for a connection. Offline,
 * Firestore queues a write and leaves its promise pending until the server
 * answers, so a form that awaits the write stays open and submitting for as
 * long as the device is offline, and closing it does not take the write back.
 *
 * The form keeps its submit button enabled and focusable while it saves, and
 * reads its words, its Cancel's words and its closing notice from here. The
 * waiting words are announced once, politely, the first time a save turns to
 * waiting, however often the connection comes and goes during that save.
 *
 * Call it in an injection context.
 */
export function pendingSave(options: PendingSaveOptions): PendingSave {
  const pwa = inject(PwaService);
  const announcer = inject(AnnouncerService);
  const notifications = inject(NotificationService);
  const translation = inject(TranslationService);
  const savingKey = options.savingKey ?? 'common.saving';
  const waitingKey = options.waitingKey ?? 'common.savingWaiting';
  let announced = false;
  let noticed = false;

  const waiting = computed(
    () => options.submitting() && (options.issued?.() ?? true) && !pwa.isOnline()
  );
  const cancelLabel = computed(() => translation.t(waiting() ? 'common.close' : 'common.cancel'));

  effect(() => {
    if (!options.submitting()) {
      announced = false;
      noticed = false;
      return;
    }
    if (!waiting() || announced) return;
    announced = true;
    untracked(() => announcer.announce(translation.t(waitingKey)));
  });

  return {
    waiting,
    cancelLabel,
    buttonLabel: idleLabel => {
      if (!options.submitting()) return idleLabel;
      return translation.t(waiting() ? waitingKey : savingKey);
    },
    closedWhileWaiting: notice => {
      if (!waiting() || noticed) return;
      noticed = true;
      notifications.info(notice);
    },
  };
}
