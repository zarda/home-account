import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { provideNoMotion } from '../core/services/testing';

/**
 * A dialog with more content than any window holds, as a form is once a keyboard has taken half of it.
 *
 * The cases read the global stylesheet's rules for a dialog on a real MatDialog. No spec can raise a
 * keyboard, so the root's `--visual-top` and `--visual-height` are set by hand to the figures
 * VisualViewportService writes from the visual viewport (its own spec holds that half), and `--safe-top`
 * to a notch's 44px, as safe-area.spec.ts sets the insets.
 */
@Component({
  standalone: true,
  imports: [MatDialogModule],
  template: `
    <h2 mat-dialog-title>Add Recurring Transaction</h2>
    <mat-dialog-content><div style="height: 2400px">fields</div></mat-dialog-content>
    <mat-dialog-actions><button type="button">Save</button></mat-dialog-actions>
  `,
})
class TallDialogComponent {}

describe('a dialog and the visual viewport (#600)', () => {
  const root = document.documentElement;
  const SAFE_TOP = 44;
  const TOLERANCE = 0.5;
  let ref: MatDialogRef<TallDialogComponent>;

  const wrapper = () => document.querySelector<HTMLElement>('.cdk-global-overlay-wrapper')!;
  const pane = () => document.querySelector<HTMLElement>('.cdk-overlay-pane.mat-mdc-dialog-panel')!;
  const content = () => pane().querySelector<HTMLElement>('.mat-mdc-dialog-content')!;
  const box = (el: HTMLElement) => {
    const { top, bottom, left, width, height } = el.getBoundingClientRect();
    return { top, bottom, left, width, height };
  };

  function keyboardUp(top: number, height: number): void {
    root.style.setProperty('--visual-top', `${top}px`);
    root.style.setProperty('--visual-height', `${height}px`);
  }

  function keyboardDown(): void {
    root.style.removeProperty('--visual-top');
    root.style.removeProperty('--visual-height');
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideNoMotion()] });
    root.style.setProperty('--safe-top', `${SAFE_TOP}px`);
    ref = TestBed.inject(MatDialog).open(TallDialogComponent);
    await ref.afterOpened().toPromise();
  });

  afterEach(() => {
    ref.close();
    keyboardDown();
    root.style.removeProperty('--safe-top');
    TestBed.inject(MatDialog).closeAll();
    document.querySelectorAll('.cdk-overlay-container').forEach(el => (el.innerHTML = ''));
  });

  it('lays the dialog as it always did while neither variable is set', () => {
    const container = box(document.querySelector<HTMLElement>('.cdk-overlay-container')!);
    const cap = Math.min(window.innerHeight * 0.9, window.innerHeight - SAFE_TOP - 24);

    expect(box(wrapper())).withContext('the wrapper, the whole overlay container').toEqual(container);
    expect(getComputedStyle(wrapper()).paddingTop).withContext('the wrapper, unpadded').toBe('0px');
    expect(box(pane()).height).withContext('the pane, at the cap of 90vh or the window less the insets and 24px').toBeCloseTo(cap, 0);
    expect(Math.abs(box(pane()).top - (container.height - cap) / 2))
      .withContext('the pane, centred in the window')
      .toBeLessThanOrEqual(TOLERANCE);
  });

  it('comes back to that same box once the keyboard has gone', () => {
    const before = { wrapper: box(wrapper()), pane: box(pane()) };

    keyboardUp(180, 400);
    expect(box(pane())).withContext('precondition: the keyboard moves the pane').not.toEqual(before.pane);
    keyboardDown();

    expect({ wrapper: box(wrapper()), pane: box(pane()) }).toEqual(before);
  });

  it('keeps the dialog inside the visible box, its top below the status bar, while the keyboard is up', () => {
    keyboardUp(180, 400);

    expect(box(wrapper()).top).withContext('the wrapper, at the visible box\'s top').toBeCloseTo(180, 0);
    expect(box(wrapper()).height).withContext('the wrapper, the visible box\'s height').toBeCloseTo(400, 0);
    expect(box(pane()).top).withContext('the pane\'s top, at or below --visual-top plus --safe-top').toBeGreaterThanOrEqual(180 + SAFE_TOP - TOLERANCE);
    expect(box(pane()).bottom).withContext('the pane\'s bottom, inside the visible box').toBeLessThanOrEqual(580 + TOLERANCE);
    expect(box(pane()).height).withContext('the pane, at the visible box less the insets and 24px').toBeCloseTo(400 - SAFE_TOP - 24, 0);
  });

  it('holds the top below the status bar when the keyboard is up and nothing is panned', () => {
    keyboardUp(0, 360);

    expect(box(pane()).top).toBeGreaterThanOrEqual(SAFE_TOP - TOLERANCE);
    expect(box(pane()).bottom).toBeLessThanOrEqual(360 + TOLERANCE);
  });

  describe('with a home indicator under the window, a 34px bottom inset', () => {
    const SAFE_BOTTOM = 34;

    beforeEach(() => root.style.setProperty('--safe-bottom', `${SAFE_BOTTOM}px`));

    afterEach(() => root.style.removeProperty('--safe-bottom'));

    it('takes the bottom inset off the cap while no keyboard is up', () => {
      const cap = Math.min(window.innerHeight * 0.9, window.innerHeight - SAFE_TOP - SAFE_BOTTOM - 24);

      expect(box(pane()).height).withContext('the pane, at 90vh or the window less both insets and 24px').toBeCloseTo(cap, 0);
    });

    it('leaves the bottom inset out of the cap while the keyboard is up, since the keyboard covers it', () => {
      keyboardUp(180, 400);

      expect(box(pane()).height)
        .withContext('the pane, at the visible box less the top inset and 24px')
        .toBeCloseTo(400 - SAFE_TOP - 24, 0);
      expect(box(pane()).bottom).withContext("the pane's bottom, inside the visible box").toBeLessThanOrEqual(580 + TOLERANCE);
    });
  });

  describe('in a visible box too short for the 24px the cap takes off under the top inset', () => {
    for (const [height, cap, pane120] of [
      [150, 82, 106],
      [80, 12, 36],
      [60, -8, 16],
    ] as const) {
      it(`gives up the 24px before the pane in a ${height}px box, where the cap came to ${cap}px: the pane is the box less the top inset, ${pane120}px, and stays inside it`, () => {
        keyboardUp(0, height);

        expect(box(pane()).height).withContext('the pane, the visible box less the 44px inset, at most 120px').toBeCloseTo(pane120, 0);
        expect(box(pane()).top).withContext("the pane's top, below the status bar").toBeGreaterThanOrEqual(SAFE_TOP - TOLERANCE);
        expect(box(pane()).bottom).withContext("the pane's bottom, inside the visible box").toBeLessThanOrEqual(height + TOLERANCE);
      });
    }

    it('holds the floor at 120px in a box that has the room and whose cap is shorter still', () => {
      keyboardUp(0, 180);

      expect(box(pane()).height).withContext('the pane, in a 180px box whose cap is 112px').toBeCloseTo(120, 0);
      expect(box(pane()).bottom).withContext("the pane's bottom, inside the visible box").toBeLessThanOrEqual(180 + TOLERANCE);
    });

    it('leaves the cap as it was wherever it is over the floor', () => {
      keyboardUp(180, 400);

      expect(box(pane()).height).toBeCloseTo(400 - SAFE_TOP - 24, 0);
    });
  });

  it('scrolls a form taller than the visible box inside the dialog, its title and actions in view', () => {
    keyboardUp(180, 400);
    const title = box(pane().querySelector<HTMLElement>('.mat-mdc-dialog-title')!);
    const actions = box(pane().querySelector<HTMLElement>('.mat-mdc-dialog-actions')!);

    expect(content().scrollHeight).withContext('the content, taller than its box').toBeGreaterThan(content().clientHeight);
    expect(getComputedStyle(content()).overflowY).toBe('auto');
    expect(title.top).withContext('the title\'s top').toBeGreaterThanOrEqual(180 + SAFE_TOP - TOLERANCE);
    expect(actions.bottom).withContext('the actions\' bottom').toBeLessThanOrEqual(580 + TOLERANCE);
  });
});
