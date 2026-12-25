import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip, MatTooltipModule } from '@angular/material/tooltip';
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
});
