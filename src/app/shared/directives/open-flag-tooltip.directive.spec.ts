import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltip, MatTooltipDefaultOptions, MatTooltipModule } from '@angular/material/tooltip';
import {
  accessibleDescription,
  accessibleName,
  pressKey,
  provideNoMotion,
  runAxe,
  summarizeViolations,
} from '../../core/services/testing';
import { OpenFlagTooltipDirective } from './open-flag-tooltip.directive';

/**
 * A chip as the review card's date button is built: a button named by its
 * `aria-label`, the flag a hidden icon in an `@if` arm with a bound
 * `[matTooltip]`, a plain glyph in the other arm, under an OnPush host.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatTooltipModule, OpenFlagTooltipDirective],
  template: `
    <button type="button" class="before">Before</button>
    <button type="button" class="chip" appOpenFlagTooltip [attr.aria-label]="name()">
      @if (flagged()) {
        <mat-icon
          class="verify-flag"
          [matTooltip]="sentence()"
          matTooltipPosition="above"
          aria-hidden="true"
        >error_outline</mat-icon>
      } @else {
        <mat-icon aria-hidden="true">calendar_today</mat-icon>
      }
      <span>12 March</span>
    </button>
    <button type="button" class="after">After</button>
  `,
})
class ChipHost {
  readonly flagged = signal(true);
  readonly sentence = signal('Check this date');
  readonly name = computed(() =>
    this.flagged() ? `${this.sentence()}. 12 March, tap to pick another day` : '12 March, tap to pick another day'
  );
}

/** A control that holds one flag or the other, never none: each arm of the `@if` draws its own. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatTooltipModule, OpenFlagTooltipDirective],
  template: `
    <button type="button" class="chip" appOpenFlagTooltip>
      @if (missing()) {
        <mat-icon class="verify-flag" matTooltip="Pick a date" aria-hidden="true">event_busy</mat-icon>
      } @else {
        <mat-icon class="verify-flag" matTooltip="Check this date" aria-hidden="true">error_outline</mat-icon>
      }
    </button>
  `,
})
class SwapHost {
  readonly missing = signal(true);
}

/**
 * A type group as the transaction form's is built: each segment a
 * `mat-button-toggle` that carries the attribute and names its inner button
 * through the `aria-label` input, the flag in the checked segment's `@if`
 * arm, under an OnPush host.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonToggleModule, MatIconModule, MatTooltipModule, OpenFlagTooltipDirective],
  template: `
    <mat-button-toggle-group [value]="type()" (change)="choose($event.value)" aria-label="Type">
      <mat-button-toggle value="expense" class="expense" appOpenFlagTooltip [aria-label]="label('expense')">
        @if (flags('expense')) {
          <mat-icon
            class="verify-flag"
            [matTooltip]="sentence"
            matTooltipPosition="above"
            aria-hidden="true"
          >error_outline</mat-icon>
        } @else {
          <mat-icon>trending_down</mat-icon>
        }
        <span>Expense</span>
      </mat-button-toggle>
      <mat-button-toggle value="income" class="income" appOpenFlagTooltip [aria-label]="label('income')">
        @if (flags('income')) {
          <mat-icon
            class="verify-flag"
            [matTooltip]="sentence"
            matTooltipPosition="above"
            aria-hidden="true"
          >error_outline</mat-icon>
        } @else {
          <mat-icon>trending_up</mat-icon>
        }
        <span>Income</span>
      </mat-button-toggle>
    </mat-button-toggle-group>
  `,
})
class ToggleHost {
  readonly sentence = 'Check the type';
  readonly type = signal<'expense' | 'income'>('expense');
  readonly doubted = signal(true);

  flags(type: 'expense' | 'income'): boolean {
    return this.doubted() && this.type() === type;
  }

  label(type: 'expense' | 'income'): string {
    const word = type === 'expense' ? 'Expense' : 'Income';
    return this.flags(type) ? `${this.sentence}. ${word}` : word;
  }

  choose(type: 'expense' | 'income'): void {
    this.type.set(type);
    this.doubted.set(false);
  }
}

/**
 * A control that holds two elements a keyboard can reach beside its flag,
 * as none of the five sites does: a group that carries the attribute, the
 * flag a hidden icon in an `@if` arm, under an OnPush host.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatTooltipModule, OpenFlagTooltipDirective],
  template: `
    <div role="group" class="pair" appOpenFlagTooltip aria-label="Check this date. Pair">
      @if (flagged()) {
        <mat-icon
          class="verify-flag"
          [matTooltip]="sentence"
          matTooltipPosition="above"
          aria-hidden="true"
        >error_outline</mat-icon>
      }
      <button type="button" class="first">First</button>
      <button type="button" class="second">Second</button>
    </div>
    <button type="button" class="outside">Outside</button>
  `,
})
class PairHost {
  readonly sentence = 'Check this date';
  readonly flagged = signal(true);
}

describe('OpenFlagTooltipDirective', () => {
  const surfaces = () => Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface'));

  /** Waits, a short while at most, for a condition a timer settles: a tooltip opens and closes after one. */
  async function until(done: () => boolean): Promise<void> {
    const deadline = Date.now() + 2000;
    while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  }

  /** Lets every timer a tooltip could have started pass, for a case that expects none to open. */
  async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    await fixture.whenStable();
    for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 10));
    fixture.detectChanges();
  }

  /** Focuses `target` as a key press does: the browser draws its focus indicator. */
  function focusByKeyboard(target: HTMLElement): void {
    TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
    expect(document.activeElement).withContext('focus took').toBe(target);
    expect(target.matches(':focus-visible')).withContext('the focus indicator shows, as after a key press').toBeTrue();
  }

  /**
   * Focuses `target` as a tap leaves it, with no focus indicator drawn.
   * Karma's events are untrusted and never reach the browser's own heuristic,
   * so `focusVisible: false` gives the control the state a tap leaves it in,
   * as header.component.spec.ts stages one.
   */
  function focusAsAfterATap(target: HTMLElement): void {
    const noIndicator: FocusOptions = { focusVisible: false };
    TestBed.inject(FocusMonitor).focusVia(target, 'touch', noIndicator);
    expect(document.activeElement).withContext('focus took').toBe(target);
    expect(target.matches(':focus-visible')).withContext('no focus indicator, as after a tap').toBeFalse();
  }

  /**
   * Sends `target` one finger's touch event as a browser does, bubbling and
   * cancelable unless told otherwise. An event's `timeStamp` is the moment it
   * was made and cannot be passed in, so a case that needs a press of an
   * exact length gives `at`, and the event answers that for its own
   * `timeStamp`, the one reading the directive takes of time. Chrome sends
   * no click after a scripted touch, so what a case can read is whether the
   * lift's default, that click, was prevented.
   */
  function touch(
    target: Element,
    type: 'touchstart' | 'touchend' | 'touchcancel',
    at?: number,
    cancelable = true
  ): TouchEvent {
    const finger = new Touch({ identifier: 1, target, clientX: 4, clientY: 4 });
    const down = type === 'touchstart' ? [finger] : [];
    const event = new TouchEvent(type, {
      bubbles: true,
      cancelable,
      composed: true,
      touches: down,
      targetTouches: down,
      changedTouches: [finger],
    });
    if (at !== undefined) Object.defineProperty(event, 'timeStamp', { value: at });
    target.dispatchEvent(event);
    return event;
  }

  /** The fixture's render, with the render hooks `detectChanges` alone leaves unrun. */
  function render(fixture: ComponentFixture<unknown>): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNoMotion()] });
  });

  afterEach(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelectorAll('.cdk-overlay-container').forEach(container => container.replaceChildren());
  });

  describe('on a button that holds its flag in an @if arm', () => {
    let fixture: ComponentFixture<ChipHost>;
    let host: ChipHost;

    const chip = () => (fixture.nativeElement as HTMLElement).querySelector('.chip') as HTMLButtonElement;
    const before = () => (fixture.nativeElement as HTMLElement).querySelector('.before') as HTMLButtonElement;
    const after = () => (fixture.nativeElement as HTMLElement).querySelector('.after') as HTMLButtonElement;
    const tip = () => fixture.debugElement.query(By.css('.verify-flag')).injector.get(MatTooltip);

    beforeEach(() => {
      fixture = TestBed.createComponent(ChipHost);
      host = fixture.componentInstance;
      render(fixture);
    });

    it('opens the flag\'s sentence when a focus that draws an indicator reaches the control', async () => {
      const flag = tip();
      expect(flag._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

      focusByKeyboard(chip());
      await until(() => flag._isTooltipVisible());
      render(fixture);

      expect(flag._isTooltipVisible()).withContext('the sentence, open').toBeTrue();
      expect(surfaces().map(surface => surface.textContent?.trim())).toEqual(['Check this date']);
    });

    it('stays shut for a focus that draws no indicator, as a tap leaves one', async () => {
      const flag = tip();

      focusAsAfterATap(chip());
      await settle(fixture);

      expect(flag._isTooltipVisible()).toBeFalse();
      expect(surfaces()).toEqual([]);
    });

    it('closes when focus leaves the control', async () => {
      const flag = tip();
      focusByKeyboard(chip());
      await until(() => flag._isTooltipVisible());
      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();

      focusByKeyboard(after());
      await until(() => surfaces().length === 0);

      expect(flag._isTooltipVisible()).withContext('the sentence, closed').toBeFalse();
      expect(surfaces()).withContext('no surface left in the overlay').toEqual([]);
    });

    it('closes on Escape, focus staying on the control and the key going no further', async () => {
      const flag = tip();
      focusByKeyboard(chip());
      await until(() => flag._isTooltipVisible());
      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();
      const heard: string[] = [];
      const listen = (event: KeyboardEvent) => heard.push(event.key);
      document.addEventListener('keydown', listen);

      const keydown = pressKey(chip(), 'Escape', { legacyKeyCode: true });
      document.removeEventListener('keydown', listen);
      await until(() => surfaces().length === 0);

      expect(flag._isTooltipVisible()).withContext('the sentence, closed').toBeFalse();
      expect(surfaces()).toEqual([]);
      expect(document.activeElement).withContext('focus stays on the control').toBe(chip());
      expect(keydown.defaultPrevented).withContext('the press is spent on the sentence').toBeTrue();
      expect(heard).withContext("the document's own Escape listeners hear nothing").toEqual([]);

      await settle(fixture);
      expect(flag._isTooltipVisible()).withContext('and it stays closed while focus rests').toBeFalse();
    });

    it('opens a flag that arrives while focus rests on the control, and lets go of one that leaves', async () => {
      host.flagged.set(false);
      render(fixture);
      focusByKeyboard(chip());
      await settle(fixture);
      expect(surfaces()).withContext('no flag, no sentence').toEqual([]);

      host.flagged.set(true);
      render(fixture);
      const flag = tip();
      await until(() => flag._isTooltipVisible());

      expect(flag.message).withContext("the arrived flag's bound message").toBe('Check this date');
      expect(flag._isTooltipVisible()).withContext('the arrived flag, open').toBeTrue();
      expect(document.activeElement).withContext('focus never moved').toBe(chip());

      host.flagged.set(false);
      render(fixture);
      await until(() => surfaces().length === 0);

      expect(surfaces()).withContext('the sentence leaves with its flag').toEqual([]);
      expect(document.activeElement).withContext('focus still on the control').toBe(chip());
    });

    it('leaves an arriving flag shut where the resting focus draws no indicator', async () => {
      host.flagged.set(false);
      render(fixture);
      focusAsAfterATap(chip());

      host.flagged.set(true);
      render(fixture);
      await settle(fixture);

      expect(tip()._isTooltipVisible()).toBeFalse();
      expect(surfaces()).toEqual([]);
    });

    it('does nothing on a control that holds no flag', async () => {
      host.flagged.set(false);
      render(fixture);

      focusByKeyboard(chip());
      await settle(fixture);
      focusByKeyboard(before());
      await settle(fixture);

      expect(surfaces()).toEqual([]);
      expect(fixture.debugElement.queryAll(By.directive(MatTooltip))).withContext('no tooltip on the plain glyph').toEqual([]);
    });

    it('gives the control no aria-describedby and leaves its name as it was, the sentence shut or open', async () => {
      const flag = tip();
      const name = 'Check this date. 12 March, tap to pick another day';
      expect(accessibleName(chip())).withContext('the name, shut').toBe(name);
      expect(chip().hasAttribute('aria-describedby')).withContext('no description, shut').toBeFalse();

      focusByKeyboard(chip());
      await until(() => flag._isTooltipVisible());
      render(fixture);

      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();
      expect(accessibleName(chip())).withContext('the name, open').toBe(name);
      expect(chip().hasAttribute('aria-describedby')).withContext('no description, open').toBeFalse();
      expect(accessibleDescription(chip())).withContext('nothing the name read is read again').toBe('');
      expect(chip().tabIndex).withContext('one tab stop, the control').toBe(0);
      expect(chip().querySelector('[tabindex]')).withContext('nothing in the control takes focus').toBeNull();
    });

    it('passes axe with the sentence open', async () => {
      const flag = tip();
      focusByKeyboard(chip());
      await until(() => flag._isTooltipVisible());
      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();

      const results = await runAxe(fixture.nativeElement as HTMLElement);

      expect(summarizeViolations(results)).toEqual([]);
    });
  });

  describe('on a mat-button-toggle, whose inner button takes the focus', () => {
    let fixture: ComponentFixture<ToggleHost>;

    const segment = (type: 'expense' | 'income') =>
      (fixture.nativeElement as HTMLElement).querySelector(`mat-button-toggle.${type}`) as HTMLElement;
    const inner = (type: 'expense' | 'income') => segment(type).querySelector('button') as HTMLButtonElement;
    const tip = () => fixture.debugElement.query(By.css('.verify-flag')).injector.get(MatTooltip);

    beforeEach(() => {
      fixture = TestBed.createComponent(ToggleHost);
      render(fixture);
    });

    it("opens the checked segment's flag from its inner button", async () => {
      const flag = tip();
      expect(segment('expense').querySelector('.verify-flag')).withContext('the flag stands in the checked segment').not.toBeNull();

      focusByKeyboard(inner('expense'));
      await until(() => flag._isTooltipVisible());
      render(fixture);

      expect(flag._isTooltipVisible()).toBeTrue();
      expect(surfaces().map(surface => surface.textContent?.trim())).toEqual(['Check the type']);
      expect(accessibleName(inner('expense'))).withContext("the inner button's name, unchanged").toBe('Check the type. Expense');
      expect(inner('expense').hasAttribute('aria-describedby')).withContext('no description on the inner button').toBeFalse();
      expect(segment('expense').hasAttribute('aria-describedby')).withContext('none on the segment').toBeFalse();
    });

    it('takes the sentence away with the flag when an arrow key checks the other segment', async () => {
      const flag = tip();
      focusByKeyboard(inner('expense'));
      await until(() => flag._isTooltipVisible());
      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();

      pressKey(inner('expense'), 'ArrowRight', { legacyKeyCode: true });
      render(fixture);
      await until(() => surfaces().length === 0);

      expect(fixture.componentInstance.type()).withContext('the arrow checked the other segment').toBe('income');
      expect((fixture.nativeElement as HTMLElement).querySelector('.verify-flag')).withContext('the flag left').toBeNull();
      expect(surfaces()).toEqual([]);
    });
  });

  describe('on a control that holds two elements the keyboard reaches', () => {
    let fixture: ComponentFixture<PairHost>;

    const button = (name: 'first' | 'second' | 'outside') =>
      (fixture.nativeElement as HTMLElement).querySelector(`.${name}`) as HTMLButtonElement;
    const tip = () => fixture.debugElement.query(By.css('.verify-flag')).injector.get(MatTooltip);

    beforeEach(() => {
      fixture = TestBed.createComponent(PairHost);
      render(fixture);
    });

    it('keeps the sentence open while focus moves from one element inside the control to the other, and closes it when focus leaves the control', async () => {
      const flag = tip();
      focusByKeyboard(button('first'));
      await until(() => flag._isTooltipVisible());
      expect(flag._isTooltipVisible()).withContext('precondition: open').toBeTrue();
      const hide = spyOn(flag, 'hide').and.callThrough();

      focusByKeyboard(button('second'));
      await settle(fixture);

      expect(hide).withContext('a move inside the control closes nothing').not.toHaveBeenCalled();
      expect(flag._isTooltipVisible()).withContext('the sentence, still open').toBeTrue();
      expect(surfaces().map(surface => surface.textContent?.trim())).toEqual(['Check this date']);

      focusByKeyboard(button('outside'));
      await until(() => surfaces().length === 0);

      expect(hide).withContext('leaving the control closes it at once').toHaveBeenCalledOnceWith(0);
      expect(flag._isTooltipVisible()).withContext('the sentence, closed').toBeFalse();
      expect(surfaces()).toEqual([]);
    });
  });

  describe('under a finger held on the flag', () => {
    /** MatTooltip's own fallback where its options name no long-press delay. */
    const LONG_PRESS = 500;

    /** MatTooltip's defaults, with the answer a phone gives it: no pointer here hovers, so it takes touches. */
    const onAPhone: MatTooltipDefaultOptions = {
      showDelay: 0,
      hideDelay: 0,
      touchendHideDelay: 1500,
      detectHoverCapability: () => false,
    };

    describe('on a button', () => {
      let fixture: ComponentFixture<ChipHost>;

      const chip = () => (fixture.nativeElement as HTMLElement).querySelector('.chip') as HTMLButtonElement;
      const flagIcon = () => chip().querySelector('.verify-flag') as HTMLElement;
      const words = () => chip().querySelector('span') as HTMLElement;
      const tip = () => fixture.debugElement.query(By.css('.verify-flag')).injector.get(MatTooltip);

      function create(options?: MatTooltipDefaultOptions): void {
        if (options) TestBed.overrideProvider(MAT_TOOLTIP_DEFAULT_OPTIONS, { useValue: options });
        fixture = TestBed.createComponent(ChipHost);
        render(fixture);
      }

      it("prevents the default of the lift that ends a press held until MatTooltip opened the sentence: the browser sends no click after such a lift, so the press that read the flag does not press its control", async () => {
        create(onAPhone);
        const flag = tip();

        const down = touch(flagIcon(), 'touchstart');
        await until(() => flag._isTooltipVisible());
        render(fixture);
        expect(flag._isTooltipVisible()).withContext("precondition: MatTooltip's own long press opened the sentence").toBeTrue();
        expect(surfaces().map(surface => surface.textContent?.trim())).toEqual(['Check this date']);
        await new Promise(resolve => setTimeout(resolve, 20));

        const lift = touch(flagIcon(), 'touchend');

        expect(lift.timeStamp - down.timeStamp).withContext('held at least the long-press delay, by the events\' own clocks').toBeGreaterThanOrEqual(LONG_PRESS);
        expect(down.defaultPrevented).withContext('the touch itself is only read').toBeFalse();
        expect(lift.defaultPrevented).withContext("the lift's default, the click after it").toBeTrue();
        expect(flag._isTooltipVisible()).withContext('the sentence stands on, MatTooltip closing it in its own time').toBeTrue();
      });

      it('lets a quick tap on the flag through, the flag being part of its control: the lift keeps its default and the browser presses the control', () => {
        create(onAPhone);

        touch(flagIcon(), 'touchstart');
        const lift = touch(flagIcon(), 'touchend');

        expect(lift.defaultPrevented).toBeFalse();
      });

      it('draws the line at the long-press delay itself: a lift one millisecond short of it keeps its default, a lift on it does not', () => {
        create();

        touch(flagIcon(), 'touchstart', 1000);
        const short = touch(flagIcon(), 'touchend', 1000 + LONG_PRESS - 1);
        touch(flagIcon(), 'touchstart', 3000);
        const held = touch(flagIcon(), 'touchend', 3000 + LONG_PRESS);

        expect(short.defaultPrevented).withContext('one millisecond short').toBeFalse();
        expect(held.defaultPrevented).withContext('the delay itself').toBeTrue();
      });

      it("reads the delay where MatTooltip reads it, the default options' touchLongPressShowDelay", () => {
        create({ ...onAPhone, touchLongPressShowDelay: 900 });

        touch(flagIcon(), 'touchstart', 1000);
        const short = touch(flagIcon(), 'touchend', 1000 + 899);
        touch(flagIcon(), 'touchstart', 3000);
        const held = touch(flagIcon(), 'touchend', 3000 + 900);

        expect(short.defaultPrevented).withContext('past the fallback, short of the delay the options name').toBeFalse();
        expect(held.defaultPrevented).withContext('the delay the options name').toBeTrue();
      });

      it("leaves a long press on the control outside the flag to the control: the lift keeps its default", () => {
        create();

        touch(words(), 'touchstart', 1000);
        const onWords = touch(words(), 'touchend', 1000 + 3 * LONG_PRESS);
        touch(chip(), 'touchstart', 5000);
        const onControl = touch(chip(), 'touchend', 5000 + 3 * LONG_PRESS);

        expect(onWords.defaultPrevented).withContext("on the control's words").toBeFalse();
        expect(onControl.defaultPrevented).withContext('on the control itself').toBeFalse();
      });

      it('does not carry a press on the flag over to a lift elsewhere in the control', () => {
        create();

        touch(flagIcon(), 'touchstart', 1000);
        const elsewhere = touch(words(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(elsewhere.defaultPrevented).toBeFalse();
      });

      it('does not carry a press that began elsewhere in the control over to a lift on the flag', () => {
        create();

        touch(words(), 'touchstart', 1000);
        const onFlag = touch(flagIcon(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(onFlag.defaultPrevented).toBeFalse();
      });

      it('prevents nothing on a control that holds no flag, a long press on its plain glyph included', () => {
        create();
        fixture.componentInstance.flagged.set(false);
        render(fixture);
        const glyph = chip().querySelector('mat-icon') as HTMLElement;

        touch(glyph, 'touchstart', 1000);
        const lift = touch(glyph, 'touchend', 1000 + 3 * LONG_PRESS);

        expect(chip().querySelector('.verify-flag')).withContext('precondition: no flag').toBeNull();
        expect(lift.defaultPrevented).toBeFalse();
      });

      it('forgets a touch the browser took away, as MatTooltip drops its timer on touchcancel: a lift after it keeps its default', () => {
        create();

        touch(flagIcon(), 'touchstart', 1000);
        touch(flagIcon(), 'touchcancel', 1100);
        const lift = touch(flagIcon(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(lift.defaultPrevented).toBeFalse();
      });

      it('counts from the last touch that landed on the flag, as MatTooltip starts its timer again on each, and spends the count on the first lift', () => {
        create();

        touch(flagIcon(), 'touchstart', 1000);
        touch(flagIcon(), 'touchstart', 1000 + LONG_PRESS - 100);
        const first = touch(flagIcon(), 'touchend', 1000 + LONG_PRESS + 100);
        const second = touch(flagIcon(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(first.defaultPrevented).withContext('200 ms after the second finger landed').toBeFalse();
        expect(second.defaultPrevented).withContext('the other finger, its count spent').toBeFalse();
      });

      it('hears nothing more of a touch whose flag left under the finger, the lift going to the removed icon, and counts afresh for the flag that comes back', () => {
        create();
        const gone = flagIcon();

        touch(gone, 'touchstart', 1000);
        fixture.componentInstance.flagged.set(false);
        render(fixture);
        const lost = touch(gone, 'touchend', 1000 + 3 * LONG_PRESS);
        fixture.componentInstance.flagged.set(true);
        render(fixture);
        touch(flagIcon(), 'touchstart', 5000);
        const tap = touch(flagIcon(), 'touchend', 5100);

        expect(gone.isConnected).withContext('precondition: the first icon left the page').toBeFalse();
        expect(flagIcon()).withContext('precondition: another icon stands for the flag that came back').not.toBe(gone);
        expect(lost.defaultPrevented).withContext('the lift on the removed icon').toBeFalse();
        expect(tap.defaultPrevented).withContext('a quick tap on the flag that came back').toBeFalse();
      });

      it('keeps no touch start once its flag left: a lift on the flag that comes back, no touch having landed on it, keeps its default', () => {
        create();
        const gone = flagIcon();

        touch(gone, 'touchstart', 1000);
        fixture.componentInstance.flagged.set(false);
        render(fixture);
        fixture.componentInstance.flagged.set(true);
        render(fixture);
        const lift = touch(flagIcon(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(flagIcon()).withContext('precondition: another icon stands for the flag that came back').not.toBe(gone);
        expect(lift.defaultPrevented).withContext('the start belonged to the flag that left').toBeFalse();
      });

      it('keeps no touch start for a flag that takes the place of the one touched, in one render: a lift on the second keeps its default', () => {
        const swap = TestBed.createComponent(SwapHost);
        const icon = () => (swap.nativeElement as HTMLElement).querySelector('.verify-flag') as HTMLElement;
        render(swap);
        const first = icon();

        touch(first, 'touchstart', 1000);
        swap.componentInstance.missing.set(false);
        render(swap);
        const lift = touch(icon(), 'touchend', 1000 + 3 * LONG_PRESS);

        expect(icon()).withContext('precondition: the second flag stands').not.toBe(first);
        expect(lift.defaultPrevented).withContext('the start belonged to the first flag').toBeFalse();
      });

      it('does not try to cancel a lift the browser will not let it cancel', () => {
        create();

        touch(flagIcon(), 'touchstart', 1000);
        const lift = new TouchEvent('touchend', { bubbles: true, cancelable: false });
        Object.defineProperty(lift, 'timeStamp', { value: 1000 + 3 * LONG_PRESS });
        const prevent = spyOn(lift, 'preventDefault').and.callThrough();
        flagIcon().dispatchEvent(lift);

        expect(prevent).not.toHaveBeenCalled();
        expect(lift.defaultPrevented).toBeFalse();
      });
    });

    describe('on a mat-button-toggle, whose inner button holds the flag', () => {
      let fixture: ComponentFixture<ToggleHost>;

      const segment = () => (fixture.nativeElement as HTMLElement).querySelector('mat-button-toggle.expense') as HTMLElement;
      const flagIcon = () => segment().querySelector('.verify-flag') as HTMLElement;

      beforeEach(() => {
        fixture = TestBed.createComponent(ToggleHost);
        render(fixture);
      });

      it("prevents the default of the lift that ends a long press on the checked segment's flag, the lift reaching the segment from inside its inner button, and of no quick tap's", () => {
        expect((segment().querySelector('button') as HTMLElement).contains(flagIcon()))
          .withContext('precondition: the flag stands inside the inner button')
          .toBeTrue();

        touch(flagIcon(), 'touchstart', 1000);
        const tap = touch(flagIcon(), 'touchend', 1100);
        touch(flagIcon(), 'touchstart', 3000);
        const lift = touch(flagIcon(), 'touchend', 3000 + LONG_PRESS);

        expect(tap.defaultPrevented).withContext('a quick tap').toBeFalse();
        expect(lift.defaultPrevented).withContext('the long press').toBeTrue();
        expect(fixture.componentInstance.type()).withContext('the type, as it was').toBe('expense');
      });

      it('leaves a long press on a segment outside its flag, and on the segment that holds none, to the group', () => {
        const label = segment().querySelector('span:not([class])') as HTMLElement;
        const other = (fixture.nativeElement as HTMLElement).querySelector('mat-button-toggle.income mat-icon') as HTMLElement;

        touch(label, 'touchstart', 1000);
        const onLabel = touch(label, 'touchend', 1000 + 3 * LONG_PRESS);
        touch(other, 'touchstart', 5000);
        const onOther = touch(other, 'touchend', 5000 + 3 * LONG_PRESS);

        expect(label.textContent).withContext("precondition: the segment's own word").toBe('Expense');
        expect(onLabel.defaultPrevented).withContext("on the flagged segment's word").toBeFalse();
        expect(onOther.defaultPrevented).withContext("on the other segment's glyph").toBeFalse();
      });
    });
  });
});
