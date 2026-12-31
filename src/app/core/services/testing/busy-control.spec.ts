import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { ThemeService } from '../theme.service';
import { BUSY_BUTTONS, busyArcRatios, expectBusyArcRecorded, expectBusyArcSeen } from './busy-control';
import { provideNoMotion } from './no-motion';
import { keepTheThemeWhereFound, paintedBackground, paintedColor, ratio } from './painted-contrast';

@Component({
  imports: [MatButtonModule, MatProgressSpinnerModule],
  template: `
    <button mat-flat-button class="seen" [attr.aria-busy]="busy()">
      @if (busy()) {
        <mat-spinner diameter="20" class="in-label-colour" [attr.tabindex]="null" aria-hidden="true" />
      }
      Save
    </button>
    <button mat-flat-button class="unseen" [attr.aria-busy]="busy()">
      @if (busy()) {
        <mat-spinner diameter="20" [attr.tabindex]="null" aria-hidden="true" />
      }
      Save
    </button>
    <button mat-flat-button class="off" disabled>
      <mat-spinner diameter="20" class="in-label-colour" [attr.tabindex]="null" aria-hidden="true" />
      Save
    </button>
    <button mat-flat-button class="determinate" disabled>
      <mat-progress-spinner mode="determinate" value="60" diameter="20" class="in-label-colour" [attr.tabindex]="null" aria-hidden="true" />
      Save
    </button>
    <button mat-flat-button class="off-focusable" disabled disabledInteractive>
      <mat-spinner diameter="20" class="in-label-colour" [attr.tabindex]="null" aria-hidden="true" />
      Save
    </button>
  `,
  styles: `
    .in-label-colour {
      --mat-progress-spinner-active-indicator-color: currentColor;
    }
  `,
})
class BusyHost {
  readonly busy = signal(false);
}

describe('the busy buttons', () => {
  keepTheThemeWhereFound();

  let fixture: ComponentFixture<BusyHost>;
  const button = (name: string) => (fixture.nativeElement as HTMLElement).querySelector(`button.${name}`) as HTMLButtonElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BusyHost], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(BusyHost);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('reads no arc on a button at rest', () => {
    expect(busyArcRatios(button('seen'))).toEqual([]);
  });

  it("reads an arc drawn in the label's colour as standing out of the fill, in both schemes", () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();

    expectBusyArcSeen(TestBed.inject(ThemeService), button('seen'), () => fixture.detectChanges(), 'the seen button');
  });

  it("reads Material's own arc on a filled button as the fill's colour, 1:1, which the expectation fails", () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();

    const ratios = busyArcRatios(button('unseen'));
    expect(ratios.length).toBeGreaterThan(0);
    for (const found of ratios) expect(found).toBeLessThan(3);
  });

  it('reads a translucent arc as it is painted over the fill, not as its colour alone', () => {
    const label = button('off').querySelector('.mdc-button__label') as HTMLElement;
    expect(getComputedStyle(label).color).withContext('a disabled label is translucent').toMatch(/0\.38\)$/);

    const painted = ratio(paintedColor(label), paintedBackground(label));
    expect(painted).withContext('the disabled label').toBeLessThan(3);
    const ratios = busyArcRatios(button('off'));
    expect(ratios.length).toBeGreaterThan(0);
    for (const found of ratios) expect(found).toBeCloseTo(painted, 5);
  });

  it('reads the arc of a <mat-progress-spinner> as it reads a <mat-spinner>, the one it draws and not the ones it hides', () => {
    const [spinner] = busyArcRatios(button('off'));
    const ratios = busyArcRatios(button('determinate'));

    expect(ratios.length).withContext('the determinate arc alone').toBe(1);
    expect(ratios[0]).toBeCloseTo(spinner, 5);
  });

  it('holds an arc on a disabled fill to what is recorded for it, below 3:1 or not, the button disabled by either attribute', () => {
    const theme = TestBed.inject(ThemeService);
    for (const name of ['off', 'off-focusable']) {
      expectBusyArcRecorded(theme, button(name), () => fixture.detectChanges(), name, { light: 2.24, dark: 2.87 });
    }
  });

  describe('the registry', () => {
    it('names each control once, by the file its markup is in and its words', () => {
      const names = BUSY_BUTTONS.map(each => `${each.markup}: ${each.control}`);
      expect(new Set(names).size).toBe(names.length);
      for (const each of BUSY_BUTTONS) {
        expect(each.markup).withContext(each.control).toMatch(/^src\/app\/.+\.component\.(html|ts)$/);
      }
    });
  });
});
