import { Component, EnvironmentInjector, NgZone, createEnvironmentInjector, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { ActionNotice, NotificationService } from './notification.service';
import { AnnouncerService } from './announcer.service';
import { TranslationService } from './translation.service';
import { afterTwoFrames, provideNoMotion, styleRules } from './testing';

describe('NotificationService', () => {
  let service: NotificationService;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let announcer: jasmine.SpyObj<AnnouncerService>;

  beforeEach(() => {
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => `t:${key}`);

    TestBed.configureTestingModule({
      providers: [
        NotificationService,
        { provide: MatSnackBar, useValue: snackBar },
        { provide: AnnouncerService, useValue: announcer },
        { provide: TranslationService, useValue: translation },
      ],
    });
    service = TestBed.inject(NotificationService);
  });

  it('opens a success snackbar with the Close action and announces politely', () => {
    service.success('Saved');

    expect(snackBar.open).toHaveBeenCalledWith('Saved', 't:common.close', {
      duration: 3000,
      panelClass: 'snackbar-success',
    });
    expect(announcer.announce).toHaveBeenCalledWith('Saved', 'polite');
  });

  it('gives errors a longer duration and an assertive announcement', () => {
    service.error('Failed');

    expect(snackBar.open).toHaveBeenCalledWith('Failed', 't:common.close', {
      duration: 5000,
      panelClass: 'snackbar-error',
    });
    expect(announcer.announce).toHaveBeenCalledWith('Failed', 'assertive');
  });

  it('treats info like success but with its own panel class', () => {
    service.info('Heads up');

    expect(snackBar.open).toHaveBeenCalledWith('Heads up', 't:common.close', {
      duration: 3000,
      panelClass: 'snackbar-info',
    });
    expect(announcer.announce).toHaveBeenCalledWith('Heads up', 'polite');
  });

  it('keeps the snackbar up for the duration a caller asks for, in every tone', () => {
    service.success('Saved. 2 photos were skipped', { durationMs: 5000 });
    service.info('Saved. 1 photo failed', { durationMs: 7000 });
    service.error('1 of 3 failed. 1 set aside', { durationMs: 9000 });

    expect(snackBar.open.calls.allArgs().map(([, , config]) => config?.duration)).toEqual([5000, 7000, 9000]);
  });

  it('falls back to the tone\'s own duration when a caller names none', () => {
    service.success('Saved', {});
    service.error('Failed', {});

    expect(snackBar.open.calls.allArgs().map(([, , config]) => config?.duration)).toEqual([3000, 5000]);
  });

  it('does nothing for an empty message', () => {
    service.success('');
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(announcer.announce).not.toHaveBeenCalled();
  });
});

@Component({ selector: 'app-notice-host', template: '<p>host</p>' })
class NoticeHostComponent {}

