import { DestroyRef, Injectable, Injector, NgZone, afterNextRender, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FocusTrapFactory } from '@angular/cdk/a11y';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import { AnnouncerService } from './announcer.service';
import { TranslationService } from './translation.service';
import { topOpenDialog } from '../../shared/utils/open-dialog';
import { scrollerOf } from '../../shared/utils/scroller-of';

/**
 * The body's class while a notice with an action is up: by it, styles.scss
 * gives the shell's scrolling page room at its end, the notice's
 * own height (ACTION_NOTICE_HEIGHT) and its gap, so the last row can be
 * scrolled clear of the notice however many lines it runs to.
 */
const ACTION_NOTICE_SHOWN = 'action-notice-shown';

/**
 * The custom property on the body that holds the laid-out height of the
 * notice with an action that carries the mark, which the room styles.scss
 * gives the page reads: the notice wraps a long name, and its text
 * scales with the account's text size and the browser's.
 */
const ACTION_NOTICE_HEIGHT = '--action-notice-height';

/**
 * How far above a notice with an action a control that takes focus is kept:
 * one under it, or ending less than this above it, is scrolled until it ends
 * this far above it. It is the gap the notice keeps itself (Material's margin
 * round it, and its lift above the bottom nav), and it holds the focus
 * indicator drawn round a control, 2px wide and 2px out from it, 3px wide
 * with high contrast on.
 */
const NOTICE_CLEARANCE_PX = 8;

/**
 * The class a notice carries while it is lifted clear of an open dialog's
 * action row: by it, styles.scss lets a press through the notice's pane, which
 * the lift stretches over the row, and leaves the notice its own.
 */
const CLEAR_OF_ACTIONS = 'notice-clear-of-actions';

/**
 * The keys that, pressed alone, say nothing of where the reader has gone: one
 * of them going down does not let go a notice held where it opened.
 */
const BARE_MODIFIERS: readonly string[] = ['Shift', 'Control', 'Alt', 'Meta'];

export type NotificationTone = 'success' | 'error' | 'info';

/** How long each tone's snackbar stays up when a caller names no duration. */
export const NOTIFICATION_DURATION_MS: Readonly<Record<NotificationTone, number>> = {
  success: 3000,
  info: 3000,
  error: 5000,
};

/**
 * How much longer a notice stays up for each sentence past its first, since a
 * tone's own duration is sized for one: the import wizard's notice for a
 * confirm round, for a share that waits and for one that waited too long,
 * which the share intake says itself where no wizard opens, the camera's
 * for a queued capture while Auto-sync is off,
 * the offline queue's for what a pass of its drain did,
 * the AI settings page's for what a Sync Now sent, the security settings'
 * for a PIN removed while the account refused to turn the lock off, and the
 * transactions page's for a View that could not be read. The wizard, the
 * share intake, the queue, the two settings pages and the transactions page count the sentences in the text
 * they raise (`countSentences`, core/utils/import-review.utils.ts), since one
 * catalog entry can hold two; the camera's notice is two sentences in every
 * language and adds this once.
 */
export const NOTICE_MS_PER_EXTRA_SENTENCE = 2000;

export interface NotificationOptions {
  /**
   * How long the snackbar stays up. For a notice longer than the one
   * sentence the tone's own duration was sized for.
   */
  durationMs?: number;
}

export interface ActionNoticeOptions {
  /**
   * What a screen reader hears in place of the message. The snack bar's own
   * live region, which would read the action's label out with the message,
   * is quiet for a notice with an action, so this is where the action is
   * named: without it a screen reader hears the message alone and is never
   * told the action is there.
   */
  announcement?: string;
  /**
   * How long the notice stays up before it takes itself down, for a notice
   * whose caller runs no window of its own. The length is counted from the
   * moment the notice has opened, not from the call: one that takes another's
   * place waits for it to leave first, and that wait is not taken out of its
   * length. The clock stands still while the notice is held, by the pointer
   * over it or focus inside it, and starts over, for the whole length, once
   * it is let go; a pointer already resting where the notice opens holds it
   * too, on a device whose pointer can hover, until it has moved off, or the
   * reader has pressed elsewhere or pressed a key. Left out, the notice stays
   * until its caller takes it down.
   */
  durationMs?: number;
}

/**
 * A notice that carries an action, as its caller holds it. Every handler
 * it takes hears this notice alone: a notice that replaced it, or that it
 * replaced, never reaches them, and `dismiss()` never takes another notice
 * down.
 */
