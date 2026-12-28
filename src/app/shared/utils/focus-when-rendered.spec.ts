import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  signal
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  FocusContext,
  FocusHold,
  dropRepeatsOfHeldKey,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
  inView,
  pageHeadingOf
} from './focus-when-rendered';
import { pressKey } from '../../core/services/testing';

/**
 * A pressed control that its press can take away, a landing that comes only
 * with the next render, a fallback that is always there, and a region an
 * action can be taken from.
 */
@Component({
  standalone: true,
  template: `
    @if (pressedShown()) {
      <button type="button" class="pressed">Pressed</button>
    }
    @if (landed()) {
      <button type="button" class="landing">Landing</button>
    }
    <button type="button" class="fallback">Fallback</button>
    <div class="origin">
      <button type="button" class="in-origin">In the origin</button>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
class FocusProbeComponent {
  readonly pressedShown = signal(true);
  readonly landed = signal(false);
  readonly context: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
}

describe('focusWhenRendered', () => {
  let fixture: ComponentFixture<FocusProbeComponent>;
  let probe: FocusProbeComponent;
  let elsewhere: HTMLButtonElement;

  const find = (selector: string): HTMLButtonElement => {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(selector);
    expect(found).withContext(selector).not.toBeNull();
    return found!;
  };

  /** Lets afterNextRender run: it fires on the app's own tick, which detectChanges alone does not run. */
  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  /** A key's keydown as the browser sends it to whatever holds focus. */
  function keydown(key: string, repeat: boolean): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  }

  function keyup(key: string): void {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
  }

  /** The pressed control hands focus to the fallback, which takes it once rendered. */
  function handOff(): HTMLButtonElement {
    find('.pressed').focus();
    focusWhenRendered(probe.context, '.fallback');
    render();
    const fallback = find('.fallback');
    expect(document.activeElement).withContext('focus, handed to the fallback').toBe(fallback);
    return fallback;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FocusProbeComponent] });
    fixture = TestBed.createComponent(FocusProbeComponent);
    probe = fixture.componentInstance;
    fixture.detectChanges();
    elsewhere = document.body.appendChild(document.createElement('button'));
    elsewhere.type = 'button';
  });

  afterEach(() => {
    keyup('Enter');
    elsewhere.remove();
  });

  describe('where focus lands', () => {
    it('focuses the first of its selectors once the next render has made it', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, ['.landing', '.fallback']);
      expect(document.activeElement).withContext('focus, before the render').toBe(find('.pressed'));

      probe.landed.set(true);
      render();

      expect(document.activeElement).toBe(find('.landing'));
    });

    it('falls back to the next selector while the first matches nothing', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, ['.landing', '.fallback']);
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('takes one selector on its own', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback');
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('looks under its host alone', () => {
      elsewhere.classList.add('outside');
      find('.pressed').focus();
      focusWhenRendered(probe.context, ['.outside', '.fallback']);
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('moves nothing, and stands no guard, when no selector matches', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, ['.landing', '.nowhere']);
      render();

      expect(document.activeElement).withContext('focus, where it was').toBe(find('.pressed'));
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after no hand-off').toBeFalse();
    });

    it('moves focus from wherever it is by then', () => {
      elsewhere.focus();
      focusWhenRendered(probe.context, '.fallback');
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });
  });

  describe('an element for a target', () => {
    it('focuses an element outside its host', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, elsewhere);
      render();

      expect(document.activeElement).toBe(elsewhere);
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the hand-off').toBeTrue();
    });

    it('reads a function at the render, not when the hand-off is asked for', () => {
      let target: HTMLElement | null = null;
      const read = jasmine.createSpy('target').and.callFake(() => target);
      find('.pressed').focus();
      focusWhenRendered(probe.context, read);
      expect(read).withContext('the target, read before the render').not.toHaveBeenCalled();

      target = elsewhere;
      render();

      expect(read).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(elsewhere);
    });

    it('moves nothing, and stands no guard, when the function answers no element', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, () => null);
      render();

      expect(document.activeElement).withContext('focus, where it was').toBe(find('.pressed'));
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after no hand-off').toBeFalse();
    });

    it('moves nothing, and stands no guard, when the element has left the page', () => {
      const gone = document.createElement('button');
      find('.pressed').focus();
      focusWhenRendered(probe.context, gone);
      render();

      expect(document.activeElement).withContext('focus, where it was').toBe(find('.pressed'));
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after no hand-off').toBeFalse();
    });

    it('keeps to only-if-dropped, from and prevent-scroll as a selector does', () => {
      const focused = spyOn(elsewhere, 'focus').and.callThrough();
      find('.in-origin').focus();
      focusWhenRendered(probe.context, elsewhere, { onlyIfDropped: true, from: find('.origin'), preventScroll: true });
      render();

      expect(focused).toHaveBeenCalledOnceWith({ preventScroll: true });
      expect(document.activeElement).toBe(elsewhere);

      find('.pressed').focus();
      focusWhenRendered(probe.context, () => find('.fallback'), { onlyIfDropped: true, from: find('.origin') });
      render();

      expect(document.activeElement).withContext('focus the reader put elsewhere').toBe(find('.pressed'));
    });
  });

  describe('prevent scroll', () => {
    it('focuses its landing without scrolling to it when asked', () => {
      const fallback = find('.fallback');
      const focused = spyOn(fallback, 'focus').and.callThrough();
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback', { preventScroll: true });
      render();

      expect(focused).toHaveBeenCalledOnceWith({ preventScroll: true });
      expect(document.activeElement).toBe(fallback);
    });

    it('focuses its landing plainly, the browser scrolling to it, when not asked', () => {
      const fallback = find('.fallback');
      const focused = spyOn(fallback, 'focus').and.callThrough();
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback');
      render();

      expect(focused).toHaveBeenCalledOnceWith();
      expect(document.activeElement).toBe(fallback);
    });
  });

  describe('only if dropped', () => {
    it('leaves focus the viewer has put elsewhere by then, and stands no guard', () => {
      find('.pressed').focus();
      find('.pressed').blur();
      focusWhenRendered(probe.context, '.fallback', { onlyIfDropped: true, from: find('.origin') });
      expect(document.activeElement).withContext('focus, on the document when the hand-off is asked for').toBe(document.body);

      elsewhere.focus();
      render();

      expect(document.activeElement).withContext('focus, where the viewer put it').toBe(elsewhere);
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after no hand-off').toBeFalse();
    });

    it('takes focus the render drops as it takes the pressed control away', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, ['.landing', '.fallback'], { onlyIfDropped: true });

      probe.pressedShown.set(false);
      probe.landed.set(true);
      render();

      expect((fixture.nativeElement as HTMLElement).querySelector('.pressed'))
        .withContext('the pressed control, taken away')
        .toBeNull();
      expect(document.activeElement).toBe(find('.landing'));
    });

    it('takes focus the document holds', () => {
      find('.pressed').focus();
      find('.pressed').blur();
      expect(document.activeElement).withContext('focus, on the document').toBe(document.body);

      focusWhenRendered(probe.context, '.fallback', { onlyIfDropped: true });
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('takes focus left inside the control the action was taken from', () => {
      find('.in-origin').focus();
      focusWhenRendered(probe.context, '.fallback', { onlyIfDropped: true, from: find('.origin') });
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('leaves focus inside the host but outside that control', () => {
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback', { onlyIfDropped: true, from: find('.origin') });
      render();

      expect(document.activeElement).toBe(find('.pressed'));
    });
  });

  describe('unless', () => {
    it('moves nothing, and stands no guard, when its condition holds as the render settles', () => {
      let holds = false;
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback', { unless: () => holds });

      holds = true;
      render();

      expect(document.activeElement).withContext('focus, where it was').toBe(find('.pressed'));
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after no hand-off').toBeFalse();
    });

    it('moves focus when its condition held as the hand-off was asked for and no longer does', () => {
      let holds = true;
      find('.pressed').focus();
      focusWhenRendered(probe.context, '.fallback', { unless: () => holds });

      holds = false;
      render();

      expect(document.activeElement).toBe(find('.fallback'));
    });

    it('is asked once, as the render settles, and not before', () => {
      const unless = jasmine.createSpy('unless').and.returnValue(false);
      focusWhenRendered(probe.context, '.fallback', { unless });
      expect(unless).withContext('before the render').not.toHaveBeenCalled();

      render();

      expect(unless).toHaveBeenCalledTimes(1);
    });
  });

  describe('a key held through the hand-off', () => {
    it('cancels the repeats of an Enter or a Space, ahead of the control\'s own listeners', () => {
      const fallback = handOff();
      const heard = jasmine.createSpy('the control\'s own keydown');
      fallback.addEventListener('keydown', heard);
      const clicked = jasmine.createSpy('the control\'s click');
      fallback.addEventListener('click', clicked);

      for (const n of [1, 2, 3]) {
        expect(pressKey(fallback, 'Enter', { repeat: true }).defaultPrevented)
          .withContext(`Enter's repeat ${n}, cancelled`)
          .toBeTrue();
        expect(pressKey(fallback, ' ', { repeat: true }).defaultPrevented)
          .withContext(`Space's repeat ${n}, cancelled`)
          .toBeTrue();
      }
      expect(heard).withContext('the control\'s own keydown').not.toHaveBeenCalled();
      expect(clicked).withContext('presses').not.toHaveBeenCalled();
    });

    it('lets go once the key comes up', () => {
      handOff();
      keyup('Enter');

      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the key came up').toBeFalse();
    });

    it('lets go on a fresh press, and leaves that press alone', () => {
      handOff();

      expect(keydown(' ', false).defaultPrevented).withContext('a fresh Space').toBeFalse();
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the fresh press').toBeFalse();
    });

    it('passes any other key, and keeps standing through it', () => {
      handOff();

      expect(keydown('Shift', false).defaultPrevented).withContext('a fresh Shift').toBeFalse();
      expect(keydown('Shift', true).defaultPrevented).withContext('a held Shift').toBeFalse();
      keyup('Shift');
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after Shift').toBeTrue();
    });

    it('stands one guard however many hand-offs arm it', () => {
      const added = spyOn(window, 'addEventListener').and.callThrough();
      const removed = spyOn(window, 'removeEventListener').and.callThrough();
      handOff();
      handOff();
      handOff();

      const capturing = (options: unknown): boolean =>
        options === true || (typeof options === 'object' && (options as AddEventListenerOptions | null)?.capture === true);
      const listening = (spy: jasmine.Spy, type: string): number =>
        spy.calls.allArgs().filter(([each, , options]) => each === type && capturing(options)).length;
      for (const type of ['keydown', 'keyup']) {
        expect(listening(added, type) - listening(removed, type)).withContext(`${type} listeners standing`).toBe(1);
      }
    });
  });

  describe('a key held through a press that hands no focus on', () => {
    it('cancels the repeats of an Enter or a Space where focus already stands, and moves no focus', () => {
      const pressed = find('.pressed');
      pressed.focus();
      const clicked = jasmine.createSpy('the control\'s click');
      pressed.addEventListener('click', clicked);

      dropRepeatsOfHeldKey(probe.context);

      expect(document.activeElement).withContext('focus, where it stood').toBe(pressed);
      for (const n of [1, 2, 3]) {
        expect(pressKey(pressed, 'Enter', { repeat: true }).defaultPrevented)
          .withContext(`Enter's repeat ${n}, cancelled`)
          .toBeTrue();
        expect(pressKey(pressed, ' ', { repeat: true }).defaultPrevented)
          .withContext(`Space's repeat ${n}, cancelled`)
          .toBeTrue();
      }
      expect(clicked).withContext('presses').not.toHaveBeenCalled();
    });

    it('lets go once the key comes up, and on a fresh press', () => {
      dropRepeatsOfHeldKey(probe.context);
      keyup('Enter');
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the key came up').toBeFalse();

      dropRepeatsOfHeldKey(probe.context);
      expect(keydown('Enter', false).defaultPrevented).withContext('a fresh Enter').toBeFalse();
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the fresh press').toBeFalse();
    });

    it('stands nothing once its component is gone', () => {
      fixture.destroy();

      expect(() => dropRepeatsOfHeldKey(probe.context)).not.toThrow();
      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, with no guard standing').toBeFalse();
    });
  });

  describe('once its component is gone', () => {
    it('asks for no render, and throws nothing', () => {
      fixture.destroy();

      expect(() => focusWhenRendered(probe.context, '.fallback')).not.toThrow();
    });

    it('cancels a hand-off the render had yet to run', () => {
      const landing = document.body.appendChild(document.createElement('button'));
      landing.className = 'detached-landing';
      try {
        elsewhere.focus();
        focusWhenRendered({ ...probe.context, host: document.body }, '.detached-landing');
        fixture.destroy();
        TestBed.tick();

        expect(document.activeElement).withContext('focus, where it was').toBe(elsewhere);
      } finally {
        landing.remove();
      }
    });

    it('lets go of the guard its hand-off stood', () => {
      handOff();
      fixture.destroy();

      expect(keydown('Enter', true).defaultPrevented).withContext('a repeat, after the component went').toBeFalse();
    });
  });
});