describe('NotificationService: a notice with an action', () => {
  let service: NotificationService;
  let snackBar: MatSnackBar;
  let open: jasmine.Spy;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let fixture: ComponentFixture<NoticeHostComponent>;

  beforeEach(() => {
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => `t:${key}`);

    TestBed.configureTestingModule({
      providers: [
        provideNoMotion(),
        { provide: AnnouncerService, useValue: announcer },
        { provide: TranslationService, useValue: translation },
      ],
    });
    service = TestBed.inject(NotificationService);
    snackBar = TestBed.inject(MatSnackBar);
    open = spyOn(snackBar, 'open').and.callThrough();
    fixture = TestBed.createComponent(NoticeHostComponent);
  });

  afterEach(async () => {
    snackBar.dismiss();
    await shown();
  });

  async function shown(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const containers = (): HTMLElement[] =>
    Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-snack-bar-container'));

  const actionButton = (container: HTMLElement): HTMLButtonElement =>
    container.querySelector<HTMLButtonElement>('button')!;

  /** Whether the body carries the mark a notice with an action puts on it. */
  const marked = (): boolean => document.body.classList.contains('action-notice-shown');

  /** The pages a case built, taken off the document after it. */
  const pages: HTMLElement[] = [];

  afterEach(() => {
    for (const page of pages.splice(0)) page.remove();
  });

  /**
   * A page that scrolls in its own box pinned over the whole window, as the
   * shell's main container does, with a full-width 40px control whose top
   * edge stands `top` px down the window and a window's height of page below
   * it to scroll. Built in `into` (the body unless a case names an overlay),
   * and with `sideways` the control stands in a box of its own that scrolls
   * only sideways, as the desktop list's rows do.
   */
  function pageWithControlAt(
    top: number,
    { into = document.body, sideways = false }: { into?: HTMLElement; sideways?: boolean } = {}
  ): { scroller: HTMLElement; control: HTMLButtonElement; box: HTMLElement | null } {
    const scroller = document.createElement('div');
    scroller.style.cssText = 'position: fixed; inset: 0; overflow-y: auto;';
    const above = document.createElement('div');
    above.style.height = `${top}px`;
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = 'Coffee';
    control.style.cssText = 'display: block; width: 100%; height: 40px; margin: 0;';
    const below = document.createElement('div');
    below.style.height = `${window.innerHeight}px`;
    const box = sideways ? document.createElement('div') : null;
    if (box) {
      box.style.cssText = 'overflow-x: auto;';
      box.append(control);
    }
    scroller.append(above, box ?? control, below);
    into.append(scroller);
    pages.push(scroller);
    return { scroller, control, box };
  }

  /** The listeners of `type` a spy on the document saw, in the capture phase. */
  const capturesOf = (spy: jasmine.Spy, type: string): unknown[] =>
    spy.calls
      .allArgs()
      .filter(([seen, , options]) => seen === type && options === true)
      .map(([, listener]) => listener);

  /** The focusin listeners a spy on the document saw, in the capture phase. */
  const focusinCaptures = (spy: jasmine.Spy): unknown[] => capturesOf(spy, 'focusin');

  /** How far the notice's top edge stands below the control's bottom edge. */
  const gapAbove = (notice: HTMLElement, control: HTMLElement): number =>
    notice.getBoundingClientRect().top - control.getBoundingClientRect().bottom;

  /** Lets every task queued so far run, as the browser does before the next input event. */
  const nextTask = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

  /** A box carrying the shell's phone page classes, which the room's rule reads, taken off after the case. */
  function phonePage(): HTMLElement {
    const page = document.createElement('div');
    page.className = 'main-container with-bottom-nav';
    document.body.append(page);
    pages.push(page);
    return page;
  }

  /** A message long enough to run the notice to three lines or more. */
  const LONG_MESSAGE = `Deleted ${'Weekly groceries and household supplies from the market '.repeat(5)}`;

  it('opens with its own action and no Material duration, and stays until it is taken down', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();

    const [message, action, config] = open.calls.mostRecent().args;
    expect(message).toBe('Deleted Coffee');
    expect(action).toBe('Undo');
    expect(config.duration).toBeUndefined();
    expect(config.panelClass).toBe('snackbar-info');
    expect(containers().length).toBe(1);
    expect(actionButton(containers()[0]).textContent?.trim()).toBe('Undo');
  });

  it('is announced once, through the queue, with the snack bar\'s own live region quiet', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();

    expect(announcer.announce).toHaveBeenCalledOnceWith('Deleted Coffee', 'polite');
    expect(open.calls.mostRecent().args[2].politeness).toBe('off');
    expect(containers()[0].querySelector('[aria-live]')?.getAttribute('aria-live')).toBe('off');
  });

  it('is heard as the announcement its caller gives in place of the message, still once', async () => {
    service.withAction('Deleted Coffee', 'Undo', {
      announcement: 'Deleted Coffee. Undo is available for a few seconds.',
    });
    await shown();

    expect(announcer.announce).toHaveBeenCalledOnceWith(
      'Deleted Coffee. Undo is available for a few seconds.',
      'polite'
    );
    expect(open.calls.mostRecent().args[0]).withContext('the notice still shows the message').toBe('Deleted Coffee');
  });

  it('hands its action to onAction and reports the dismissal as by its action', async () => {
    const notice = service.withAction('Deleted Coffee', 'Undo');
    const pressed = jasmine.createSpy('onAction');
    const left = jasmine.createSpy('afterDismissed');
    notice.onAction(pressed);
    notice.afterDismissed(left);
    await shown();

    actionButton(containers()[0]).click();
    expect(pressed).toHaveBeenCalledTimes(1);
    await shown();

    expect(left).toHaveBeenCalledOnceWith(true);
    expect(containers().length).toBe(0);
  });

  it('takes itself down on dismiss(), reporting a dismissal not by its action, and asks Material only once', async () => {
    const notice = service.withAction('Deleted Coffee', 'Undo');
    const ref = open.calls.mostRecent().returnValue as MatSnackBarRef<TextOnlySnackBar>;
    const takenDown = spyOn(ref, 'dismiss').and.callThrough();
    const left = jasmine.createSpy('afterDismissed');
    notice.afterDismissed(left);
    await shown();

    notice.dismiss();
    notice.dismiss();
    await shown();

    expect(takenDown).withContext('the second dismiss(), on a notice already going').toHaveBeenCalledTimes(1);
    expect(left).toHaveBeenCalledOnceWith(false);
    expect(containers().length).toBe(0);
  });

  it('reports the pointer or focus on it as held, once per change', async () => {
    const notice = service.withAction('Deleted Coffee', 'Undo');
    const held = jasmine.createSpy('onHold');
    notice.onHold(held);
    await shown();
    const container = containers()[0];
    const button = actionButton(container);

    container.dispatchEvent(new PointerEvent('pointerenter'));
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    container.dispatchEvent(new PointerEvent('pointerleave'));
    expect(held.calls.allArgs()).withContext('focus still holds it').toEqual([[true]]);

    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: container }));
    expect(held.calls.allArgs()).toEqual([[true]]);

    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(held.calls.allArgs()).toEqual([[true], [false]]);
  });

  describe('given a length to stay', () => {
    /** The lengths of the timers started under the mock clock, in the order they were started. */
    let clocks: number[];
    let mockTimeout: typeof setTimeout;

    beforeEach(() => {
      jasmine.clock().install();
      clocks = [];
      mockTimeout = window.setTimeout;
      window.setTimeout = ((handler: TimerHandler, length?: number, ...rest: unknown[]) => {
        clocks.push(length ?? 0);
        return mockTimeout(handler, length, ...rest);
      }) as typeof setTimeout;
    });
    afterEach(() => {
      window.setTimeout = mockTimeout;
      jasmine.clock().uninstall();
    });

    /** How many clocks of the notice's own length, LENGTH, have been started. */
    const LENGTH = 3210;
    const started = (): number => clocks.filter(length => length === LENGTH).length;

    /** The element of the notice opened last, which stands in the page from the call. */
    const opening = (): HTMLElement =>
      (open.calls.mostRecent().returnValue as MatSnackBarRef<TextOnlySnackBar>).containerInstance._elementRef
        .nativeElement;

    /** Has `element` answer `:hover` as one under a resting pointer does, or as one clear of it. */
    function resting(element: HTMLElement, under: boolean): jasmine.Spy {
      const matches = element.matches.bind(element);
      const answer = (selectors: string): boolean => (selectors === ':hover' ? under : matches(selectors));
      return spyOn(element, 'matches').and.callFake(answer as typeof element.matches);
    }

    /** Has the device answer `(hover: hover)` as one with a hovering pointer does, or as a phone does. */
    function hovering(can: boolean): jasmine.Spy {
      const matchMedia = window.matchMedia.bind(window);
      return spyOn(window, 'matchMedia').and.callFake((query: string) =>
        query === '(hover: hover)' ? ({ matches: can } as MediaQueryList) : matchMedia(query)
      );
    }

    /** Whether the notice has been taken down: Material told to dismiss it, read through its handle. */
    function watched(notice: ActionNotice): jasmine.Spy {
      const left = jasmine.createSpy('afterDismissed');
      notice.afterDismissed(left);
      return spyOn(open.calls.mostRecent().returnValue as MatSnackBarRef<TextOnlySnackBar>, 'dismiss').and.callThrough();
    }

    it('still gives Material no duration, and takes itself down once that long has passed', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: 3000 }));
      await shown();

      expect(open.calls.mostRecent().args[2].duration).toBeUndefined();
      jasmine.clock().tick(2999);
      expect(takenDown).not.toHaveBeenCalled();

      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('stays while the pointer is over it or focus is in it, and for its whole length again once let go', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: 3000 }));
      await shown();
      const container = containers()[0];
      const button = actionButton(container);

      jasmine.clock().tick(2000);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      jasmine.clock().tick(60_000);
      expect(takenDown).withContext('hovered').not.toHaveBeenCalled();

      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerleave'));
      jasmine.clock().tick(60_000);
      expect(takenDown).withContext('focused').not.toHaveBeenCalled();

      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
      jasmine.clock().tick(2999);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('asks Material nothing more once its action, its handle or a notice in its place has taken it down', async () => {
      const pressed = service.withAction('Added Coffee', 'View', { durationMs: 3000 });
      const first = watched(pressed);
      await shown();
      actionButton(containers()[0]).click();
      const byAction = first.calls.count();
      jasmine.clock().tick(3000);
      expect(first.calls.count()).withContext('after its action').toBe(byAction);

      const handled = service.withAction('Added Tea', 'View', { durationMs: 3000 });
      const second = watched(handled);
      await shown();
      handled.dismiss();
      jasmine.clock().tick(3000);
      expect(second).withContext('after dismiss()').toHaveBeenCalledTimes(1);
    });

    it('with no length given stays until it is taken down, hours on', () => {
      const takenDown = watched(service.withAction('Deleted Coffee', 'Undo'));

      jasmine.clock().tick(3 * 60 * 60 * 1000);

      expect(takenDown).not.toHaveBeenCalled();
    });

    it('counts its length from the moment it has opened, not from the call', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: LENGTH }));

      jasmine.clock().tick(2000);
      expect(started()).withContext('clocks started before it has opened').toBe(0);
      await shown();
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('a moment short of its length since it opened').not.toHaveBeenCalled();

      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened while another notice is up, stays its whole length counted from its own open', async () => {
      service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      await shown();
      jasmine.clock().tick(1000);

      const takenDown = watched(service.withAction('Added Tea', 'View', { durationMs: LENGTH }));
      jasmine.clock().tick(2000);
      expect(containers().length).withContext('the first notice, still on its way out').toBe(2);
      await shown();
      expect(containers().length).withContext('the first notice, gone').toBe(1);

      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('a moment short of its length since it opened').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer, stays until the pointer leaves it and for its whole length after', async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      const asked = resting(container, true);
      await shown();

      expect(asked.calls.allArgs().filter(([selectors]) => selectors === ':hover').length)
        .withContext('how often it asks whether the pointer rests on it')
        .toBe(1);
      expect(held.calls.allArgs()).toEqual([[true]]);
      jasmine.clock().tick(60_000);
      expect(takenDown).withContext('with the pointer resting on it').not.toHaveBeenCalled();

      container.dispatchEvent(new PointerEvent('pointerleave'));
      expect(held.calls.allArgs()).toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened clear of the pointer, is not held', async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      resting(opening(), false);
      await shown();

      expect(held).not.toHaveBeenCalled();
      jasmine.clock().tick(LENGTH);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('on a device with no hovering pointer never asks what it opened under, so a tap there cannot pin it', async () => {
      hovering(false);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const asked = resting(opening(), true);
      await shown();

      expect(asked).not.toHaveBeenCalledWith(':hover');
      expect(held).not.toHaveBeenCalled();
      jasmine.clock().tick(LENGTH);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('dismissed before it has opened, starts no clock', async () => {
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);

      notice.dismiss();
      await shown();
      jasmine.clock().tick(LENGTH);

      expect(started()).toBe(0);
      expect(takenDown).withContext('its own dismiss() alone').toHaveBeenCalledTimes(1);
      expect(containers().length).toBe(0);
    });

    it('replaced before it has opened, starts no clock', async () => {
      service.withAction('Added Coffee', 'View');
      await shown();
      const takenDown = watched(service.withAction('Added Tea', 'View', { durationMs: LENGTH }));

      service.info('Saved');
      await shown();
      jasmine.clock().tick(LENGTH);

      expect(started()).toBe(0);
      expect(takenDown).withContext('the notice in its place alone').toHaveBeenCalledTimes(1);
    });

    it('reported open by Material once it is on its way out, starts no clock', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: LENGTH }));
      const ref = open.calls.mostRecent().returnValue as MatSnackBarRef<TextOnlySnackBar>;

      snackBar.dismiss();
      expect(opening().hasAttribute('mat-exit')).withContext("Material's mark on a notice leaving").toBeTrue();
      ref.containerInstance._onEnter.next();
      jasmine.clock().tick(LENGTH);

      expect(started()).toBe(0);
      expect(takenDown).withContext("Material's own dismissal alone").toHaveBeenCalledTimes(1);
      await shown();
    });

    it('starts no clock for a pointer or focus that comes and goes before it has opened', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: LENGTH }));
      const container = opening();
      const button = actionButton(container);

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      container.dispatchEvent(new PointerEvent('pointerleave'));
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
      expect(started()).withContext('clocks started before it has opened').toBe(0);
      jasmine.clock().tick(2000);

      await shown();
      expect(started()).withContext('clocks started as it opened').toBe(1);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('a moment short of its length since it opened').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('still held as it opens, starts its clock only once it is let go', async () => {
      const takenDown = watched(service.withAction('Added Coffee', 'View', { durationMs: LENGTH }));
      const container = opening();

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      await shown();
      jasmine.clock().tick(60_000);
      expect(started()).withContext('clocks started while it is held').toBe(0);

      container.dispatchEvent(new PointerEvent('pointerleave'));
      jasmine.clock().tick(LENGTH);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('with no length given, opened under a resting pointer, is not held and starts no clock', async () => {
      hovering(true);
      const notice = service.withAction('Deleted Coffee', 'Undo');
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      resting(opening(), true);
      await shown();
      const before = clocks.length;

      opening().dispatchEvent(new PointerEvent('pointerenter'));
      opening().dispatchEvent(new PointerEvent('pointerleave'));
      jasmine.clock().tick(3 * 60 * 60 * 1000);

      expect(held.calls.allArgs()).withContext('held by the pointer coming over it alone').toEqual([[true], [false]]);
      expect(clocks.length).withContext('clocks started once it has opened').toBe(before);
      expect(takenDown).not.toHaveBeenCalled();
    });

    /**
     * The document's listeners that follow the pointer's moves while a notice
     * is held where it opened, as a spy on adding or removing them recorded
     * them. The listener for the pointer's first move since the notice was
     * raised, heard in the capture phase, is not one of them.
     */
    const moveListeners = (spy: jasmine.Spy): unknown[] =>
      spy.calls
        .allArgs()
        .filter(([type, , options]) => type === 'pointermove' && options !== true)
        .map(([, listener]) => listener);

    it('opened under a resting pointer that goes with no pointerleave, is let go by its next move and stays its whole length after', async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const asked = resting(opening(), true);
      await shown();
      jasmine.clock().tick(60_000);
      expect(held.calls.allArgs()).withContext('held as it opened').toEqual([[true]]);

      asked.and.returnValue(false);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));

      expect(held.calls.allArgs()).withContext('let go by the move').toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer, stays held while the pointer moves over it', async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const asked = resting(opening(), true);
      await shown();

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      jasmine.clock().tick(60_000);

      expect(asked.calls.allArgs().filter(([selectors]) => selectors === ':hover').length)
        .withContext('how often it asks whether the pointer rests on it: as it opens, and at each move')
        .toBe(3);
      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();
    });

    it('opened under a resting pointer, stops following the pointer once the pointer has left it', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      const asked = resting(container, true);
      await shown();
      expect(moveListeners(added).length).withContext('the listener it added as it opened held').toBe(1);

      container.dispatchEvent(new PointerEvent('pointerleave'));

      expect(moveListeners(removed)).withContext('the listeners taken off').toEqual(moveListeners(added));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      asked.and.returnValue(false);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      expect(held.calls.allArgs()).withContext('held again by the pointer coming over it').toEqual([[true], [false], [true]]);
    });

    it('opened under a resting pointer, stops following the pointer once it is taken down', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const asked = resting(opening(), true);
      await shown();
      expect(moveListeners(added).length).withContext('the listener it added as it opened held').toBe(1);

      notice.dismiss();
      await shown();

      expect(moveListeners(removed)).withContext('the listeners taken off').toEqual(moveListeners(added));
      asked.and.returnValue(false);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      expect(held.calls.allArgs()).withContext('never let go by a move after it has gone').toEqual([[true]]);
    });

    it('opened clear of the pointer, never follows the pointer', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      hovering(true);
      service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      resting(opening(), false);
      await shown();

      expect(moveListeners(added)).toEqual([]);
    });

    /** A notice with a length to stay, opened under a resting pointer that never moves off it. */
    async function openedUnderRestingPointer(): Promise<{
      notice: ActionNotice;
      takenDown: jasmine.Spy;
      held: jasmine.Spy;
      container: HTMLElement;
      asked: jasmine.Spy;
    }> {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      const asked = resting(container, true);
      await shown();
      return { notice, takenDown, held, container, asked };
    }

    /** A control of the page, outside the notice, taken off after the case. */
    function controlElsewhere(): HTMLButtonElement {
      const control = document.createElement('button');
      control.type = 'button';
      document.body.append(control);
      pages.push(control);
      return control;
    }

    const press = (): PointerEvent => new PointerEvent('pointerdown', { bubbles: true });
    const key = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', { bubbles: true, ...init });

    /**
     * The document's listeners that follow a hold taken as a notice opened and
     * let it go, as a spy on adding or removing them recorded them: the
     * pointer's moves, and a press or a key heard in the capture phase. The
     * listener for the pointer's first move since the notice was raised, heard
     * in the capture phase too, is not one of them.
     */
    const releaseListeners = (spy: jasmine.Spy): unknown[][] =>
      spy.calls
        .allArgs()
        .filter(([type, , options]) =>
          type === 'pointermove' ? options !== true : (type === 'pointerdown' || type === 'keydown') && options === true
        )
        .map(([type, listener]) => [type, listener]);

    it('opened under a resting pointer, is let go by a press elsewhere and stays its whole length after', async () => {
      const { takenDown, held, asked } = await openedUnderRestingPointer();
      jasmine.clock().tick(60_000);
      expect(takenDown).withContext('with the pointer resting on it').not.toHaveBeenCalled();

      controlElsewhere().dispatchEvent(press());

      expect(held.calls.allArgs()).withContext('let go by the press').toEqual([[true], [false]]);
      expect(asked.calls.allArgs().filter(([selectors]) => selectors === ':hover').length)
        .withContext('how often it asks whether the pointer rests on it: as it opens, and never for a press')
        .toBe(1);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer, is kept by a press on it', async () => {
      const { takenDown, held, container } = await openedUnderRestingPointer();

      actionButton(container).dispatchEvent(press());
      container.dispatchEvent(press());
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();

      controlElsewhere().dispatchEvent(press());
      expect(held.calls.allArgs()).withContext('still listening, let go by the next press elsewhere').toEqual([[true], [false]]);
    });

    it('opened under a resting pointer, is let go by a key and stays its whole length after', async () => {
      const { takenDown, held } = await openedUnderRestingPointer();
      jasmine.clock().tick(60_000);

      controlElsewhere().dispatchEvent(key({ key: 'a' }));

      expect(held.calls.allArgs()).withContext('let go by the key').toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer, is kept through the repeats of a key held down, as the Enter that saved the form is', async () => {
      const { takenDown, held } = await openedUnderRestingPointer();
      const control = controlElsewhere();

      control.dispatchEvent(key({ key: 'Enter', repeat: true }));
      control.dispatchEvent(key({ key: 'Enter', repeat: true }));
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();

      control.dispatchEvent(key({ key: 'Enter' }));
      expect(held.calls.allArgs()).withContext('still listening, let go by the next key pressed afresh').toEqual([[true], [false]]);
    });

    for (const modifier of ['Shift', 'Control', 'Alt', 'Meta']) {
      it(`opened under a resting pointer, is kept through ${modifier} pressed alone`, async () => {
        const { takenDown, held } = await openedUnderRestingPointer();
        const control = controlElsewhere();

        control.dispatchEvent(key({ key: modifier }));
        jasmine.clock().tick(60_000);

        expect(held.calls.allArgs()).toEqual([[true]]);
        expect(started()).withContext('clocks started while it is held').toBe(0);
        expect(takenDown).not.toHaveBeenCalled();

        control.dispatchEvent(key({ key: 'a', shiftKey: true, ctrlKey: true, altKey: true, metaKey: true }));
        expect(held.calls.allArgs()).withContext('let go by a key pressed with it').toEqual([[true], [false]]);
      });
    }

    const swallowed: [string, () => Event][] = [
      ['press', press],
      ['key', () => key({ key: 'a' })],
    ];
    for (const [what, event] of swallowed) {
      it(`opened under a resting pointer, is let go by a ${what} on a control that stops it from travelling on`, async () => {
        const { takenDown, held } = await openedUnderRestingPointer();
        const control = controlElsewhere();
        const reached = jasmine.createSpy('the document, as the event bubbles');
        const type = event().type;
        control.addEventListener(type, stopped => stopped.stopPropagation());
        document.addEventListener(type, reached);

        control.dispatchEvent(event());
        document.removeEventListener(type, reached);

        expect(reached).withContext('the event, bubbling up to the document').not.toHaveBeenCalled();
        expect(held.calls.allArgs()).toEqual([[true], [false]]);
        jasmine.clock().tick(LENGTH);
        expect(takenDown).toHaveBeenCalledTimes(1);
      });
    }

    it('held by the pointer coming over it, is let go by no press elsewhere and no key', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      const { takenDown, held, container } = await openedUnderRestingPointer();
      const control = controlElsewhere();

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      expect(releaseListeners(removed)).withContext('the listeners taken off as the pointer came over it').toEqual(releaseListeners(added));
      control.dispatchEvent(press());
      control.dispatchEvent(key({ key: 'a' }));
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();
    });

    it('opened clear of the pointer and then held by the pointer coming over it, is let go by no press elsewhere and no key', async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      resting(opening(), false);
      await shown();
      const control = controlElsewhere();

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      opening().dispatchEvent(new PointerEvent('pointerenter'));
      control.dispatchEvent(press());
      control.dispatchEvent(key({ key: 'a' }));
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(takenDown).not.toHaveBeenCalled();
    });

    it('opened under a resting pointer, let go by the Tab that moves focus onto its action, is held by the focus and stays its whole length once focus has left', async () => {
      const { takenDown, held, container } = await openedUnderRestingPointer();
      const control = controlElsewhere();
      const button = actionButton(container);

      control.dispatchEvent(key({ key: 'Tab' }));
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: control }));
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).withContext('let go by the key, held again by the focus').toEqual([[true], [false], [true]]);
      expect(takenDown).withContext('with focus on its action').not.toHaveBeenCalled();

      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: control }));
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer with focus on its action, stays held by the focus through a key pressed there, and goes by its clock once focus has left', async () => {
      const { takenDown, held, container } = await openedUnderRestingPointer();
      const button = actionButton(container);
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      button.dispatchEvent(key({ key: 'ArrowDown' }));
      jasmine.clock().tick(60_000);

      expect(held.calls.allArgs()).withContext('never let go while focus is on it').toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();

      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
      expect(held.calls.allArgs()).withContext('the pointer resting on it holds it no longer').toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('opened under a resting pointer, listens for the move, the press and the key that let it go outside Angular', async () => {
      const zone = TestBed.inject(NgZone);
      const addedInAngular = new Map<unknown, boolean>();
      const add = document.addEventListener.bind(document);
      const added = spyOn(document, 'addEventListener').and.callFake(((
        type: string,
        listener: EventListener,
        options?: boolean | AddEventListenerOptions
      ) => {
        addedInAngular.set(listener, NgZone.isInAngularZone());
        add(type, listener, options);
      }) as typeof document.addEventListener);
      hovering(true);
      const container = zone.run(() => {
        service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
        return opening();
      });
      resting(container, true);
      await zone.run(() => shown());

      expect(releaseListeners(added).map(([type, listener]) => [type, addedInAngular.get(listener)]))
        .withContext('each listener, and whether it was added inside Angular')
        .toEqual([
          ['pointermove', false],
          ['pointerdown', false],
          ['keydown', false],
        ]);
    });

    const lettingGo: [string, (notice: ActionNotice) => void][] = [
      ['a press elsewhere has let it go', () => controlElsewhere().dispatchEvent(press())],
      ['a key has let it go', () => controlElsewhere().dispatchEvent(key({ key: 'a' }))],
      ['it is taken down', notice => notice.dismiss()],
      ['a notice has opened in its place', () => service.info('Saved')],
    ];
    for (const [ending, end] of lettingGo) {
      it(`opened under a resting pointer, stops listening for the move, the press and the key once ${ending}`, async () => {
        const added = spyOn(document, 'addEventListener').and.callThrough();
        const removed = spyOn(document, 'removeEventListener').and.callThrough();
        const { notice, held } = await openedUnderRestingPointer();
        expect(releaseListeners(added).map(([type]) => type))
          .withContext('the listeners it added as it opened held')
          .toEqual(['pointermove', 'pointerdown', 'keydown']);

        end(notice);
        await shown();

        expect(releaseListeners(removed)).withContext('the listeners taken off').toEqual(releaseListeners(added));
        const before = held.calls.count();
        controlElsewhere().dispatchEvent(press());
        controlElsewhere().dispatchEvent(key({ key: 'a' }));
        expect(held.calls.count()).withContext('nothing heard after').toBe(before);
      });
    }

    it('on a device with no hovering pointer, listens for no move, no press and no key', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      hovering(false);
      service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      resting(opening(), true);
      await shown();

      expect(releaseListeners(added)).toEqual([]);
      expect(added.calls.allArgs().filter(([type]) => type === 'pointermove'))
        .withContext('listeners for a move of any kind')
        .toEqual([]);
    });

    it("opened clear of the pointer, listens for no press and no key, and for no move but the pointer's first", async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      hovering(true);
      service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      resting(opening(), false);
      await shown();

      expect(releaseListeners(added)).toEqual([]);
      expect(added.calls.allArgs().filter(([type]) => type === 'pointermove').map(([, , options]) => options))
        .withContext("the one move listener, the first move's, in the capture phase")
        .toEqual([true]);
    });

    /** The `pointerenter` a browser sends a notice that has come to lie under a pointer at rest: no move comes before it. */
    const browsersOwnEnter = (): PointerEvent => new PointerEvent('pointerenter');

    /** The document's listeners for the pointer's first move since a notice was raised, heard in the capture phase. */
    const firstMoveListeners = (spy: jasmine.Spy): unknown[] =>
      spy.calls
        .allArgs()
        .filter(([type, , options]) => type === 'pointermove' && options === true)
        .map(([, listener]) => listener);

    const lettingGoAtRest: [string, () => Event][] = [
      ['a key', () => key({ key: 'ArrowDown' })],
      ['a press elsewhere', press],
    ];
    for (const [what, event] of lettingGoAtRest) {
      it(`sent the browser's own pointerenter before it has opened, the pointer never having moved, is held as it opens, is let go by ${what} and stays its whole length after`, async () => {
        hovering(true);
        const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
        const takenDown = watched(notice);
        const held = jasmine.createSpy('onHold');
        notice.onHold(held);
        const container = opening();
        resting(container, true);
        container.dispatchEvent(browsersOwnEnter());
        await shown();
        jasmine.clock().tick(60_000);
        expect(held.calls.allArgs()).withContext('held as it opened').toEqual([[true]]);
        expect(takenDown).withContext('with the pointer resting on it').not.toHaveBeenCalled();

        controlElsewhere().dispatchEvent(event());

        expect(held.calls.allArgs()).withContext('let go').toEqual([[true], [false]]);
        jasmine.clock().tick(LENGTH - 1);
        expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
        jasmine.clock().tick(1);
        expect(takenDown).toHaveBeenCalledTimes(1);
      });

      it(`opened under a resting pointer and then sent the browser's own pointerenter, the pointer never having moved, is still let go by ${what} and stays its whole length after`, async () => {
        const { takenDown, held, container } = await openedUnderRestingPointer();
        jasmine.clock().tick(911);
        container.dispatchEvent(browsersOwnEnter());
        jasmine.clock().tick(60_000);
        expect(held.calls.allArgs()).withContext('held once, as it opened').toEqual([[true]]);
        expect(takenDown).withContext('with the pointer resting on it').not.toHaveBeenCalled();

        controlElsewhere().dispatchEvent(event());

        expect(held.calls.allArgs()).withContext('let go').toEqual([[true], [false]]);
        jasmine.clock().tick(LENGTH - 1);
        expect(takenDown).withContext('let go, a moment short of its length').not.toHaveBeenCalled();
        jasmine.clock().tick(1);
        expect(takenDown).toHaveBeenCalledTimes(1);
      });

      it(`opened under a resting pointer and let go by ${what}, is not held again by the browser's own pointerenter coming after, the pointer still not having moved, and leaves on its clock`, async () => {
        const { takenDown, held, container } = await openedUnderRestingPointer();
        jasmine.clock().tick(13);
        controlElsewhere().dispatchEvent(event());
        expect(held.calls.allArgs()).withContext('let go').toEqual([[true], [false]]);

        jasmine.clock().tick(697);
        container.dispatchEvent(browsersOwnEnter());

        expect(held.calls.allArgs()).withContext('not held again').toEqual([[true], [false]]);
        jasmine.clock().tick(LENGTH - 697 - 1);
        expect(takenDown).withContext('a moment short of its length since it was let go').not.toHaveBeenCalled();
        jasmine.clock().tick(1);
        expect(takenDown).toHaveBeenCalledTimes(1);
      });
    }

    it("sent the browser's own pointerenter and let go by a key before it has opened, is not held again as it opens under the pointer still resting there", async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      resting(container, true);
      container.dispatchEvent(browsersOwnEnter());
      controlElsewhere().dispatchEvent(key({ key: 'ArrowDown' }));
      expect(held.calls.allArgs()).withContext('held and let go before it has opened').toEqual([[true], [false]]);

      await shown();

      expect(held.calls.allArgs()).withContext('not held again as it opens').toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH - 1);
      expect(takenDown).withContext('a moment short of its length since it opened').not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it("opened clear of the pointer by what :hover answers and then sent the browser's own pointerenter, the pointer never having moved, is held, is let go by a key and stays its whole length after", async () => {
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      resting(container, false);
      await shown();
      jasmine.clock().tick(911);

      container.dispatchEvent(browsersOwnEnter());
      jasmine.clock().tick(60_000);
      expect(held.calls.allArgs()).withContext('held by the pointer it came to lie under').toEqual([[true]]);
      expect(takenDown).withContext('with the pointer resting on it').not.toHaveBeenCalled();

      controlElsewhere().dispatchEvent(key({ key: 'ArrowDown' }));

      expect(held.calls.allArgs()).withContext('let go').toEqual([[true], [false]]);
      jasmine.clock().tick(LENGTH);
      expect(takenDown).toHaveBeenCalledTimes(1);
    });

    it('entered before it has opened by a pointer that has moved since it was raised, is let go by no press elsewhere and no key', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      hovering(true);
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const held = jasmine.createSpy('onHold');
      notice.onHold(held);
      const container = opening();
      resting(container, true);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
      container.dispatchEvent(new PointerEvent('pointerenter'));
      await shown();
      const control = controlElsewhere();

      control.dispatchEvent(press());
      control.dispatchEvent(key({ key: 'a' }));
      jasmine.clock().tick(60_000);

      expect(releaseListeners(added)).withContext('the listeners that would let it go').toEqual([]);
      expect(held.calls.allArgs()).toEqual([[true]]);
      expect(started()).withContext('clocks started while it is held').toBe(0);
      expect(takenDown).not.toHaveBeenCalled();
    });

    it("on a device with a hovering pointer, listens outside Angular for the pointer's first move from the moment it is raised, and no longer once the pointer has moved", async () => {
      const zone = TestBed.inject(NgZone);
      const addedInAngular = new Map<unknown, boolean>();
      const add = document.addEventListener.bind(document);
      const added = spyOn(document, 'addEventListener').and.callFake(((
        type: string,
        listener: EventListener,
        options?: boolean | AddEventListenerOptions
      ) => {
        addedInAngular.set(listener, NgZone.isInAngularZone());
        add(type, listener, options);
      }) as typeof document.addEventListener);
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      hovering(true);

      zone.run(() => service.withAction('Added Coffee', 'View', { durationMs: LENGTH }));

      expect(firstMoveListeners(added).map(listener => addedInAngular.get(listener)))
        .withContext('the listener added as it is raised, and whether it was added inside Angular')
        .toEqual([false]);
      expect(firstMoveListeners(removed)).withContext('taken off before the pointer has moved').toEqual([]);

      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));

      expect(firstMoveListeners(removed)).withContext('taken off at the first move').toEqual(firstMoveListeners(added));
      await zone.run(() => shown());
      expect(firstMoveListeners(added).length).withContext('added once, never again').toBe(1);
    });

    const goingBeforeAMove: [string, (notice: ActionNotice) => void][] = [
      ['it is taken down', notice => notice.dismiss()],
      ['a notice has opened in its place', () => service.info('Saved')],
    ];
    for (const [ending, end] of goingBeforeAMove) {
      it(`stops listening for the pointer's first move once ${ending}, the pointer never having moved`, async () => {
        const added = spyOn(document, 'addEventListener').and.callThrough();
        const removed = spyOn(document, 'removeEventListener').and.callThrough();
        hovering(true);
        const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
        resting(opening(), false);
        await shown();
        expect(firstMoveListeners(added).length).withContext('the listener it added as it was raised').toBe(1);
        expect(firstMoveListeners(removed)).withContext('still listening while it is up').toEqual([]);

        end(notice);
        await shown();

        expect(firstMoveListeners(removed)).withContext('the listener taken off').toEqual(firstMoveListeners(added));
      });
    }

    it('with no length given, listens for no first move of the pointer', async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      hovering(true);

      service.withAction('Deleted Coffee', 'Undo');
      await shown();

      expect(firstMoveListeners(added)).toEqual([]);
    });

    it('its action pressed before it has opened, starts no clock', async () => {
      const notice = service.withAction('Added Coffee', 'View', { durationMs: LENGTH });
      const takenDown = watched(notice);
      const ref = open.calls.mostRecent().returnValue as MatSnackBarRef<TextOnlySnackBar>;

      ref.dismissWithAction();
      ref.containerInstance._onEnter.next();
      await shown();
      jasmine.clock().tick(LENGTH);

      expect(started()).toBe(0);
      expect(takenDown).withContext("the action's own dismissal alone").toHaveBeenCalledTimes(1);
    });

    it('its service destroyed before it has opened, starts no clock', async () => {
      const injector = createEnvironmentInjector([NotificationService], TestBed.inject(EnvironmentInjector));
      const takenDown = watched(injector.get(NotificationService).withAction('Added Coffee', 'View', { durationMs: LENGTH }));

      injector.destroy();
      await shown();
      jasmine.clock().tick(LENGTH);

      expect(containers().length).withContext('the notice, still up').toBe(1);
      expect(started()).toBe(0);
      expect(takenDown).not.toHaveBeenCalled();
    });
  });

  it('runs the clock of a length to stay outside Angular, so a page waiting to be stable does not wait it out', async () => {
    service.withAction('Added Coffee', 'View', { durationMs: 60_000 });

    await shown();

    expect(containers().length).toBe(1);
  });

  it('binds every handler to its own notice', async () => {
    const first = service.withAction('Deleted Coffee', 'Undo');
    const firstPressed = jasmine.createSpy('first onAction');
    const firstLeft = jasmine.createSpy('first afterDismissed');
    const firstHeld = jasmine.createSpy('first onHold');
    first.onAction(firstPressed);
    first.afterDismissed(firstLeft);
    first.onHold(firstHeld);
    await shown();

    const second = service.withAction('Deleted Rent', 'Undo');
    const secondPressed = jasmine.createSpy('second onAction');
    const secondLeft = jasmine.createSpy('second afterDismissed');
    second.onAction(secondPressed);
    second.afterDismissed(secondLeft);
    await shown();

    expect(firstLeft).toHaveBeenCalledOnceWith(false);
    expect(containers().length).toBe(1);

    const container = containers()[0];
    container.dispatchEvent(new PointerEvent('pointerenter'));
    first.dismiss();
    await shown();
    expect(containers().length).withContext('an earlier handle cannot take a later notice down').toBe(1);

    actionButton(container).click();
    await shown();
    expect(secondPressed).toHaveBeenCalledTimes(1);
    expect(secondLeft).toHaveBeenCalledOnceWith(true);
    expect(firstPressed).not.toHaveBeenCalled();
    expect(firstLeft).toHaveBeenCalledTimes(1);
    expect(firstHeld).not.toHaveBeenCalled();
  });

  it('scrolls a control that takes focus under the notice clear of it', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const { control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);

    control.focus();

    expect(document.activeElement).withContext('the control, focused').toBe(control);
    expect(gapAbove(notice, control))
      .withContext("the notice's top edge, below the focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('scrolls a control focused less than 8px above the notice to 8px clear, so its focus indicator is not under it', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const top = notice.getBoundingClientRect().top;

    for (const gap of [1, 4, 7]) {
      const { scroller, control } = pageWithControlAt(top - 40 - gap);
      expect(gapAbove(notice, control)).withContext(`a control ${gap}px above the notice, before it is focused`).toBeCloseTo(gap, 0);

      control.focus();

      expect(document.activeElement).withContext(`the control ${gap}px above the notice, focused`).toBe(control);
      expect(scroller.scrollTop).withContext(`the page, for a control ${gap}px above the notice`).toBeGreaterThan(0);
      expect(gapAbove(notice, control))
        .withContext(`the notice's top edge, below the bottom edge of a control focused ${gap}px above it`)
        .toBeCloseTo(8, 0);
    }

    const { scroller, control } = pageWithControlAt(top - 48);
    control.focus();
    expect(scroller.scrollTop).withContext('the page, for a control 8px above the notice').toBe(0);
  });

  it('scrolls clear a control that held focus where the notice opens, once it has opened', async () => {
    const { control } = pageWithControlAt(window.innerHeight - 40);
    control.focus();

    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();

    expect(document.activeElement).withContext('focus, still on the control').toBe(control);
    expect(gapAbove(notice, control))
      .withContext("the notice's top edge, below the focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('leaves a control a mouse press focuses under it where it stands until the click, then scrolls it clear', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const { scroller, control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);

    control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    control.focus();
    expect(document.activeElement).withContext('the control, focused by the press').toBe(control);
    expect(scroller.scrollTop).withContext('the page, as the press focuses the control').toBe(0);

    await nextTask();
    control.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    control.click();
    expect(scroller.scrollTop).withContext('the page, as the click lands where the press began').toBe(0);

    await nextTask();
    expect(gapAbove(notice, control))
      .withContext("once the click has landed, the notice's top edge below the focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('holds the scroll through a tap, whose mouse events all come in the one task after it', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const { scroller, control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);

    control.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    control.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    control.focus();
    control.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    control.click();
    expect(scroller.scrollTop).withContext('the page, as the tap lands where it began').toBe(0);

    await nextTask();
    expect(gapAbove(notice, control))
      .withContext("once the tap has landed, the notice's top edge below the focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('scrolls nothing for a press whose click moved focus on, as a menu opening does', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const pressed = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    const opened = pageWithControlAt(notice.getBoundingClientRect().top - 200);
    pressed.control.addEventListener('click', () => opened.control.focus());

    pressed.control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    pressed.control.focus();
    await nextTask();
    pressed.control.click();
    await nextTask();

    expect(document.activeElement).withContext('focus, moved on by the click').toBe(opened.control);
    expect(pressed.scroller.scrollTop).withContext('the page of the control pressed').toBe(0);
    expect(opened.scroller.scrollTop).withContext('the page of the control focus moved to, clear of the notice').toBe(0);
  });

  it('scrolls clear what focus lands on next after a press that never ended in a click', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const pressed = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    const next = pageWithControlAt(notice.getBoundingClientRect().top - 20);

    pressed.control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    pressed.control.focus();
    expect(pressed.scroller.scrollTop).withContext('the page, as the press focuses its control').toBe(0);
    await nextTask();

    next.control.focus();

    expect(document.activeElement).withContext('the next control, focused by a key').toBe(next.control);
    expect(gapAbove(notice, next.control))
      .withContext("the notice's top edge, below the next focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('marks the body while a notice with an action is up', async () => {
    const notice = service.withAction('Deleted Coffee', 'Undo');
    expect(marked()).withContext('as it opens').toBeTrue();
    await shown();
    expect(marked()).withContext('while it is up').toBeTrue();

    notice.dismiss();
    await shown();

    expect(containers().length).withContext('the notice, gone').toBe(0);
    expect(marked()).withContext('once it has gone').toBeFalse();
  });

  it("gives a phone page's main container room at its end for the notice's band while the body is marked", async () => {
    const page = phonePage();
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const band = containers()[0].getBoundingClientRect().height + 8;

    const rooms = styleRules()
      .filter(({ rule }) => rule.selectorText.includes('body.action-notice-shown .main-container.with-bottom-nav'))
      .map(({ media, rule }) => ({ media, paddingBottom: rule.style.paddingBottom }));

    expect(band).withContext("the notice's height on one line, and its 8px gap above the bar").toBe(56);
    expect(rooms)
      .withContext('the rules that give the main container its room while the body is marked')
      .toEqual([{ media: null, paddingBottom: 'calc(var(--action-notice-height, 48px) + 8px)' }]);
    expect(getComputedStyle(page).paddingBottom).withContext('the room a page so marked gains').toBe(`${band}px`);
  });

  it('gives a notice that runs to three lines room as tall as it is, and takes the room away with it', async () => {
    const page = phonePage();
    const notice = service.withAction(LONG_MESSAGE, 'Undo');
    await shown();
    const height = containers()[0].getBoundingClientRect().height;
    expect(height).withContext("the notice's height, on three lines or more").toBeGreaterThanOrEqual(88);

    expect(getComputedStyle(page).paddingBottom)
      .withContext("the room, the notice's height and its 8px gap")
      .toBe(`${height + 8}px`);

    notice.dismiss();
    await shown();
    expect(document.body.style.getPropertyValue('--action-notice-height'))
      .withContext("the notice's height on the body, once it has gone")
      .toBe('');
    expect(getComputedStyle(page).paddingBottom).withContext('the room, once the notice has gone').toBe('0px');
  });

  it('sizes the room to a notice with an action opened in its place, and keeps it as the first one leaves', async () => {
    const page = phonePage();
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const second = service.withAction(LONG_MESSAGE, 'Undo');
    await shown();
    expect(containers().length).withContext('the first notice, gone').toBe(1);
    const height = containers()[0].getBoundingClientRect().height;

    expect(getComputedStyle(page).paddingBottom)
      .withContext("the room, the second notice's height and its 8px gap")
      .toBe(`${height + 8}px`);

    second.dismiss();
    await shown();
    expect(getComputedStyle(page).paddingBottom).withContext('the room, once the second notice has gone').toBe('0px');
  });

  it('leaves focus inside the notice, or in any overlay, where it stands', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const page = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    const dialog = pageWithControlAt(notice.getBoundingClientRect().top - 20, {
      into: TestBed.inject(OverlayContainer).getContainerElement(),
    });

    const scrolled = spyOn(Element.prototype, 'scrollBy').and.callThrough();

    dialog.control.focus();
    expect(document.activeElement).withContext("the overlay's control, focused").toBe(dialog.control);
    expect(dialog.scroller.scrollTop).withContext('the overlay, focused under the notice').toBe(0);
    expect(scrolled).withContext("a scroll, with focus on the overlay's control").not.toHaveBeenCalled();

    actionButton(notice).focus();
    expect(document.activeElement).withContext("the notice's own action, focused").toBe(actionButton(notice));
    expect(page.scroller.scrollTop).withContext("the page, with focus on the notice's own action").toBe(0);
    expect(dialog.scroller.scrollTop).withContext("the overlay, with focus on the notice's own action").toBe(0);
    expect(scrolled).withContext("a scroll, with focus on the notice's own action").not.toHaveBeenCalled();
  });

  it('scrolls nothing for a control clear of the notice, above it or beside it', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const covered = notice.getBoundingClientRect();
    expect(covered.left).withContext("the notice's left edge, right of a 40px control at the window's").toBeGreaterThan(40);

    const above = pageWithControlAt(covered.top - 60);
    above.control.focus();
    expect(above.scroller.scrollTop).withContext('a control 20px above the notice').toBe(0);

    const beside = pageWithControlAt(covered.top + 4);
    beside.control.style.width = '40px';
    beside.control.focus();
    expect(beside.scroller.scrollTop).withContext("a control in the notice's band, left of it").toBe(0);
  });

  it('scrolls the nearest scroller with more to show, passing over a box that scrolls only sideways', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const { scroller, control, box } = pageWithControlAt(notice.getBoundingClientRect().top - 20, { sideways: true });
    expect(getComputedStyle(box!).overflowY).withContext("the sideways box's own vertical axis, as computed").toBe('auto');

    control.focus();

    expect(box!.scrollTop).withContext('the box that scrolls only sideways').toBe(0);
    expect(scroller.scrollTop).withContext('the page around it').toBeGreaterThan(0);
    expect(gapAbove(notice, control))
      .withContext("the notice's top edge, below the focused control's bottom edge")
      .toBeCloseTo(8, 0);
  });

  it('scrolls its scroller no further than it has room, and no scroller further out', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const page = document.createElement('div');
    page.style.cssText = 'position: fixed; inset: 0; overflow-y: auto;';
    const before = document.createElement('div');
    before.style.height = `${window.innerHeight - 200}px`;
    const inner = document.createElement('div');
    inner.style.cssText = 'height: 200px; overflow-y: auto;';
    const lead = document.createElement('div');
    lead.style.height = '150px';
    const last = document.createElement('button');
    last.type = 'button';
    last.textContent = 'Rent';
    last.style.cssText = 'display: block; width: 100%; height: 40px; margin: 0;';
    const spacer = document.createElement('div');
    spacer.style.height = '20px';
    const after = document.createElement('div');
    after.style.height = `${window.innerHeight}px`;
    inner.append(lead, last, spacer);
    page.append(before, inner, after);
    document.body.append(page);
    pages.push(page);
    expect(inner.scrollHeight - inner.clientHeight).withContext('the room the inner scroller has to scroll').toBe(10);
    expect(last.getBoundingClientRect().bottom)
      .withContext("the last control's bottom edge, inside its scroller's box, so focus alone scrolls nothing")
      .toBeLessThanOrEqual(inner.getBoundingClientRect().bottom);
    expect(gapAbove(notice, last)).withContext('the last control, under the notice before it is focused').toBeLessThan(0);
    expect(inner.scrollTop).withContext('the inner scroller, before the control is focused').toBe(0);

    last.focus();

    expect(document.activeElement).withContext('the last control, focused').toBe(last);
    expect(inner.scrollTop).withContext('the inner scroller, as far as it goes').toBe(10);
    expect(page.scrollTop).withContext('the page around it').toBe(0);
    expect(gapAbove(notice, last)).withContext('the last control, still partly under the notice').toBeLessThan(0);
  });

  const endings: [string, (notice: ActionNotice) => Promise<void> | void][] = [
    ['its action pressed', () => actionButton(containers()[0]).click()],
    ['dismiss(), as its window ends', notice => notice.dismiss()],
    ["Material's own dismissal", () => snackBar.dismiss()],
    ['a notice without an action opened in its place', () => service.info('Saved')],
  ];
  for (const [ending, end] of endings) {
    it(`stops listening and lets its mark go once it has gone by ${ending}`, async () => {
      const added = spyOn(document, 'addEventListener').and.callThrough();
      const removed = spyOn(document, 'removeEventListener').and.callThrough();
      const notice = service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const listening = focusinCaptures(added);
      expect(listening.length).withContext('the focusin listener it added as it opened').toBe(1);
      const pressing = ['mousedown', 'click'].map(type => capturesOf(added, type));
      expect(pressing.map(listeners => listeners.length)).withContext('the press listeners it added as it opened').toEqual([1, 1]);
      expect(marked()).withContext('the mark, while it is up').toBeTrue();

      await end(notice);
      await shown();

      expect(focusinCaptures(removed)).withContext('the focusin listeners taken off').toContain(listening[0]);
      expect(capturesOf(removed, 'mousedown')).withContext('the mousedown listeners taken off').toContain(pressing[0][0]);
      expect(capturesOf(removed, 'click')).withContext('the click listeners taken off').toContain(pressing[1][0]);
      expect(marked()).withContext('the mark, once it has gone').toBeFalse();
      expect(document.body.style.getPropertyValue('--action-notice-height'))
        .withContext("the notice's height on the body, once it has gone")
        .toBe('');
    });
  }

  it('hands its mark to a notice with an action opened in its place, which keeps it until it goes', async () => {
    const added = spyOn(document, 'addEventListener').and.callThrough();
    const removed = spyOn(document, 'removeEventListener').and.callThrough();
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const first = focusinCaptures(added);
    expect(first.length).withContext("the first notice's focusin listener, added as it opened").toBe(1);
    const second = service.withAction('Deleted Rent', 'Undo');
    await shown();
    const [notice] = containers();
    expect(containers().length).withContext('the first notice, gone').toBe(1);
    expect(marked()).withContext('the mark, with the second notice up').toBeTrue();
    const listening = focusinCaptures(added);
    expect(listening.length).withContext('the focusin listeners the two notices added, each as it opened').toBe(2);
    expect(focusinCaptures(removed))
      .withContext("the first notice's focusin listener, taken off as the second replaced it")
      .toContain(first[0]);
    expect(focusinCaptures(removed))
      .withContext("the second notice's focusin listener, while it is up")
      .not.toContain(listening[1]);

    const { control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    control.focus();
    expect(gapAbove(notice, control))
      .withContext("the second notice's top edge, below the focused control's bottom edge")
      .toBeCloseTo(8, 0);

    second.dismiss();
    await shown();
    expect(marked()).withContext('the mark, once the second notice has gone').toBeFalse();
  });

  it('keeps listening for as long as it stays up, hours on, and leaves no listener once it goes', async () => {
    const added = spyOn(document, 'addEventListener').and.callThrough();
    const removed = spyOn(document, 'removeEventListener').and.callThrough();
    jasmine.clock().install();
    try {
      const notice = service.withAction('Deleted Coffee', 'Undo');
      await shown();
      jasmine.clock().tick(3 * 60 * 60 * 1000);
      const [container] = containers();
      const { control } = pageWithControlAt(container.getBoundingClientRect().top - 20);

      control.focus();
      expect(marked()).withContext('the mark, three hours on').toBeTrue();
      expect(gapAbove(container, control))
        .withContext("three hours on, the notice's top edge below the focused control's bottom edge")
        .toBeCloseTo(8, 0);

      notice.dismiss();
      await shown();
    } finally {
      jasmine.clock().uninstall();
    }
    expect(focusinCaptures(added).length).withContext('the focusin listener it added as it opened').toBe(1);
    expect(focusinCaptures(removed)).withContext('the focusin listeners taken off').toContain(focusinCaptures(added)[0]);
    expect(marked()).withContext('the mark, once it has gone').toBeFalse();
  });

  it('drops its mark and stops listening when its injector is destroyed with the notice still up', async () => {
    const injector = createEnvironmentInjector([NotificationService], TestBed.inject(EnvironmentInjector));
    injector.get(NotificationService).withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    expect(marked()).withContext('the mark, with the notice up').toBeTrue();

    injector.destroy();

    expect(containers().length).withContext('the notice, still up').toBe(1);
    expect(marked()).withContext('the mark, with its service gone').toBeFalse();
    const { control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    control.focus();
    expect(gapAbove(notice, control)).withContext('a control focused under it, with its service gone').toBe(-20);
  });

  it('scrolls at once, never smoothly, where its scroller is set to scroll smoothly', async () => {
    service.withAction('Deleted Coffee', 'Undo');
    await shown();
    const [notice] = containers();
    const { scroller, control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    scroller.style.scrollBehavior = 'smooth';

    control.focus();

    expect(gapAbove(notice, control))
      .withContext("the notice's top edge, below the focused control's bottom edge, as focus lands")
      .toBeCloseTo(8, 0);
  });

  it('scrolls outside Angular, running no change detection of its own as focus lands under it', async () => {
    const zone = TestBed.inject(NgZone);
    zone.run(() => service.withAction('Deleted Coffee', 'Undo'));
    await shown();
    const [notice] = containers();
    const { scroller, control } = pageWithControlAt(notice.getBoundingClientRect().top - 20);
    const scrolledInAngular: boolean[] = [];
    const scrollBy = scroller.scrollBy.bind(scroller);
    spyOn(scroller, 'scrollBy').and.callFake(((options?: ScrollToOptions) => {
      scrolledInAngular.push(NgZone.isInAngularZone());
      scrollBy(options);
    }) as typeof scroller.scrollBy);

    zone.run(() => control.focus());

    expect(scrolledInAngular).withContext('each scroll, whether it ran inside Angular').toEqual([false]);
  });

  it("keys its lift over the bottom nav on a class, not on :has(), which iOS 15's first WebViews drop", () => {
    const lifts = styleRules()
      .map(({ rule }) => rule)
      .filter(rule => rule.selectorText.includes('.mat-mdc-snack-bar-container') && rule.style.marginBottom !== '');
    expect(lifts.map(rule => rule.selectorText))
      .withContext('the rules that lift the notice')
      .toEqual(['body.bottom-nav-shown .mat-mdc-snack-bar-container']);
  });
});

@Component({
  selector: 'app-notice-tall-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Add Transaction</h2>
    <mat-dialog-content>
      <div class="tall" [style.height.px]="height()">form</div>
      <button type="button" class="last" style="display: block; height: 40px">Note</button>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-button type="button" class="cancel">Cancel</button>
      <button mat-flat-button type="button" class="save">Add Transaction</button>
    </mat-dialog-actions>
  `,
})
class NoticeTallDialogComponent {
  height = signal(inject<{ height: number }>(MAT_DIALOG_DATA).height);
}

@Component({
  selector: 'app-notice-contentless-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <div style="height: 2000px">photos</div>
    <mat-dialog-actions><button mat-button type="button" class="save">Save</button></mat-dialog-actions>
  `,
})
class NoticeContentlessDialogComponent {}

@Component({
  selector: 'app-notice-rowless-dialog',
  imports: [MatDialogModule],
  template: '<mat-dialog-content><div style="height: 2000px">photos</div></mat-dialog-content>',
})
class NoticeRowlessDialogComponent {}

/** The window's height in the cases on reduced motion, px: a twentieth of it, what a dialog at its cap leaves under it, is a whole number. */
const REDUCED_MOTION_WINDOW = 600;

/**
 * Puts the page under the app's reduced motion, in a window REDUCED_MOTION_WINDOW tall, and
 * answers what makes the window another height and what puts the page back. The rule is the app's
 * own, written to outrank the one `test-page.scss` ends every transition with, so a property is
 * still in its 0.01ms transition in the task that set it, on a page of either answer to
 * `(prefers-reduced-motion: reduce)`. A dialog's action row is given a whole number of px: a lift
 * with a part of a pixel in it is read back rounded, which can hide that it was read back at all.
 */
function reduceMotion(): { resizeTo: (height: number) => void; restore: () => void } {
  const page = window.frameElement as HTMLElement;
  const own = page.style.height;
  const sheet = document.createElement('style');
  sheet.textContent = `
    :root.reduced-motion * { transition-duration: 0.01ms !important; }
    .mat-mdc-dialog-actions.mat-mdc-dialog-actions { box-sizing: border-box; height: 72px; flex: none; }
  `;
  document.head.append(sheet);
  document.documentElement.classList.add('reduced-motion');
  const resizeTo = (height: number): void => {
    page.style.height = `${height}px`;
    expect(window.innerHeight).withContext("the premise: the window's height, px").toBe(height);
  };
  resizeTo(REDUCED_MOTION_WINDOW);
  return {
    resizeTo,
    restore: () => {
      page.style.height = own;
      document.documentElement.classList.remove('reduced-motion');
      sheet.remove();
    },
  };
}

describe("NotificationService: a notice raised over an open dialog's action row", () => {
  let service: NotificationService;
  let snackBar: MatSnackBar;
  let dialog: MatDialog;
  let fixture: ComponentFixture<NoticeHostComponent>;

  beforeEach(() => {
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => `t:${key}`);
    TestBed.configureTestingModule({
      providers: [
        provideNoMotion(),
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: TranslationService, useValue: translation },
      ],
    });
    service = TestBed.inject(NotificationService);
    snackBar = TestBed.inject(MatSnackBar);
    dialog = TestBed.inject(MatDialog);
    fixture = TestBed.createComponent(NoticeHostComponent);
  });

  afterEach(async () => {
    document.body.classList.remove('bottom-nav-shown');
    snackBar.dismiss();
    dialog.closeAll();
    await shown();
  });

  /**
   * Two renders, each with the frames a size observer reports in. It does not wait for the app to
   * be stable: a notice with a length keeps a timer out for all of it.
   */
  async function shown(): Promise<void> {
    for (let pass = 0; pass < 2; pass++) {
      fixture.detectChanges();
      TestBed.tick();
      await afterTwoFrames();
    }
  }

  /** A dialog whose content is `height` px tall: taller than the window, it stands at the panel's cap. */
  async function openDialog(height: number): Promise<MatDialogRef<NoticeTallDialogComponent>> {
    const ref = dialog.open(NoticeTallDialogComponent, { data: { height } });
    await shown();
    return ref;
  }

  const notice = (): HTMLElement => {
    const all = document.querySelectorAll<HTMLElement>('.mat-mdc-snack-bar-container');
    return all[all.length - 1];
  };
  const row = (): HTMLElement => document.querySelector<HTMLElement>('.mat-mdc-dialog-actions')!;

  /** What a press at the middle of `control` lands on. */
  function pressedAt(control: HTMLElement): Element | null {
    const box = control.getBoundingClientRect();
    return document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  }

  /** The notice ends 8px above the row, and a press at the middle of each of the row's buttons lands on it. */
  function expectClearOfTheRow(): void {
    expect(row().getBoundingClientRect().top - notice().getBoundingClientRect().bottom)
      .withContext("from the notice's bottom to the action row's top, px")
      .toBeCloseTo(8, 0);
    for (const name of ['cancel', 'save']) {
      const button = row().querySelector<HTMLElement>(`.${name}`)!;
      expect(button.contains(pressedAt(button))).withContext(`a press at the middle of ${name} lands on it`).toBeTrue();
    }
    const close = notice().querySelector<HTMLElement>('button')!;
    expect(close.contains(pressedAt(close))).withContext("a press at the middle of the notice's own button lands on it").toBeTrue();
  }

  /** Where the notice stands with no dialog open: its bottom, px from the window's. */
  async function restingGap(): Promise<number> {
    service.error('Could not save');
    await shown();
    const gap = window.innerHeight - notice().getBoundingClientRect().bottom;
    snackBar.dismiss();
    await shown();
    return gap;
  }

  /**
   * A dialog whose row's foot stands `past` px below the top of the notice `raise` puts up, in that
   * notice's own place, with no notice up. The dialog is centred, so its foot goes down by half of
   * what its content grows by: the height is worked out from the boxes, and the foot is read again
   * once it is set. A walk down from the cap ends where the window's height has it end: the
   * dialog's cap is a part of that height, and the notice's place is not.
   */
  async function openReaching(past: number, raise: () => unknown): Promise<MatDialogRef<NoticeTallDialogComponent>> {
    raise();
    await shown();
    const top = notice().getBoundingClientRect().top;
    snackBar.dismiss();
    await shown();
    const ref = await openDialog(20);
    const reach = (): number => row().getBoundingClientRect().bottom - top;
    expect(reach()).withContext("the premise: the shortest dialog's foot, short of the notice's place, px").toBeLessThan(0);
    ref.componentInstance.height.set(20 + 2 * (past - reach()));
    await shown();
    expect(reach()).withContext("the premise: the row's foot past the top of the notice's place, px").toBeCloseTo(past, 0);
    return ref;
  }

  /** Runs `work` in a window `height` px tall, and puts the window back. */
  async function inWindow(height: number, work: () => Promise<void>): Promise<void> {
    const page = window.frameElement as HTMLElement;
    const own = page.style.height;
    page.style.height = `${height}px`;
    try {
      expect(window.innerHeight).withContext("the premise: the window's height, px").toBe(height);
      await work();
    } finally {
      page.style.height = own;
    }
  }

  for (const [where, mark] of [['off a phone', false], ["with the phone's bottom bar shown", true]] as const) {
    it(`stands 8px above the action row of a dialog at the panel's cap, ${where}, and leaves the row's buttons to a press`, async () => {
      if (mark) document.body.classList.add('bottom-nav-shown');
      await openDialog(2000);
      const under = row().getBoundingClientRect();

      service.error('Could not save');
      await shown();

      expect(window.innerHeight - under.top)
        .withContext("the premise: the row's top stands above where the notice would end, px from the window's bottom")
        .toBeGreaterThan(mark ? 72 : 8);
      expectClearOfTheRow();
    });
  }

  it('lifts a notice with an action the same way', async () => {
    await openDialog(2000);

    service.withAction('Added Lunch', 'View');
    await shown();

    expectClearOfTheRow();
  });

  it('goes back to its own place as the dialog closes under it', async () => {
    const resting = await restingGap();
    const ref = await openDialog(2000);
    service.error('Could not save');
    await shown();
    expectClearOfTheRow();

    ref.close();
    await shown();

    expect(window.innerHeight - notice().getBoundingClientRect().bottom)
      .withContext("the notice's bottom, px from the window's")
      .toBeCloseTo(resting, 0);
    expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
  });

  it('stands clear of the row of the dialog left open under the one it followed, once that one closes, and in its own place when the last has closed', async () => {
    const resting = await restingGap();
    const under = await openDialog(2000);
    const over = await openDialog(2000);
    service.error('Could not save');
    await shown();

    over.close();
    await shown();

    expect(document.querySelectorAll('.mat-mdc-dialog-actions').length).withContext('the action rows still open').toBe(1);
    expectClearOfTheRow();

    under.close();
    await shown();

    expect(window.innerHeight - notice().getBoundingClientRect().bottom)
      .withContext("the notice's bottom, px from the window's, with no dialog left")
      .toBeCloseTo(resting, 0);
    expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
  });

  it("the first of the session, raised in the task that opened the dialog, before its element carries the id it is found by, stands clear of its row", async () => {
    dialog.open(NoticeTallDialogComponent, { data: { height: 2000 } });
    service.error('Could not save');
    await shown();

    expectClearOfTheRow();
  });

  it('follows the row when the dialog grows under it', async () => {
    const ref = await openDialog(20);
    service.error('Could not save');
    await shown();
    expect(notice().style.marginBottom).withContext('over a short dialog, whose row it does not reach, no lift').toBe('');

    ref.componentInstance.height.set(2000);
    await shown();

    expectClearOfTheRow();
  });

  it('is not lifted by a dialog that is already closing as it is raised, as a save that closes its form is', async () => {
    const resting = await restingGap();
    const ref = await openDialog(2000);
    spyOn(ref, 'getState').and.returnValue(MatDialogState.CLOSING);

    service.success('Saved');
    await shown();

    expect(window.innerHeight - notice().getBoundingClientRect().bottom)
      .withContext("the notice's bottom, px from the window's")
      .toBeCloseTo(resting, 0);
  });

  describe('already up when the dialog opens', () => {
    /** The dialog's own content box, which its form scrolls in. */
    const content = (): HTMLElement => document.querySelector<HTMLElement>('.mat-mdc-dialog-content')!;

    it('comes over the dialog and stands 8px above its action row, its own button and the row\'s left to a press', async () => {
      service.error('Could not save');
      await shown();

      await openDialog(2000);

      expectClearOfTheRow();
    });

    it('comes over the dialog where the browser has no popover, its overlay stacked by the document\'s order', async () => {
      service.error('Could not save');
      await shown();
      const host = notice().parentElement!.parentElement!;
      host.hidePopover();
      host.removeAttribute('popover');
      const opened = dialog.open(NoticeTallDialogComponent, { data: { height: 2000 } });
      const over = document.querySelector('.mat-mdc-dialog-container')!.parentElement!.parentElement!;
      over.hidePopover();
      over.removeAttribute('popover');
      await shown();

      expect(host.nextElementSibling).withContext('what is stacked over the notice').toBeNull();
      opened.close();
    });

    it('plays its entrance once, not again as it comes over the dialog, and keeps its words and its one announcement', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const entered = jasmine.createSpy('animationstart');
      notice().addEventListener('animationstart', entered);
      const [entrance] = notice().getAnimations();
      const sheet = document.createElement('style');
      sheet.textContent = '@keyframes notice-entrance { from { opacity: 0.5; } }';
      document.head.append(sheet);
      notice().style.animation = 'notice-entrance 1ms';
      await shown();
      expect(entrance).withContext('the premise: Material plays none of its own here').toBeUndefined();
      expect(entered).withContext('the entrance, played as the notice opened').toHaveBeenCalledTimes(1);
      const words = notice().textContent;

      await openDialog(2000);
      sheet.remove();

      expectClearOfTheRow();
      expect(entered).withContext('the entrance, with the dialog open').toHaveBeenCalledTimes(1);
      expect(notice().textContent).toBe(words);
      expect(TestBed.inject(AnnouncerService).announce).toHaveBeenCalledTimes(1);
    });

    it('goes back to its own place as the dialog closes', async () => {
      const resting = await restingGap();
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const ref = await openDialog(2000);
      expectClearOfTheRow();

      ref.close();
      await shown();

      expect(window.innerHeight - notice().getBoundingClientRect().bottom)
        .withContext("the notice's bottom, px from the window's")
        .toBeCloseTo(resting, 0);
      expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
    });

    it('comes over a second dialog opened over the first, and back over the first once the second has closed', async () => {
      await openDialog(2000);
      service.withAction('Deleted Coffee', 'Undo');
      await shown();

      const second = await openDialog(2000);
      const rows = document.querySelectorAll<HTMLElement>('.mat-mdc-dialog-actions');
      const save = rows[rows.length - 1].querySelector<HTMLElement>('.save')!;
      const undo = notice().querySelector<HTMLElement>('button')!;
      expect(rows.length).withContext('the action rows open').toBe(2);
      expect(save.contains(pressedAt(save))).withContext("a press on the second dialog's submit lands on it").toBeTrue();
      expect(undo.contains(pressedAt(undo))).withContext("a press on the notice's own button lands on it").toBeTrue();

      second.close();
      await shown();
      expectClearOfTheRow();
    });

    it("gives the dialog's content room at its end, so its last line scrolls clear of a notice that stays as long as the dialog does, and takes the room away with the notice", async () => {
      const undo = service.withAction('Deleted Coffee', 'Undo');
      await shown();
      await openDialog(2000);
      const full = content().scrollHeight;

      content().scrollTop = full;
      const last = content().querySelector('.last')!;
      expect(notice().getBoundingClientRect().top - last.getBoundingClientRect().bottom)
        .withContext("from the content's last line, at the end of its scroll, to the notice's top, px")
        .toBeGreaterThan(7);

      undo.dismiss();
      await shown();
      expect(full - content().scrollHeight).withContext('the room, gone with the notice, px').toBe(64);
    });

    it("gives the room to a content box whose own stylesheet pads it with !important, and hands that padding back", async () => {
      const sheet = document.createElement('style');
      sheet.textContent = '.mat-mdc-dialog-content { padding: 16px !important; }';
      document.head.append(sheet);
      try {
        const undo = service.withAction('Deleted Coffee', 'Undo');
        await shown();
        await openDialog(2000);

        expect(getComputedStyle(content()).paddingBottom)
          .withContext("the content's own 16px, the notice's height and 8px on either side of it")
          .toBe(`${16 + notice().offsetHeight + 16}px`);
        content().scrollTop = content().scrollHeight;
        expect(notice().getBoundingClientRect().top - content().querySelector('.last')!.getBoundingClientRect().bottom)
          .withContext("from the content's last control, at the end of its scroll, to the notice's top, px")
          .toBeGreaterThan(7);

        undo.dismiss();
        await shown();
        expect(getComputedStyle(content()).paddingBottom).withContext('once the notice has gone').toBe('16px');
      } finally {
        sheet.remove();
      }
    });

    describe("the room it gave the dialog's content", () => {
      const contents = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-dialog-content'));
      const roomOf = (box: HTMLElement): string[] => [box.style.paddingBottom, box.style.scrollPaddingBottom];

      it('goes as the dialog starts to close ahead of the notice', async () => {
        service.withAction('Deleted Coffee', 'Undo');
        await shown();
        const ref = await openDialog(2000);
        const [box] = contents();
        expect(roomOf(box)).withContext('the premise: the room, given').not.toContain('');

        ref.close();

        expect(roomOf(box)).withContext('the room, as the dialog starts to close').toEqual(['', '']);
        await shown();
        expect(notice()).withContext('the notice, still up').toBeDefined();
      });

      it('moves to a second dialog opened over the first, and back once that one closes', async () => {
        await openDialog(2000);
        service.withAction('Deleted Coffee', 'Undo');
        await shown();

        const second = await openDialog(2000);
        const [under, over] = contents();
        expect(roomOf(under)).withContext("the first dialog's, under the second").toEqual(['', '']);
        expect(roomOf(over)).withContext("the second dialog's").not.toContain('');

        second.close();
        await shown();
        expect(roomOf(under)).withContext("the first dialog's, once the second has closed").not.toContain('');
      });

      it('passes to a notice raised in its place and goes with that one', async () => {
        await openDialog(2000);
        service.withAction('Deleted Coffee', 'Undo');
        await shown();
        const [box] = contents();

        service.error('Could not save');
        await shown();
        expect(roomOf(box)).withContext('the room, with the second notice up').not.toContain('');
        expectClearOfTheRow();

        snackBar.dismiss();
        await shown();
        expect(roomOf(box)).withContext('the room, with both gone').toEqual(['', '']);
      });

      it('goes with the service, destroyed while the notice is lifted', async () => {
        const injector = createEnvironmentInjector([NotificationService], TestBed.inject(EnvironmentInjector));
        injector.get(NotificationService).withAction('Deleted Coffee', 'Undo');
        await shown();
        const ref = await openDialog(2000);
        const [box] = contents();
        expectClearOfTheRow();

        injector.destroy();

        expect(roomOf(box)).toEqual(['', '']);
        expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
        ref.componentInstance.height.set(20);
        await shown();
        ref.componentInstance.height.set(2000);
        await shown();
        expect(notice().style.marginBottom).withContext('the lift, once the dialog has changed size').toBe('');
        expect(roomOf(box)).withContext('the room, once the dialog has changed size').toEqual(['', '']);
      });
    });

    for (const [tone, raise, live] of [
      ['an Undo', (): unknown => service.withAction('Deleted Coffee', 'Undo'), 'off'],
      ['a failure', (): unknown => service.error('Could not save'), 'polite'],
    ] as const) {
      it(`comes over the dialog with ${tone}'s live region untouched, nothing announced again and focus where the dialog put it`, async () => {
        raise();
        await shown();
        const region = notice().querySelector('[aria-live]')!;
        expect(region.getAttribute('aria-live')).withContext('how the live region speaks').toBe(live);
        const settled = region.textContent;
        const announced = (TestBed.inject(AnnouncerService).announce as jasmine.Spy).calls.count();
        dialog.open(NoticeTallDialogComponent, { data: { height: 2000 }, autoFocus: '.last' });
        const host = notice().parentElement!.parentElement!;
        const hidden = spyOn(host, 'hidePopover').and.callThrough();
        const changes = new MutationObserver(() => undefined);
        changes.observe(region, { childList: true, characterData: true, subtree: true, attributes: true });
        const moves = jasmine.createSpy('focusout');
        document.addEventListener('focusout', moves);

        await shown();

        document.removeEventListener('focusout', moves);
        const seen = changes.takeRecords();
        changes.disconnect();
        expect(hidden).withContext('the premise: the notice, stacked again').toHaveBeenCalledTimes(1);
        expect(seen).withContext('changes to the live region').toEqual([]);
        expect(region.textContent).toBe(settled);
        expect(TestBed.inject(AnnouncerService).announce).toHaveBeenCalledTimes(announced);
        expect(document.activeElement).withContext('focus').toBe(document.querySelector('.mat-mdc-dialog-content .last'));
        expect(moves.calls.allArgs().map(([event]) => (event as FocusEvent).target))
          .withContext('what focus left, as the dialog opened')
          .not.toContain(document.querySelector('.mat-mdc-dialog-content .last'));
      });
    }

    it('stays under a dialog with no action row, whose content it would cover with nothing to stand clear of', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      dialog.open(NoticeRowlessDialogComponent);
      await shown();

      const undo = notice().querySelector<HTMLElement>('button')!;
      expect(undo.contains(pressedAt(undo))).withContext('a press at the middle of Undo lands on it').toBeFalse();
      expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
    });

    it('stays under a dialog whose action row follows no mat-dialog-content, which could be given no room', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      dialog.open(NoticeContentlessDialogComponent);
      await shown();

      const undo = notice().querySelector<HTMLElement>('button')!;
      expect(undo.contains(pressedAt(undo))).withContext('a press at the middle of Undo lands on it').toBeFalse();
      expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
    });

    it('is not looked at once it is on its way out as the dialog opens', async () => {
      const undo = service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const leaving = notice();
      undo.dismiss();

      await openDialog(2000);

      expect(leaving.style.marginBottom).toBe('');
    });

    it('is written no lift, not even one taken back, once it is on its way out as the dialog opens', async () => {
      const undo = service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const leaving = notice();
      const written: string[] = [];
      const watch = new MutationObserver(records => written.push(...records.map(({ oldValue }) => oldValue ?? '')));
      watch.observe(leaving, { attributeFilter: ['style'], attributeOldValue: true });
      undo.dismiss();

      await openDialog(2000);
      watch.disconnect();

      expect(written.filter(style => style.includes('margin-bottom'))).toEqual([]);
    });
  });

  describe('already up when a dialog opens drawn at less than its size, as Material draws one while it opens', () => {
    const SCALED = '.mat-mdc-dialog-surface.mat-mdc-dialog-surface { transform: scale(0.8) !important; transition: none !important; }';
    const content = (): HTMLElement => document.querySelector<HTMLElement>('.mat-mdc-dialog-content')!;
    let held: HTMLStyleElement;

    beforeEach(() => {
      held = document.createElement('style');
      held.textContent = SCALED;
    });

    afterEach(() => held.remove());

    /** Opens the dialog held at four fifths of its size, looks at the notice there, and lets it reach its size with no size observer told. */
    async function openScaled(height: number): Promise<HTMLElement> {
      document.head.append(held);
      const opening = dialog.open(NoticeTallDialogComponent, { data: { height }, autoFocus: '.last' });
      await shown();
      const surface = document.getElementById(opening.id)!.querySelector<HTMLElement>('.mat-mdc-dialog-surface')!;
      expect(surface.getBoundingClientRect().height)
        .withContext('the premise: the dialog, drawn at four fifths of its height')
        .toBeCloseTo(surface.offsetHeight * 0.8, 0);
      held.remove();
      return surface;
    }

    it('stands 8px above the action row of a dialog as tall as its cap, where the row stands once the dialog has its size', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();

      await openScaled(2000);
      expect(row().getBoundingClientRect().top - notice().getBoundingClientRect().bottom)
        .withContext("from the notice's bottom to the row's top as the dialog reaches its size, px")
        .toBeCloseTo(8, 0);
      await shown();

      expectClearOfTheRow();
    });

    it("stands 8px above a row whose foot alone reaches the notice, by less than 6px, and only once the dialog has its size", async () => {
      const undo = (): unknown => service.withAction('Deleted Coffee', 'Undo');
      const measured = await openReaching(3, undo);
      const height = measured.componentInstance.height();
      measured.close();
      await shown();
      undo();
      await shown();
      expect(notice().style.marginBottom).withContext('the premise: the notice, in its own place').toBe('');

      await openScaled(height);
      await shown();

      expect(notice().style.marginBottom).withContext('the lift written on the notice').not.toBe('');
      expectClearOfTheRow();
    });

    it('scrolls a control focused while the dialog is still short of its size to where it ends clear of the notice', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();

      await openScaled(2000);

      const last = content().querySelector<HTMLElement>('.last')!;
      expect(document.activeElement).withContext('the premise: focus, on the last control').toBe(last);
      expect(notice().getBoundingClientRect().top - last.getBoundingClientRect().bottom)
        .withContext("from the focused control to the notice's top, px")
        .toBeGreaterThanOrEqual(7.5);
    });
  });

  describe('with motion reduced, where every property set is read back at its old value in the task that set it', () => {
    const content = (): HTMLElement => document.querySelector<HTMLElement>('.mat-mdc-dialog-content')!;
    let reduced: ReturnType<typeof reduceMotion>;

    beforeEach(() => {
      reduced = reduceMotion();
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.marginBottom = '10px';
      expect(getComputedStyle(probe).marginBottom).toBe('10px');
      probe.style.marginBottom = '90px';
      expect(getComputedStyle(probe).marginBottom).withContext('the premise: a margin, read in the task that set it').toBe('10px');
      probe.remove();
    });

    afterEach(() => reduced.restore());

    /** The notice stands clear of the row, and the content is padded once for it, over the `padding` px its own sheet gives. */
    function expectLifted(padding: number, when: string): void {
      expect(notice().style.marginBottom).withContext(`the lift written on the notice, ${when}`).not.toBe('');
      expectClearOfTheRow();
      expect(getComputedStyle(content()).paddingBottom)
        .withContext(`the content's own padding, the notice's height and 8px on either side of it, ${when}`)
        .toBe(`${padding + notice().offsetHeight + 16}px`);
    }

    it('keeps a lifted notice 8px above the action row as the window grows shorter, then taller', async () => {
      await openDialog(2000);
      const padding = parseFloat(getComputedStyle(content()).paddingBottom);
      service.error('Could not save');
      await shown();
      expectLifted(padding, 'as it is raised');

      reduced.resizeTo(REDUCED_MOTION_WINDOW - 40);
      await shown();
      expectLifted(padding, 'in the shorter window');

      reduced.resizeTo(REDUCED_MOTION_WINDOW);
      await shown();
      expectLifted(padding, 'back at the first height');
    });

    it('lifts a standing notice over a dialog that opens, looked at again and again, and gives it its own place back as the dialog closes', async () => {
      const resting = await restingGap();
      const measured = await openDialog(2000);
      const padding = parseFloat(getComputedStyle(content()).paddingBottom);
      measured.close();
      await shown();
      service.withAction('Deleted Coffee', 'Undo');
      await shown();

      const ref = await openDialog(2000);
      expectLifted(padding, 'once the dialog has opened');
      ref.componentInstance.height.set(20);
      await shown();
      expect(notice().style.marginBottom).withContext('the lift, over a dialog too short to reach the notice').toBe('');
      ref.componentInstance.height.set(2000);
      await shown();
      expectLifted(padding, 'once the dialog has grown back');

      ref.close();
      await shown();
      expect(window.innerHeight - notice().getBoundingClientRect().bottom)
        .withContext("the notice's bottom, px from the window's")
        .toBeCloseTo(resting, 0);
    });

    it("leaves the notice and the dialog's content their own transitions", async () => {
      await openDialog(2000);
      service.error('Could not save');
      await shown();

      expect([notice(), content()].map(box => box.style.transition)).toEqual(['', '']);
    });
  });

  describe("the dialog's last control, above the action row", () => {
    const content = (): HTMLElement => document.querySelector<HTMLElement>('.mat-mdc-dialog-content')!;
    const last = (): HTMLElement => content().querySelector<HTMLElement>('.last')!;
    /** From the last control's bottom to the notice's top, px: 8, less a part of a pixel, is clear of it, its focus indicator with it. */
    const clear = (): number => notice().getBoundingClientRect().top - last().getBoundingClientRect().bottom;

    beforeEach(() => {
      document.body.style.fontFamily = 'Verdana';
    });

    afterEach(() => {
      document.body.style.fontFamily = '';
    });

    /** A dialog whose content is `short` px under what its panel's cap leaves it, so nothing in it scrolls. */
    async function openShortOfCap(short: number): Promise<MatDialogRef<NoticeTallDialogComponent>> {
      const ref = await openDialog(2000);
      ref.componentInstance.height.set(2000 - (content().scrollHeight - content().clientHeight) - short);
      await shown();
      expect(content().scrollHeight).withContext('the premise: a content box with nothing to scroll').toBe(content().clientHeight);
      return ref;
    }

    for (const [when, raise] of [
      ['raised over it', (): unknown => service.error('Could not save')],
      ['with an Undo raised over it', (): unknown => service.withAction('Deleted Coffee', 'Undo')],
    ] as const) {
      for (const short of [4, 30]) {
        it(`is not left under a notice ${when}, in a content box ${short}px short of its cap, which scrolls once it is given the room, and the room goes with the notice`, async () => {
          await openShortOfCap(short);
          const before = content().getBoundingClientRect().height;

          raise();
          await shown();
          expectClearOfTheRow();
          content().scrollTop = content().scrollHeight;
          expect(clear()).withContext("from the last control to the notice's top, px").toBeGreaterThanOrEqual(7.5);

          snackBar.dismiss();
          await shown();
          expect(content().style.paddingBottom).withContext('the room written on the content').toBe('');
          expect(content().style.scrollPaddingBottom).withContext('the scroll margin written on the content').toBe('');
          expect(content().getBoundingClientRect().height).toBeCloseTo(before, 0);
        });
      }
    }

    it('is not left under a notice when the dialog grows to just short of its cap, and no size observer is refused its report', async () => {
      const ref = await openShortOfCap(30);
      const height = ref.componentInstance.height();
      ref.componentInstance.height.set(20);
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      expect(notice().style.marginBottom).withContext('the premise: the short dialog lifts nothing').toBe('');
      const errors = jasmine.createSpy('error');
      window.addEventListener('error', errors);

      ref.componentInstance.height.set(height);
      await shown();
      window.removeEventListener('error', errors);

      content().scrollTop = content().scrollHeight;
      expect(clear()).withContext("from the last control to the notice's top, px").toBeGreaterThanOrEqual(7.5);
      expect(errors.calls.allArgs().map(([event]) => (event as ErrorEvent).message)).toEqual([]);
    });

    const failure = (): unknown => service.error('Could not save');

    it('is followed through a second growth of the dialog, once the first has been answered', async () => {
      await inWindow(320, async () => {
        const ref = await openReaching(2, failure);
        const height = ref.componentInstance.height();
        ref.componentInstance.height.set(20);
        failure();
        await shown();
        expect(notice().style.marginBottom).withContext('the premise: the short dialog lifts nothing').toBe('');

        ref.componentInstance.height.set(height);
        await shown();
        expectClearOfTheRow();
        const first = row().getBoundingClientRect().top;

        ref.componentInstance.height.set(2000);
        await shown();
        expect(row().getBoundingClientRect().top - first)
          .withContext("the premise: how far the second growth moved the row, which a window this short leaves room for, px")
          .toBeGreaterThan(2);
        expectClearOfTheRow();
      });
    });

    it('is clear with no scroll where the dialog has the space to grow by the whole room', async () => {
      await inWindow(320, async () => {
        const tall = (): number => document.querySelector<HTMLElement>('.mat-mdc-dialog-surface')!.offsetHeight;
        const ref = await openReaching(2, failure);
        const height = ref.componentInstance.height();
        const short = tall();
        ref.componentInstance.height.set(2000);
        await shown();
        const space = tall() - short;
        ref.componentInstance.height.set(height);
        await shown();

        failure();
        await shown();

        expect(notice().style.marginBottom).withContext('the premise: the notice, lifted').not.toBe('');
        expect(space)
          .withContext("the premise: what the dialog can grow by, the notice's height and 8px on either side of it at least, px")
          .toBeGreaterThanOrEqual(notice().offsetHeight + 16);
        expect(content().scrollHeight).withContext('the content, with nothing to scroll').toBe(content().clientHeight);
        expect(clear()).withContext("from the last control to the notice's top, px").toBeGreaterThanOrEqual(7.5);
      });
    });

    for (const [tone, raise] of [
      ['a notice with an action', (): unknown => service.withAction('Deleted Coffee', 'Undo')],
      ['a notice with Close', (): unknown => service.error('Could not save')],
    ] as const) {
      it(`focused in the band ${tone} is lifted over, ends clear of it`, async () => {
        await openDialog(2000);
        row().querySelector<HTMLElement>('.save')!.focus();
        raise();
        await shown();
        const box = content();
        box.scrollTop = 0;
        const down = last().getBoundingClientRect().bottom - notice().getBoundingClientRect().bottom;
        box.scrollTop = down;
        expect(clear()).withContext('the premise: the control stands in the band').toBeLessThan(0);
        expect(last().getBoundingClientRect().bottom)
          .withContext('the premise: and wholly inside the content box')
          .toBeLessThanOrEqual(box.getBoundingClientRect().bottom);

        last().focus();

        expect(clear()).withContext("from the focused control to the notice's top, px").toBeGreaterThanOrEqual(7.5);
      });

      it(`holding focus as ${tone} is lifted over it, is scrolled clear of it`, async () => {
        await openDialog(2000);
        last().focus();
        content().scrollTop = content().scrollHeight;

        raise();
        await shown();

        expect(clear()).withContext("from the focused control to the notice's top, px").toBeGreaterThanOrEqual(7.5);
      });
    }

    it('focused under a standing notice as its dialog opens, is scrolled clear of it', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      dialog.open(NoticeTallDialogComponent, { data: { height: 2000 }, autoFocus: '.last' });
      await shown();

      expect(document.activeElement).withContext('the premise: focus, on the last control').toBe(last());
      expect(clear()).withContext("from the focused control to the notice's top, px").toBeGreaterThanOrEqual(7.5);
    });
  });

  describe('its button pressed over the dialog', () => {
    /** The notice's own button, pressed as a mouse presses it: the press, the focus it gives, the click. */
    function press(): void {
      const button = notice().querySelector<HTMLElement>('button')!;
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      button.focus();
      button.click();
    }

    it('gives focus back to the control that held it, before its caller hears of the press', async () => {
      const heard: (Element | null)[] = [];
      service.withAction('Deleted Coffee', 'Undo').onAction(() => heard.push(document.activeElement));
      await openDialog(2000);
      const save = row().querySelector<HTMLElement>('.save')!;
      save.focus();

      press();

      expect(heard).withContext('focus, as the caller hears of the press').toEqual([save]);
      await shown();
      expect(document.activeElement).withContext('focus, once the notice has gone').toBe(save);
    });

    it('gives focus back to the control it came from when a screen reader focuses the button and clicks it, with no pointer', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await openDialog(2000);
      const save = row().querySelector<HTMLElement>('.save')!;
      save.focus();
      const button = notice().querySelector<HTMLElement>('button')!;

      button.focus();
      button.click();

      expect(document.activeElement).toBe(save);
    });

    it('gives focus back from Close too', async () => {
      await openDialog(2000);
      service.error('Could not save');
      await shown();
      const save = row().querySelector<HTMLElement>('.save')!;
      save.focus();

      press();

      expect(document.activeElement).toBe(save);
    });

    it("gives focus to the dialog's first control when the one that held it has gone", async () => {
      service.withAction('Deleted Coffee', 'Undo').onAction(() => undefined);
      await openDialog(2000);
      const gone = document.createElement('button');
      row().append(gone);
      gone.focus();
      const button = notice().querySelector<HTMLElement>('button')!;
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      button.focus();
      gone.remove();

      button.click();

      expect(document.activeElement).toBe(document.querySelector('.mat-mdc-dialog-content .last'));
    });

    it('gives focus to the dialog itself when it holds no control', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      const ref = await openDialog(2000);
      for (const button of document.getElementById(ref.id)!.querySelectorAll('button')) button.disabled = true;

      press();

      expect(document.activeElement).toBe(document.getElementById(ref.id));
    });

    it('leaves focus where the press left it with no dialog open', async () => {
      service.withAction('Deleted Coffee', 'Undo');
      await shown();
      const button = notice().querySelector<HTMLElement>('button')!;

      press();

      expect(document.activeElement).toBe(button);
    });
  });

  it('stands where it always did with no dialog open', async () => {
    service.error('Could not save');
    await shown();

    expect(notice().style.marginBottom).withContext('the lift written on the notice').toBe('');
    expect(notice().classList.contains('notice-clear-of-actions')).toBeFalse();
  });
});