export interface ActionNotice {
  /** Runs when the reader presses the notice's action. */
  onAction(handler: () => void): void;
  /**
   * Runs once the notice has left the screen, with whether its action took
   * it down. A notice that opens in its place takes it down too, and it
   * reports that only as it leaves, after the next one has opened.
   */
  afterDismissed(handler: (byAction: boolean) => void): void;
  /**
   * Runs when the notice comes to be held, by the pointer over it or focus
   * inside it (true), and when neither holds it any more (false).
   */
  onHold(handler: (held: boolean) => void): void;
  /** Takes the notice down; once it is gone this does nothing. */
  dismiss(): void;
}

/**
 * The box of `element`, in a dialog, as it stands once the dialog has opened.
 * Material draws an opening dialog's surface at four fifths of its size, about
 * its centre, and grows it by a transform, which changes no element's size, so
 * no size observer hears it end; the end of the opening is no sure sign of it
 * either, since Material times the two apart. So the transform in force is
 * read and taken back out of the box, which answers the same at every frame of
 * the opening, and with no motion at all.
 */
function settledBox(element: Element): DOMRect {
  const box = element.getBoundingClientRect();
  const surface = element.closest('.mat-mdc-dialog-surface');
  if (!surface) return box;
  const { a: across, d: down } = new DOMMatrixReadOnly(getComputedStyle(surface).transform);
  if (!across || !down) return box;
  const drawn = surface.getBoundingClientRect();
  const x = drawn.left + drawn.width / 2;
  const y = drawn.top + drawn.height / 2;
  return new DOMRect(x + (box.left - x) / across, y + (box.top - y) / down, box.width / across, box.height / down);
}

/**
 * Runs `work`, which writes on `boxes` and reads the page back, with their
 * transitions off. Reduced motion gives every property of every element a
 * 0.01ms transition (styles.scss), and a property in one is read, in the task
 * that set it, at the value it had before. What `work` leaves is laid out
 * before the transitions come back, so none starts from it. Written with
 * priority, since the rule that shortens them is.
 */
function withoutTransitions(boxes: Iterable<HTMLElement>, work: () => void): void {
  const still = [...boxes];
  for (const box of still) box.style.setProperty('transition', 'none', 'important');
  work();
  for (const box of still) void box.offsetHeight;
  for (const box of still) box.style.removeProperty('transition');
}