/**
 * A page in a scroll port of 200px whose top 40px a header covers
 * (`scroll-padding-top`): a heading and a control at its top, and 600px
 * down a section that draws a Retry, or, once its read has landed, a
 * control of its own.
 */
@Component({
  standalone: true,
  template: `
    <div class="port" style="height: 200px; overflow-y: auto; scroll-padding-top: 40px; position: relative">
      <h1 class="title" tabindex="-1" style="margin: 0; height: 30px">Title</h1>
      <button type="button" class="far-landing" style="display: block; height: 20px">Far</button>
      <div style="height: 600px"></div>
      <section class="read" style="display: block; height: 60px">
        @if (failed()) {
          <button type="button" class="retry" style="display: block; height: 20px">Retry</button>
        } @else {
          <button type="button" class="near-landing" style="display: block; height: 20px">Near</button>
        }
      </section>
      <div style="height: 600px"></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
class HeldPageComponent {
  readonly failed = signal(true);
  readonly context: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
}

/**
 * The same port over a page whose failed state is a direct child of the
 * page's own container, as the dashboard's period failure is: once the
 * Retry has left, the nearest thing still standing around it is the whole
 * page, some of which is in view wherever the reader has scrolled to.
 */
@Component({
  standalone: true,
  template: `
    <div class="port" style="height: 200px; overflow-y: auto; scroll-padding-top: 40px; position: relative">
      <div class="page-container" style="display: block">
        <h1 class="title" tabindex="-1" style="margin: 0; height: 30px">Title</h1>
        <button type="button" class="far-landing" style="display: block; height: 20px">Far</button>
        <div style="height: 600px"></div>
        @if (failed()) {
          <button type="button" class="retry" style="display: block; height: 20px">Retry</button>
        }
        @if (!reading()) {
          <div class="below" style="height: 1200px"></div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
class HeldContainerPageComponent {
  readonly failed = signal(true);
  readonly reading = signal(false);
  readonly context: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
}

describe('holdFocusWhenRendered', () => {
  let fixture: ComponentFixture<HeldPageComponent>;
  let page: HeldPageComponent;
  let elsewhere: HTMLButtonElement;

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const found = (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
    expect(found).withContext(selector).not.toBeNull();
    return found!;
  };

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  /** Scrolls the port so the section stands `below` px under the header's band. */
  function showSection(below = 20): HTMLElement {
    const port = find('.port');
    port.scrollTop = find('.read').offsetTop - 40 - below;
    return port;
  }

  /** A press of Retry with focus on it: the hold is asked for, the read opens and the Retry leaves. */
  function pressRetry(previous: FocusHold | null = null): FocusHold {
    find('.retry').focus();
    const hold = holdFocusWhenRendered(page.context, '.title', previous);
    page.failed.set(false);
    render();
    return hold;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HeldPageComponent] });
    fixture = TestBed.createComponent(HeldPageComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
    elsewhere = document.body.appendChild(document.createElement('button'));
    elsewhere.type = 'button';
  });

  afterEach(() => elsewhere.remove());

  describe('the hold', () => {
    it('stands focus on the heading as the Retry leaves, without scrolling the page to it', () => {
      const port = showSection();
      const before = port.scrollTop;

      const hold = pressRetry();

      expect(document.activeElement).toBe(find('.title'));
      expect(hold.standing()).toBe(find('.title'));
      expect(port.scrollTop).withContext('the port, where it was read').toBe(before);
    });

    it('never stands when the reader held focus elsewhere at the press, and moves nothing', () => {
      elsewhere.focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      page.failed.set(false);
      render();

      expect(document.activeElement).toBe(elsewhere);
      expect(hold.standing()).toBeNull();
    });

    it('stands at once for a press made with focus already on the heading, as after a tap that focused no button', () => {
      const title = find('.title');
      title.focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      page.failed.set(false);
      render();

      expect(hold.standing()).toBe(title);

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();
      expect(document.activeElement).toBe(find('.near-landing'));
    });

    it('is let go the first time focus leaves the heading, and stays let go when the reader comes back', () => {
      const hold = pressRetry();

      elsewhere.focus();
      expect(hold.standing()).withContext('once focus left the heading').toBeNull();
      find('.title').focus();
      expect(hold.standing()).withContext('with the reader back on the heading').toBeNull();
    });

    it('is let go by a pointer pressed on the heading it stands on, which moves no focus and so fires no focusout', () => {
      const hold = pressRetry();
      const title = find('.title');

      title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

      expect(document.activeElement).toBe(title);
      expect(hold.standing()).toBeNull();
    });

    it('is let go by a pointer pressed on something inside the heading', () => {
      const hold = pressRetry();
      const inside = find('.title').appendChild(document.createElement('span'));

      inside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

      expect(hold.standing()).toBeNull();
    });

    it('is not let go by a pointer pressed anywhere else', () => {
      const hold = pressRetry();

      find('.port').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

      expect(hold.standing()).toBe(find('.title'));
    });

    it('is not let go by a window that loses focus, which leaves the heading the active element', () => {
      const hold = pressRetry();
      const title = find('.title');

      title.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));

      expect(document.activeElement).toBe(title);
      expect(hold.standing()).toBe(title);
    });

    it('is not let go by focus leaving something inside the heading', () => {
      const hold = pressRetry();
      const title = find('.title');
      const inside = title.appendChild(document.createElement('span'));

      inside.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));

      expect(hold.standing()).toBe(title);
    });

    it('releases the hold of the press before', () => {
      const first = pressRetry();
      page.failed.set(true);
      render();

      const second = pressRetry(first);

      expect(first.standing()).toBeNull();
      expect(second.standing()).toBe(find('.title'));
    });

    it('moves nothing when it is released before its render', () => {
      find('.retry').focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      hold.release();
      page.failed.set(false);
      render();

      expect(document.activeElement).not.toBe(find('.title'));
      expect(hold.standing()).toBeNull();
    });

    it('stands nothing once its component is gone', () => {
      const hold = pressRetry();
      fixture.destroy();

      expect(hold.standing()).toBeNull();
    });

    it('stands nothing where its heading is not on the page', () => {
      find('.retry').focus();
      const hold = holdFocusWhenRendered(page.context, '.no-such-heading');
      page.failed.set(false);
      render();

      expect(hold.standing()).toBeNull();
    });
  });

  describe('the landing that ends it', () => {
    it('moves focus on from the heading the hold stood it on, and releases the hold', () => {
      showSection();
      const hold = pressRetry();

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(find('.near-landing'));
      expect(hold.standing()).toBeNull();
    });

    it('moves focus on when the hold and the landing are queued for one render, as a read that answers at once queues them', () => {
      find('.retry').focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      page.failed.set(false);
      render();

      expect(document.activeElement).toBe(find('.near-landing'));
    });

    it('leaves a reader who left the heading and came back to it', () => {
      const hold = pressRetry();
      elsewhere.focus();
      find('.title').focus();

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(find('.title'));
    });

    it('leaves a reader who held focus elsewhere at the press and went to the heading while the read was out', () => {
      elsewhere.focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      page.failed.set(false);
      render();
      find('.title').focus();

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(find('.title'));
    });

    it('leaves a reader who pressed a pointer on the heading the hold had already focused', () => {
      const hold = pressRetry();
      const title = find('.title');
      title.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(title);
    });

    it('leaves a reader who went from the heading to another control', () => {
      const hold = pressRetry();
      elsewhere.focus();

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(elsewhere);
    });

    it('releases the hold when it moves nothing, so a later landing does not move the heading either', () => {
      const hold = pressRetry();

      focusWhenRendered(page.context, '.no-such-landing', { onlyIfDropped: true, held: hold });
      render();
      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(find('.title'));
    });
  });

  describe('a landing out of view', () => {
    it('is focused in place, the page left where it was, while the place of the press is in view', () => {
      const port = showSection();
      const hold = pressRetry();
      const before = port.scrollTop;
      const far = find('.far-landing');
      const focused = spyOn(far, 'focus').and.callThrough();

      focusWhenRendered(page.context, '.far-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(far);
      expect(focused).toHaveBeenCalledOnceWith({ preventScroll: true });
      expect(port.scrollTop).withContext('the port, where the reader was reading').toBe(before);
    });

    it('is scrolled to, as any focus is, once the reader has scrolled away from the place of the press', () => {
      const port = showSection();
      const hold = pressRetry();
      port.scrollTop = port.scrollHeight;
      const far = find('.far-landing');
      const focused = spyOn(far, 'focus').and.callThrough();

      focusWhenRendered(page.context, '.far-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(document.activeElement).toBe(far);
      expect(focused).toHaveBeenCalledOnceWith();
      expect(port.scrollTop).withContext('the port, taken to the landing').toBeLessThan(100);
    });

    it('is scrolled to when the place of the press stands under the header\'s band', () => {
      showSection();
      const hold = pressRetry();
      const port = showSection(-70);
      const far = find('.far-landing');
      const focused = spyOn(far, 'focus').and.callThrough();
      expect(hold.pressInView()).toBeFalse();

      focusWhenRendered(page.context, '.far-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(focused).toHaveBeenCalledOnceWith();
      expect(port.scrollTop).toBeLessThan(100);
    });

    it('places a press that held no focus under the host on the host itself', () => {
      showSection();
      elsewhere.focus();
      const hold = holdFocusWhenRendered(page.context, '.title');
      elsewhere.blur();

      expect(hold.pressInView()).withContext('the host, some of it in view').toBeTrue();
    });
  });

  describe('a press whose control leaves a whole page around it', () => {
    let tall: ComponentFixture<HeldContainerPageComponent>;
    let port: HTMLElement;
    let far: HTMLElement;

    const within = <T extends HTMLElement = HTMLElement>(selector: string): T =>
      (tall.nativeElement as HTMLElement).querySelector<T>(selector)!;

    function settle(): void {
      tall.detectChanges();
      TestBed.tick();
    }

    function pressItsRetry(): FocusHold {
      const retry = within('.retry');
      port.scrollTop = retry.offsetTop - 60;
      retry.focus({ preventScroll: true });
      const hold = holdFocusWhenRendered(tall.componentInstance.context, '.title');
      tall.componentInstance.failed.set(false);
      settle();
      return hold;
    }

    beforeEach(() => {
      tall = TestBed.createComponent(HeldContainerPageComponent);
      tall.detectChanges();
      port = within('.port');
      far = within('.far-landing');
    });

    it('is still placed where the Retry stood, and a landing out of view is focused in place while that spot is in view', () => {
      const hold = pressItsRetry();
      const before = port.scrollTop;
      const focused = spyOn(far, 'focus').and.callThrough();
      expect(within('.retry')).withContext('the Retry, gone with the failure').toBeNull();
      expect(hold.pressInView()).toBeTrue();

      focusWhenRendered(tall.componentInstance.context, '.far-landing', { onlyIfDropped: true, held: hold });
      settle();

      expect(focused).toHaveBeenCalledOnceWith({ preventScroll: true });
      expect(port.scrollTop).withContext('the port, where the reader was reading').toBe(before);
    });

    it('is out of view once the reader has scrolled two screens on, though the page around it still meets the port', () => {
      const hold = pressItsRetry();
      port.scrollTop += 400;
      const focused = spyOn(far, 'focus').and.callThrough();
      expect(inView(within('.page-container'))).withContext('the page container, some of it in view').toBeTrue();
      expect(hold.pressInView()).toBeFalse();

      focusWhenRendered(tall.componentInstance.context, '.far-landing', { onlyIfDropped: true, held: hold });
      settle();

      expect(document.activeElement).toBe(far);
      expect(focused).toHaveBeenCalledOnceWith();
      expect(port.scrollTop).withContext('the port, taken to the landing').toBeLessThan(100);
    });

    it('is out of view once the spot has passed under the header\'s band', () => {
      const hold = pressItsRetry();
      port.scrollTop += 45;

      expect(hold.pressInView()).toBeFalse();
    });

    it('is still in view when the page, shorter while its read is out, pulls the port up as the Retry leaves: the reader scrolled nothing', () => {
      const retry = within('.retry');
      port.scrollTop = retry.offsetTop - 60;
      const pressedAt = port.scrollTop;
      retry.focus({ preventScroll: true });
      const hold = holdFocusWhenRendered(tall.componentInstance.context, '.title');
      tall.componentInstance.failed.set(false);
      tall.componentInstance.reading.set(true);
      settle();
      expect(port.scrollTop).withContext('the port, pulled up by a page that got shorter').toBeLessThan(pressedAt);

      expect(hold.pressInView()).toBeTrue();

      tall.componentInstance.reading.set(false);
      settle();
      port.scrollTop += 400;
      expect(hold.pressInView()).withContext('once the reader scrolled on').toBeFalse();
    });

    it('is in view again for a reader who scrolled away and came back', () => {
      const hold = pressItsRetry();
      port.scrollTop += 400;
      port.scrollTop -= 400;

      expect(hold.pressInView()).toBeTrue();
    });
  });

  describe('a landing in view', () => {
    it('is focused plainly, as it was before, whatever the hold', () => {
      showSection();
      const hold = pressRetry();
      const near = find('.near-landing');
      const focused = spyOn(near, 'focus').and.callThrough();

      focusWhenRendered(page.context, '.near-landing', { onlyIfDropped: true, held: hold });
      render();

      expect(focused).toHaveBeenCalledOnceWith();
    });

    it('is focused plainly with no hold at all, in view or out', () => {
      showSection();
      find('.retry').focus();
      const far = find('.far-landing');
      const focused = spyOn(far, 'focus').and.callThrough();

      focusWhenRendered(page.context, '.far-landing');
      render();

      expect(focused).toHaveBeenCalledOnceWith();
    });
  });

  describe('inView', () => {
    it('answers true for an element any part of which stands in the port under the header\'s band', () => {
      showSection();

      expect(inView(find('.read'))).toBeTrue();
      expect(inView(find('.retry'))).toBeTrue();
    });

    it('answers false for an element above the port, below it, and under the band the header covers', () => {
      const port = showSection();
      expect(inView(find('.far-landing'))).withContext('above the port').toBeFalse();

      port.scrollTop = 0;
      expect(inView(find('.read'))).withContext('below the port').toBeFalse();
      expect(inView(find('.title'))).withContext('the heading, its 30px under a band of 40px').toBeFalse();
      expect(inView(find('.far-landing'))).withContext('the control from 30px to 50px, part of it under the band').toBeTrue();
    });

    it('answers false for an element that draws no box', () => {
      const hidden = find('.read').appendChild(document.createElement('button'));
      hidden.style.display = 'none';
      showSection();

      expect(inView(hidden)).toBeFalse();
    });
  });
});

describe('holdsFocus', () => {
  let region: HTMLElement;
  let inside: HTMLButtonElement;
  let outside: HTMLButtonElement;

  beforeEach(() => {
    region = document.body.appendChild(document.createElement('div'));
    region.tabIndex = -1;
    inside = region.appendChild(document.createElement('button'));
    outside = document.body.appendChild(document.createElement('button'));
  });

  afterEach(() => {
    region.remove();
    outside.remove();
  });

  it('answers true for focus on the region and for focus inside it', () => {
    region.focus();
    expect(holdsFocus(region)).toBeTrue();
    inside.focus();
    expect(holdsFocus(region)).toBeTrue();
  });

  it('answers false for focus outside it, on the document, and for no region', () => {
    outside.focus();
    expect(holdsFocus(region)).toBeFalse();
    outside.blur();
    expect(holdsFocus(region)).toBeFalse();
    inside.focus();
    expect(holdsFocus(null)).toBeFalse();
  });
});

describe('pageHeadingOf', () => {
  let page: HTMLElement;

  beforeEach(() => {
    page = document.body.appendChild(document.createElement('div'));
    page.innerHTML = `
      <section class="one-page">
        <header><h1 class="page-title" tabindex="-1">One page</h1></header>
        <div class="tab-body"><div class="nested-host"></div></div>
      </section>
      <section class="other-page">
        <h1 class="page-title" tabindex="-1">Another page</h1>
        <div class="other-host"></div>
      </section>
      <section class="no-page">
        <h1>Not a page heading</h1>
        <div class="lone-host"></div>
      </section>
    `;
  });

  afterEach(() => page.remove());

  const at = (selector: string): HTMLElement => page.querySelector<HTMLElement>(selector)!;

  it('answers the heading of the page a nested host sits in', () => {
    expect(pageHeadingOf(at('.nested-host'))).toBe(at('.one-page h1'));
    expect(pageHeadingOf(at('.other-host'))).toBe(at('.other-page h1'));
  });

  it('answers the heading a host draws itself', () => {
    expect(pageHeadingOf(at('.one-page'))).toBe(at('.one-page h1'));
  });

  it('answers null outside a page', () => {
    at('.one-page').remove();
    at('.other-page').remove();

    expect(pageHeadingOf(at('.lone-host'))).toBeNull();
  });

  it('answers null for a host that is on no page at all', () => {
    expect(pageHeadingOf(document.createElement('div'))).toBeNull();
  });

  it('does not reach from an overlay to the page behind it', () => {
    const overlay = page.appendChild(document.createElement('div'));
    overlay.className = 'cdk-overlay-container';
    const inDialog = overlay.appendChild(document.createElement('div'));

    expect(pageHeadingOf(inDialog)).toBeNull();
  });

  it("does not answer an overlay's page title to a host on the page beside it", () => {
    const overlay = document.body.insertBefore(document.createElement('div'), page);
    overlay.className = 'cdk-overlay-container';
    overlay.innerHTML = '<div class="dialog"><h1 class="page-title" tabindex="-1">In a dialog</h1><div class="in-dialog"></div></div>';
    at('.one-page').remove();
    at('.other-page').remove();
    try {
      expect(pageHeadingOf(at('.lone-host'))).withContext('a host on the page').toBeNull();
      expect(pageHeadingOf(overlay.querySelector<HTMLElement>('.in-dialog')!))
        .withContext('a host in the dialog')
        .toBe(overlay.querySelector('h1'));
    } finally {
      overlay.remove();
    }
  });

  it("stops at the shell's wrapper of the routed page, and answers no page title standing outside it", () => {
    const shell = page.appendChild(document.createElement('div'));
    shell.innerHTML = `
      <h1 class="page-title" tabindex="-1">Outside the routed page</h1>
      <div class="content-wrapper"><div class="routed"><div class="routed-host"></div></div></div>
    `;
    at('.one-page').remove();
    at('.other-page').remove();

    expect(pageHeadingOf(at('.routed-host'))).toBeNull();

    at('.routed').insertAdjacentHTML('afterbegin', '<h1 class="page-title" tabindex="-1">The routed page</h1>');

    expect(pageHeadingOf(at('.routed-host'))).toBe(at('.routed h1'));
  });
});