describe('NotificationService: a notice standing as a dialog opens with its motion', () => {
  let service: NotificationService;
  let fixture: ComponentFixture<NoticeHostComponent>;

  beforeEach(() => {
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => `t:${key}`);
    TestBed.configureTestingModule({
      providers: [
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: TranslationService, useValue: translation },
      ],
    });
    service = TestBed.inject(NotificationService);
    fixture = TestBed.createComponent(NoticeHostComponent);
  });

  async function render(): Promise<void> {
    fixture.detectChanges();
    TestBed.tick();
    await afterTwoFrames();
  }

  /** Opens a dialog at its panel's cap, and reads from the notice's bottom to its action row's top once `settled` too. */
  async function gapOnceOpened(settled: () => boolean = () => true): Promise<number> {
    const ref = TestBed.inject(MatDialog).open(NoticeTallDialogComponent, { data: { height: 2000 } });
    let opened = false;
    ref.afterOpened().subscribe(() => (opened = true));
    const surface = (): HTMLElement => document.getElementById(ref.id)!.querySelector<HTMLElement>('.mat-mdc-dialog-surface')!;
    do await render();
    while (!opened || !settled() || surface().getAnimations().length > 0);
    await render();

    const row = surface().querySelector('.mat-mdc-dialog-actions')!.getBoundingClientRect();
    const notices = Array.from(document.querySelectorAll('.mat-mdc-snack-bar-container'));
    const notice = notices[notices.length - 1].getBoundingClientRect();
    ref.close();
    return row.top - notice.bottom;
  }

  it('stands 8px above the action row once the dialog has opened', async () => {
    const undo = service.withAction('Deleted Coffee', 'Undo');
    await render();

    expect(await gapOnceOpened()).withContext("from the notice's bottom to the action row's top, px").toBeCloseTo(8, 0);

    undo.dismiss();
    await render();
  });

  it('stands there with motion reduced too, the notice reported open frames after the dialog, once the one it replaced has left', async () => {
    const reduced = reduceMotion();
    const slow = document.createElement('style');
    slow.textContent = ':root.reduced-motion .mat-snack-bar-container-exit { animation-duration: 100ms !important; }';
    document.head.append(slow);
    try {
      service.error('Could not save');
      await render();
      const undo = service.withAction('Deleted Coffee', 'Undo');
      const ref = TestBed.inject(MatSnackBar)._openedSnackBarRef!;
      let noticeOpened = false;
      ref.afterOpened().subscribe(() => (noticeOpened = true));

      expect(await gapOnceOpened(() => noticeOpened))
        .withContext("from the notice's bottom to the action row's top, px")
        .toBeCloseTo(8, 0);

      undo.dismiss();
      await render();
    } finally {
      slow.remove();
      reduced.restore();
    }
  });
});