/**
 * One place for transient user feedback. Wraps the single snackbar call
 * shape (message + a Close action + a tone-appropriate duration) and pairs
 * every snackbar with a matching screen-reader announcement, so callers no
 * longer repeat both. Snackbars are transient feedback ONLY — anything that
 * must persist (e.g. budget alerts) belongs in inline UI, not here.
 *
 * One exception: the notice with an action (`withAction`), which a deleted
 * transaction's Undo, a saved transaction's View and the offline drain's View
 * use. Material is given no duration for it, since Material's would run out under the pointer or with
 * focus on the action. It stays until its caller takes it down, as the Undo's
 * does, whose caller runs the window itself; or for the length its caller
 * names, held while the notice is hovered or focused.
 *
 * Messages are passed already translated; the Close action is localized
 * here, and the one action a notice carries, with what a screen reader hears
 * of it, is passed translated too.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private snackBar = inject(MatSnackBar);
  private announcer = inject(AnnouncerService);
  private translation = inject(TranslationService);
  private zone = inject(NgZone);
  private document = inject(DOCUMENT);
  private overlay = inject(OverlayContainer);
  private dialogs = inject(MatDialog);
  private injector = inject(Injector);
  private traps = inject(FocusTrapFactory);

  /** The notice raised last, which a dialog opening later finds up or gone (bringOver). */
  private standing: MatSnackBarRef<unknown> | null = null;

  /** The dialogs opening, listened to from the first notice raised (keepOverDialogs). */
  private opening: Subscription | null = null;

  /**
   * The content box of the dialog the notice raised last is lifted over,
   * which holds the room it was given (giveRoom), or null.
   */
  private roomed: HTMLElement | null = null;

  /** Ends the watch that keeps the notice raised last clear of a dialog's action row, if it has one. */
  private unwatch: (() => void) | null = null;

  /** The notice with an action opened last, whose mark the body carries until it goes. */
  private marking: object | null = null;

  /**
   * What takes each notice still up off the page: for one with an action its
   * focus listener and its mark, and for one lifted clear of a dialog's
   * action row its lift.
   */
  private readonly ends = new Set<() => void>();

  /**
   * Every notice with an action still up stops listening, and the body's
   * mark goes, with the app: Material reports a notice gone only once it has
   * played its way out, which an app taken down may never let it do.
   */
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.opening?.unsubscribe();
      for (const end of [...this.ends]) end();
    });
  }

  /** Confirmation of a completed action (polite announce, 3s by default). */
  success(message: string, options?: NotificationOptions): void {
    this.show(message, 'success', options);
  }

  /** Neutral status update (polite announce, 3s by default). */
  info(message: string, options?: NotificationOptions): void {
    this.show(message, 'info', options);
  }

  /** A failure the user should read (assertive announce, 5s by default). */
  error(message: string, options?: NotificationOptions): void {
    this.show(message, 'error', options);
  }

  /**
   * A neutral notice with one action, in place of Close. Material is given
   * no duration: the notice stays until the caller takes it down through
   * the handle it returns, or, given `options.durationMs`, until that long
   * has passed with neither the pointer over it nor focus inside it; that
   * clock runs outside Angular, so it holds back no page waiting to be
   * stable. It starts once the notice has opened, and not at all for one
   * that is down or on its way out by then: Material can report a notice
   * open after its exit has begun, which it marks on the element with
   * `mat-exit`. A hold let go before the open starts no clock either.
   *
   * A notice can come to lie under a pointer that is at rest. The browser
   * may then send it a `pointerenter` of its own, with no `pointermove`, as
   * soon as layout puts it there or most of a second later, and may send none
   * by the time it has opened. So, only where `(hover: hover)` holds, since a
   * tap leaves a phone's `:hover` where it landed, and only for a notice
   * given a length, the document is listened to from the call, outside
   * Angular and in the capture phase, for the pointer's first `pointermove`,
   * which is all that listener waits for; and as the notice opens `:hover`
   * is asked once. A `pointerenter` that comes before the pointer has moved
   * is the notice arriving under it, and takes the same hold as `:hover`
   * answering at the open: whichever comes first takes it, and the other
   * adds nothing. A `pointerenter` after the pointer has moved is the pointer
   * coming over the notice. A pointer whose very first move since the call
   * carries it onto the notice is sent its `pointerenter` ahead of that
   * `pointermove`, so it is held as one at rest is.
   *
   * A pointer that holds the notice at rest can leave in one move with no
   * `pointerleave`, the browser never having made the notice its target; so
   * while that hold is followed, each `pointermove` on the document, heard
   * outside Angular, asks `:hover` again and lets the notice go once it no
   * longer answers. A touch or a pen can press elsewhere with no move, and a
   * reader at the keyboard moves no pointer at all, so for as long as those
   * moves are followed the document is also listened to, outside Angular and
   * in the capture phase, which a control that stops an event from travelling
   * on cannot keep it from, for a `pointerdown` and a `keydown`. A press whose
   * target is outside the notice lets it go, told by the target and not by
   * `:hover`, which a touch may not have moved yet; a press on the notice
   * keeps it. A key lets it go wherever it is pressed, unless it is a repeat
   * of a key held down, as the Enter that saved the form may still be, or
   * Shift, Control, Alt or Meta going down alone. Once let go so, neither
   * the browser's late `pointerenter` nor `:hover` at the open holds it again
   * for a pointer that still has not moved. Focus is a hold of its own:
   * a Tab that moves focus onto the action lets the resting pointer's hold go
   * and the focus takes the notice up at once, and a key pressed with focus
   * on the action leaves it held by that focus, to go by its clock once focus
   * has left. A hold the pointer took by coming over the notice, having
   * moved, is let go by neither: the three following listeners come off
   * together, at that `pointerenter` or at the notice's first
   * `pointerleave`, when one of them lets it go, and at its end; the
   * listener for the first move comes off at that move or at the notice's
   * end. A service destroyed before the open starts no clock.
   *
   * It is announced once, politely, through the
   * queue, as `options.announcement` when the caller gives one (which names
   * the action) and as the message otherwise; the snack bar's own live
   * region is turned off for it, so a screen reader does not hear it a
   * second time as it is shown.
   *
   * While it is up, nothing that takes focus stays under it (keepClear),
   * whether a hand-off or the reader's Tab put focus there. The document's
   * focusin is listened to, outside Angular, from the moment it has opened
   * until it has gone, however it goes, and focus it opened over is looked at
   * once as it opens. The body carries ACTION_NOTICE_SHOWN from the call
   * until it has gone; a notice with an action opened in its place takes the
   * mark over, and one with none lets it go as this one leaves. With the
   * mark goes the notice's laid-out height (ACTION_NOTICE_HEIGHT), read
   * again each time it changes.
   *
   * Focus a mouse press or a tap gives waits for the click that ends it:
   * scrolled at once, the control would move out from under the press, and
   * the click would land on whatever took its place. Once the click has run
   * it is scrolled clear if it still holds focus, so a click that moved focus
   * on, as a menu opening does, leaves the page where it is. The press is
   * known by its mousedown, a tap's included, and only for the task the
   * focus comes in, so a press that never ends in a click holds back nothing
   * after it.
   */
  withAction(message: string, action: string, options?: ActionNoticeOptions): ActionNotice {
    const ref = this.snackBar.open(message, action, {
      panelClass: 'snackbar-info',
      politeness: 'off',
    });
    this.keepOverDialogs(ref);
    this.announcer.announce(options?.announcement || message, 'polite');

    const element = ref.containerInstance._elementRef.nativeElement;
    const holdHandlers: ((held: boolean) => void)[] = [];
    let hovered = false;
    let focused = false;
    let held = false;
    let down = false;
    const update = (): void => {
      const now = hovered || focused;
      if (now === held) return;
      held = now;
      for (const handler of holdHandlers) handler(held);
    };
    const doc = this.document;
    const stay = options?.durationMs;
    const hovers = !!stay && !!doc.defaultView?.matchMedia('(hover: hover)').matches;
    let moved = !hovers;
    let released = false;
    let following = false;
    const onFirstMove = (): void => {
      moved = true;
      doc.removeEventListener('pointermove', onFirstMove, true);
    };
    const release = (): void => {
      unfollow();
      released = true;
      hovered = false;
      update();
    };
    const follow = (): void => {
      if (!element.matches(':hover')) release();
    };
    const onPressWhileResting = (event: Event): void => {
      if (!element.contains(event.target as Node | null)) release();
    };
    const onKeyWhileResting = (event: Event): void => {
      const { repeat, key } = event as KeyboardEvent;
      if (!repeat && !BARE_MODIFIERS.includes(key)) release();
    };
    const releasing: [string, (event: Event) => void][] = [
      ['pointerdown', onPressWhileResting],
      ['keydown', onKeyWhileResting],
    ];
    const unfollow = (): void => {
      if (!following) return;
      following = false;
      doc.removeEventListener('pointermove', follow);
      for (const [type, listener] of releasing) doc.removeEventListener(type, listener, true);
    };
    const holdAtRest = (): void => {
      if (released) return;
      hovered = true;
      if (!following) {
        following = true;
        this.zone.runOutsideAngular(() => {
          doc.addEventListener('pointermove', follow);
          for (const [type, listener] of releasing) doc.addEventListener(type, listener, true);
        });
      }
      update();
    };
    const onEnter = (): void => {
      if (!moved) {
        holdAtRest();
        return;
      }
      unfollow();
      hovered = true;
      update();
    };
    const listeners: [string, (event: Event) => void][] = [
      ['pointerenter', onEnter],
      ['pointerleave', () => { unfollow(); hovered = false; update(); }],
      ['focusin', () => { focused = true; update(); }],
      ['focusout', event => {
        focused = element.contains((event as FocusEvent).relatedTarget as Node | null);
        update();
      }],
    ];
    this.zone.runOutsideAngular(() => {
      for (const [type, listener] of listeners) element.addEventListener(type, listener);
      if (hovers) doc.addEventListener('pointermove', onFirstMove, true);
    });
    const dismiss = (): void => {
      if (down) return;
      down = true;
      ref.dismiss();
    };
    let opened = false;
    let leaving: ReturnType<typeof setTimeout> | null = null;
    const hold = (): void => {
      if (leaving !== null) clearTimeout(leaving);
      leaving = null;
    };
    const wait = (): void => {
      if (!stay || !opened || down || held || !this.ends.has(end) || element.hasAttribute('mat-exit')) return;
      leaving = this.zone.runOutsideAngular(() => setTimeout(() => this.zone.run(dismiss), stay));
    };
    holdHandlers.push(nowHeld => {
      hold();
      if (!nowHeld) wait();
    });
    ref.onAction().subscribe(() => {
      down = true;
      hold();
    });
    const mark = {};
    this.marking = mark;
    doc.body.classList.add(ACTION_NOTICE_SHOWN);
    const room = (): void => {
      if (this.marking !== mark || element.offsetHeight === 0) return;
      doc.body.style.setProperty(ACTION_NOTICE_HEIGHT, `${element.offsetHeight}px`);
    };
    const sizing = this.zone.runOutsideAngular(() => new ResizeObserver(room));
    sizing.observe(element);
    let pressing = false;
    let pressed: EventTarget | null = null;
    const onPress = (): void => {
      pressing = true;
      setTimeout(() => {
        pressing = false;
      });
    };
    const onFocus = (event: Event): void => {
      if (pressing) {
        pressed = event.target;
        return;
      }
      pressed = null;
      this.keepClear(element, event.target);
    };
    const onClick = (): void => {
      const target = pressed;
      pressed = null;
      if (!target) return;
      setTimeout(() => {
        if (this.ends.has(end) && doc.activeElement === target) this.keepClear(element, target);
      });
    };
    const watching: [string, (event: Event) => void][] = [
      ['mousedown', onPress],
      ['focusin', onFocus],
      ['click', onClick],
    ];
    const end = (): void => {
      this.ends.delete(end);
      for (const [type, listener] of watching) doc.removeEventListener(type, listener, true);
      sizing.disconnect();
      unfollow();
      doc.removeEventListener('pointermove', onFirstMove, true);
      pressed = null;
      if (this.marking !== mark) return;
      this.marking = null;
      doc.body.classList.remove(ACTION_NOTICE_SHOWN);
      doc.body.style.removeProperty(ACTION_NOTICE_HEIGHT);
    };
    this.ends.add(end);
    ref.afterOpened().subscribe(() => {
      if (!stay || down || !this.ends.has(end) || element.hasAttribute('mat-exit')) return;
      opened = true;
      if (!hovered && !released && hovers && element.matches(':hover')) holdAtRest();
      wait();
    });
    ref.afterOpened().subscribe(() => {
      if (!this.ends.has(end)) return;
      this.zone.runOutsideAngular(() => {
        for (const [type, listener] of watching) doc.addEventListener(type, listener, true);
        room();
        this.keepClear(element, doc.activeElement);
      });
    });

    ref.afterDismissed().subscribe(() => {
      down = true;
      hold();
      for (const [type, listener] of listeners) element.removeEventListener(type, listener);
      end();
    });

    return {
      onAction: handler => {
        ref.onAction().subscribe(() => handler());
      },
      afterDismissed: handler => {
        ref.afterDismissed().subscribe(({ dismissedByAction }) => handler(dismissedByAction));
      },
      onHold: handler => {
        holdHandlers.push(handler);
      },
      dismiss,
    };
  }

  /**
   * Scrolls `target` clear of `notice` when focus has landed on it there, or
   * on it ending less than NOTICE_CLEARANCE_PX above the notice, where its
   * focus indicator would be drawn under it: its nearest ancestor with more
   * to show is scrolled down until it ends NOTICE_CLEARANCE_PX above the
   * notice, at once and never smoothly, since focus is already on it and a
   * glide would leave it covered meanwhile, as well as move a page whose
   * reader asked for less motion. The listener that calls it runs outside
   * Angular, and so does the scroll; but the scroll is the page's own, so on
   * a phone the shell's header reads it as it reads any scroll down the page,
   * and may slide out of view, which runs change detection there.
   *
   * Focus inside the CDK's overlays is left where it stands: the notice's own
   * action, a menu, the palette, or a dialog the notice stands clear of or
   * under. Focus in the content of a dialog the notice is lifted over is
   * scrolled as the page's is, in that content, which was given the room for
   * it (giveRoom). Focus on the document itself is left too. A scroller with less room left than it
   * needs goes as far as it can, which can leave the control under the
   * notice; the shell's scrolling page has room at its end while
   * the body is marked, the notice's own height and its gap, so its last row
   * can clear it however many lines the notice runs to. Read as focus lands:
   * by then Chrome has scrolled the control into view, one partly in view to
   * its scroller's nearest edge, which is under the notice, and one wholly
   * out of view to the middle.
   */
  private keepClear(notice: HTMLElement, target: EventTarget | null): void {
    const doc = this.document;
    if (!(target instanceof Element) || target === doc.body || target === doc.documentElement) return;
    const over = this.roomed?.contains(target) ? this.roomed : null;
    if (!over && this.overlay.getContainerElement().contains(target)) return;
    const box = target.getBoundingClientRect();
    const covered = notice.getBoundingClientRect();
    if (
      box.bottom + NOTICE_CLEARANCE_PX <= covered.top ||
      box.top >= covered.bottom ||
      box.right <= covered.left ||
      box.left >= covered.right
    ) {
      return;
    }
    const nearest = scrollerOf(target, { withMoreToShow: true });
    if (over && !(nearest && over.contains(nearest))) return;
    const scroller = nearest ?? doc.scrollingElement ?? doc.documentElement;
    scroller.scrollBy({ top: Math.ceil(box.bottom - covered.top) + NOTICE_CLEARANCE_PX, behavior: 'instant' });
  }

  /**
   * Keeps a notice raised while a dialog is open clear of that dialog's
   * action row. A notice stands at the window's foot, and so does the row of
   * a dialog as tall as its panel's cap, a form on a phone above all: the
   * notice that says a save failed stood over the Cancel and the submit the
   * reader needed next, for all its length. Where the notice, in its own
   * place, would overlap the row or end less than NOTICE_CLEARANCE_PX above
   * it, its bottom margin is written so that it ends that far above the row,
   * over the dialog's content, as it stands above the bottom nav over a
   * page's; and it carries CLEAR_OF_ACTIONS, since the margin is inside the
   * notice's pane and the pane would take the row's presses.
   *
   * The dialog is the topmost one still open: one already closing, as a form
   * is when its save lands and says so, lifts nothing. With none open the
   * notice is not looked at. The row is the dialog's last
   * `mat-dialog-actions` with a box, found again at each look, and the
   * notice's own place is worked out from its pane's foot, its stylesheet
   * margin and its laid-out height, not from its box, which Material scales
   * as the notice comes in.
   *
   * It is placed as the notice and the dialog are first laid out and each
   * time either changes size, by one observer outside Angular, so before the
   * frame it is first painted in; and once more when it has opened, for a
   * page that draws no frames. A dialog that is opening is drawn at less than
   * its size, and nothing changes size as it reaches it, so the row is read
   * where it stands once the dialog has opened (settledBox), whether or not
   * the opening moves. Each look takes the lift and the room off, reads where
   * the notice and the row stand without them, and writes them again, in one
   * task; so it runs with the transitions of the boxes it writes on off
   * (withoutTransitions), or under reduced motion it would read the lift it
   * had just taken off, find the notice clear and leave it on the row. The
   * notice goes back to its own place as the dialog starts to close, and stops
   * being watched as it leaves or the app goes.
   *
   * A dialog can close over another still open, as a confirmation does over
   * the form that asked it. The notice is then placed for that one, the
   * topmost left open that is not one of `closing`, at once and from then
   * on: back in its own place it stood over the form's row.
   *
   * A notice `under` the dialog, one already up as the dialog opened, is
   * brought over it first (raise), as soon as the dialog has an action row
   * and a `mat-dialog-content`: lifted where it was, it would stand hidden
   * behind the dialog. Under a dialog with no action row it stays, since it
   * would cover that dialog's end with nothing to stand clear of; and under
   * one with a row and no `mat-dialog-content`, which has no box to give the
   * room below. A notice raised over such a dialog is lifted all the same,
   * since in its own place it would cover the row.
   *
   * A lifted notice covers the end of the dialog's content, and an Undo's,
   * whose window stands still under a dialog, does for as long as the dialog
   * is open. So the content box is given room at its end, the notice's height
   * and its gap on either side, while the notice is lifted (giveRoom). The
   * dialog grows by it toward its panel's cap, and past that its content
   * scrolls; the notice's place is read again once it has grown. Whether the
   * notice needs lifting is read without the room, so the room never keeps
   * itself. A control in the content that holds focus as the notice comes to
   * be lifted over it is scrolled clear (keepClear).
   *
   * The size observer would hear the dialog grow under its own hand in the
   * round it is called in, which the browser reports as an error on the
   * window. It lets go of a dialog it has just resized, and looks at it again
   * in the next frame.
   */
  private standClearOfActions(
    ref: MatSnackBarRef<unknown>,
    { closing = [], under = false }: { closing?: MatDialogRef<unknown>[]; under?: boolean } = {}
  ): void {
    if (this.standing === ref) this.unwatch = null;
    const dialog = topOpenDialog(this.dialogs, closing);
    const surface = dialog ? this.document.getElementById(dialog.id) : null;
    if (!dialog || !surface) {
      if (this.standing === ref) this.giveRoom(null, 0);
      return;
    }
    const element: HTMLElement = ref.containerInstance._elementRef.nativeElement;
    let watched = true;
    let buried = under;
    const laidOut = (selector: string): HTMLElement | undefined =>
      Array.from(surface.querySelectorAll<HTMLElement>(selector)).filter(box => box.offsetHeight > 0).pop();
    const lift = (row: HTMLElement, content: HTMLElement | undefined): boolean => {
      const pane = element.parentElement;
      if (!pane) return false;
      const actions = settledBox(row);
      const box = element.getBoundingClientRect();
      const foot = pane.getBoundingClientRect().bottom;
      const bottom = foot - parseFloat(getComputedStyle(element).marginBottom);
      if (
        bottom + NOTICE_CLEARANCE_PX <= actions.top ||
        bottom - element.offsetHeight >= actions.bottom ||
        box.right <= actions.left ||
        box.left >= actions.right
      ) {
        return false;
      }
      if (content && this.standing === ref) {
        this.giveRoom(content, element.offsetHeight + 2 * NOTICE_CLEARANCE_PX);
      }
      element.style.marginBottom = `${foot - settledBox(row).top + NOTICE_CLEARANCE_PX}px`;
      element.classList.add(CLEAR_OF_ACTIONS);
      return true;
    };
    const clearFocus = (): void => {
      const active = this.document.activeElement;
      if (this.roomed?.contains(active)) this.keepClear(element, active);
    };
    const look = (): void => {
      const wasLifted = element.classList.contains(CLEAR_OF_ACTIONS);
      const at = this.roomed?.scrollTop ?? 0;
      const held = this.roomed;
      element.classList.remove(CLEAR_OF_ACTIONS);
      element.style.removeProperty('margin-bottom');
      if (this.standing === ref) this.giveRoom(null, 0);
      const row = laidOut('.mat-mdc-dialog-actions');
      const content = laidOut('.mat-mdc-dialog-content');
      if (!watched || !row || element.offsetHeight === 0 || (buried && !content)) return;
      if (buried && element.parentElement) this.raise(element.parentElement);
      buried = false;
      const lifted = lift(row, content);
      if (held) held.scrollTop = at;
      if (lifted && !wasLifted) clearFocus();
    };
    const place = (): void => {
      const contents = surface.querySelectorAll<HTMLElement>('.mat-mdc-dialog-content');
      withoutTransitions([element, ...contents, ...(this.roomed ? [this.roomed] : [])], look);
    };
    const resized = (): void => {
      const before = surface.offsetHeight;
      place();
      if (surface.offsetHeight === before) return;
      sizing.unobserve(surface);
      requestAnimationFrame(() => {
        if (watched) sizing.observe(surface);
      });
    };
    const sizing = this.zone.runOutsideAngular(() => new ResizeObserver(resized));
    sizing.observe(element);
    sizing.observe(surface);
    const end = (): void => {
      if (!watched) return;
      watched = false;
      this.ends.delete(end);
      sizing.disconnect();
      letFocusGo();
      place();
    };
    this.ends.add(end);
    if (this.standing === ref) this.unwatch = end;
    const letFocusGo = this.keepFocusIn(surface, element);
    ref.afterOpened().subscribe(() => {
      if (!watched) return;
      place();
      clearFocus();
    });
    dialog.beforeClosed().subscribe(() => {
      if (!watched) return;
      end();
      this.standClearOfActions(ref, { closing: [...closing, dialog], under: buried });
    });
    ref.afterDismissed().subscribe(end);
    if (closing.length > 0 || under) place();
  }

  /**
   * Places a notice just raised over the dialog open now, and has every
   * dialog that opens later look at it (bringOver), once that dialog has
   * rendered: MatDialog reports it open before its element carries the id it
   * is found by, and the render comes before its first paint. The first
   * notice of a session starts that listening, so a dialog opened just ahead
   * of it, in the same task, was reported to nobody and has yet to render:
   * the notice looks again once the next render has settled.
   */
  private keepOverDialogs(ref: MatSnackBarRef<unknown>): void {
    this.standing = ref;
    const lookAgain = (): void => {
      afterNextRender(() => this.bringOver(), { injector: this.injector });
    };
    if (!this.opening) {
      this.opening = this.dialogs.afterOpened.subscribe(lookAgain);
      const dialog = topOpenDialog(this.dialogs);
      if (dialog && !this.document.getElementById(dialog.id)) lookAgain();
    }
    this.standClearOfActions(ref);
  }

  /**
   * Gives focus back to `surface`, the dialog a notice stands over, when the
   * notice's button is pressed there, Undo, View or Close. A mouse press puts
   * focus on the button, which leaves with the notice, and dropped to the
   * document it would be behind the dialog, where a page's own hand-off could
   * take it to a control the dialog hides (`aria-hidden`). It goes to the
   * control in the dialog that held it as the press began, or, with no
   * pointer, as a screen reader moves it, as focus came to the button, and
   * the dialog is not scrolled; to the dialog's first tabbable control where
   * that one has gone, or none held it; and to the dialog itself where it
   * holds none.
   * Focus a press left in the dialog, as a tap can, stays. The click is heard
   * on its way down, ahead of every handler the notice's caller gave it, so a
   * page finds focus in the dialog and a dialog the press opens takes it from
   * there. It answers what stops it, for when the dialog starts to close.
   */
  private keepFocusIn(surface: HTMLElement, notice: HTMLElement): () => void {
    const doc = this.document;
    let before: Element | null = null;
    const onPress = (): void => {
      if (!notice.contains(doc.activeElement)) before = doc.activeElement;
    };
    const onFocus = (event: FocusEvent): void => {
      const from = event.relatedTarget as Element | null;
      if (from && !notice.contains(from)) before = from;
    };
    const onClick = (event: Event): void => {
      if (!(event.target as Element).closest('button') || surface.contains(doc.activeElement)) return;
      if (before instanceof HTMLElement && surface.contains(before)) before.focus({ preventScroll: true });
      if (surface.contains(doc.activeElement)) return;
      const trap = this.traps.create(surface, true);
      if (!trap.focusFirstTabbableElement()) surface.focus();
      trap.destroy();
    };
    this.zone.runOutsideAngular(() => {
      notice.addEventListener('pointerdown', onPress, true);
      notice.addEventListener('focusin', onFocus);
      notice.addEventListener('click', onClick, true);
    });
    return () => {
      notice.removeEventListener('pointerdown', onPress, true);
      notice.removeEventListener('focusin', onFocus);
      notice.removeEventListener('click', onClick, true);
    };
  }

  /**
   * Looks again at the notice raised last as a dialog opens over it: it stops
   * following the dialog it stood over, if any, and stands clear of the one
   * now topmost. One gone, or on its way out, is left alone.
   */
  private bringOver(): void {
    const ref = this.standing;
    const element: HTMLElement | undefined = ref?.containerInstance._elementRef.nativeElement;
    if (!ref || !element?.isConnected || element.hasAttribute('mat-exit')) return;
    this.unwatch?.();
    this.standClearOfActions(ref, { under: true });
  }

  /**
   * Stacks the notice's overlay over every other. The CDK draws an overlay as
   * a popover, stacked by the order they were shown in, so it is hidden and
   * shown again in one task: nothing is painted between, its entrance does
   * not play again and focus inside it stays. Where the browser has no
   * popover the CDK stacks by the document's order, and the overlay goes last.
   */
  private raise(pane: HTMLElement): void {
    const host = pane.parentElement;
    if (!host) return;
    if (host.hasAttribute('popover')) {
      host.hidePopover();
      host.showPopover();
    } else {
      host.parentElement?.append(host);
    }
  }

  /**
   * Gives `content` `room` px more padding at the end of its scroll while a
   * notice stands over it, and as much `scroll-padding-bottom`, by which the
   * browser scrolls a control that takes focus, or the line being typed on,
   * clear of the notice. The padding is written with priority, since a form's
   * own stylesheet may pad its content with `!important`, over Material's, and
   * it is added to what that sheet gives. What the last call gave goes first,
   * from whichever box holds it, so null gives none.
   */
  private giveRoom(content: HTMLElement | null, room: number): void {
    this.roomed?.style.removeProperty('padding-bottom');
    this.roomed?.style.removeProperty('scroll-padding-bottom');
    this.roomed = content;
    if (!content) return;
    const own = parseFloat(getComputedStyle(content).paddingBottom);
    content.style.setProperty('padding-bottom', `${own + room}px`, 'important');
    content.style.scrollPaddingBottom = `${room}px`;
  }

  private show(message: string, tone: NotificationTone, options?: NotificationOptions): void {
    if (!message) return;
    const ref = this.snackBar.open(message, this.translation.t('common.close'), {
      duration: options?.durationMs ?? NOTIFICATION_DURATION_MS[tone],
      panelClass: `snackbar-${tone}`,
    });
    this.keepOverDialogs(ref);
    this.announcer.announce(message, tone === 'error' ? 'assertive' : 'polite');
  }
}
