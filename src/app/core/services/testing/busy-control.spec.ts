import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { ThemeService } from '../theme.service';
import { BUSY_BUTTONS, busyArcRatios, expectBusyArcSeen } from './busy-control';
import { provideNoMotion } from './no-motion';
import { keepTheThemeWhereFound } from './painted-contrast';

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

  describe('the registry', () => {
    it('names each control once, by its template and its words', () => {
      const names = BUSY_BUTTONS.map(each => `${each.template}: ${each.control}`);
      expect(new Set(names).size).toBe(names.length);
      for (const each of BUSY_BUTTONS) {
        expect(each.template).withContext(each.control).toMatch(/^[a-z-]+\/.+\.component\.html$/);
      }
    });

    it('holds the three filled buttons that keep their fill while busy, the ones whose arc a case reads', () => {
      expect(BUSY_BUTTONS.filter(each => each.standing === 'filled, stays enabled').map(each => each.template)).toEqual([
        'about/feedback-dialog/feedback-dialog.component.html',
        'budgets/budget-form/budget-form.component.html',
        'transactions/transaction-form/transaction-form.component.html',
      ]);
    });

    it('holds eighteen controls, as many as the templates bind aria-busy on', () => {
      expect(BUSY_BUTTONS.length).toBe(18);
    });
  });
});
