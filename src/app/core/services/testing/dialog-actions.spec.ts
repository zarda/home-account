import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Direction } from '@angular/cdk/bidi';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { dialogSize } from '../../config/dialog.config';
import { withAppCascade } from './app-cascade';
import { actionRowLook, expectNotStacked, expectSharedRow, expectStacked, phoneStackRule, stackedLook } from './dialog-actions';
import { closeEveryDialog } from './menu-dialog';
import { afterTwoFrames } from './frames';
import { provideNoMotion } from './no-motion';
import { styleRules } from './style-rules';

@Component({
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <mat-dialog-content><p>Every kind</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button>Text</button>
      <button mat-flat-button>Filled</button>
      <button mat-stroked-button>Stroked</button>
      <button mat-raised-button>Raised</button>
      <button matButton="tonal">Tonal</button>
      <button mat-icon-button aria-label="Close"><mat-icon>close</mat-icon></button>
    </mat-dialog-actions>
  `,
})
class EveryKindDialog {}

@Component({
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <mat-dialog-content><p>A pair</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <a mat-button href="#out">Out</a>
      <button mat-flat-button>Save</button>
    </mat-dialog-actions>
  `,
})
class PairDialog {}

@Component({
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <mat-dialog-content><p>One</p></mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button>Close</button></mat-dialog-actions>
  `,
})
class LoneDialog {}

@Component({
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <mat-dialog-actions class="onboarding-actions">
      <button mat-button>Back</button>
      <button mat-flat-button>Next</button>
    </mat-dialog-actions>
  `,
})
class WelcomeLikeDialog {}

@Component({
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <mat-dialog-actions><button mat-button>One</button></mat-dialog-actions>
    <mat-dialog-actions><button mat-button>Two</button></mat-dialog-actions>
  `,
})
class TwoRowsDialog {}

@Component({
  imports: [MatDialogModule],
  template: `<mat-dialog-content><p>No row</p></mat-dialog-content>`,
})
class NoRowDialog {}

/**
 * A selector's specificity as (ids, classes, elements), for the plain
 * selectors this spec compares: ids, classes, attribute selectors, `:root`,
 * element names and the descendant and sibling combinators.
 */
function specificity(selector: string): [number, number, number] {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes = (selector.match(/\.[\w-]+|\[[^\]]+\]|:root/g) ?? []).length;
  const elements = (selector.replace(/\[[^\]]+\]/g, ' ').match(/(^|[\s+~>])[a-z][\w-]*/g) ?? []).length;
  return [ids, classes, elements];
}

const outranks = (a: [number, number, number], b: [number, number, number]): boolean =>
  a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];

describe('dialog-actions', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideNoMotion()] }));
  afterEach(closeEveryDialog);

  /** Opens `component` through MatDialog, so Material's own dialog rules are in the page, and gives back its container. */
  async function open(component: Type<unknown>, direction: Direction = 'ltr'): Promise<HTMLElement> {
    const ref = TestBed.inject(MatDialog).open(component, { direction, ...dialogSize('standard') });
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
    await afterTwoFrames();
    return document.getElementById(ref.id) as HTMLElement;
  }

  it('tells the six kinds of Material button apart, in DOM order', async () => {
    const container = await open(EveryKindDialog);

    expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual([
      'text',
      'filled',
      'stroked',
      'raised',
      'tonal',
      'icon',
    ]);
  });

  it("reads a row as the app lays it out: the shared padding, gap and line, no margin, Material's end placement, the buttons left to right", async () => {
    const container = await open(PairDialog);

    withAppCascade(() => {
      const look = actionRowLook(container);
      expectSharedRow(look, 'a pair');
      expect(look.direction).toBe('ltr');
      expect(look.buttons.map(button => button.text)).toEqual(['Out', 'Save']);
      const [out, save] = look.buttons;
      expect(save.start - (out.start + out.width)).withContext('the gap between them, alone').toBeCloseTo(8, 0);
      expect(save.start + save.width).withContext("Save, on the content box's end").toBeCloseTo(look.contentWidth, 0);
      expect(save.height).toBe(40);
    });
  });

  it('throws when the root holds no row, or two', async () => {
    expect(() => actionRowLook(document.createElement('div'))).toThrowError(/found 0/);
    const none = await open(NoRowDialog);
    expect(() => actionRowLook(none)).toThrowError(/found 0/);
    await closeEveryDialog();
    const two = await open(TwoRowsDialog);
    expect(() => actionRowLook(two)).toThrowError(/found 2/);
  });

  it('stacks a row of two under the phone rule, a link among them, and leaves a lone button and the welcome alone', async () => {
    const pair = await open(PairDialog);
    withAppCascade(() => expectStacked(stackedLook(pair), 'a pair'));
    await closeEveryDialog();

    const lone = await open(LoneDialog);
    withAppCascade(() => expectNotStacked(stackedLook(lone), 'a lone button'));
    await closeEveryDialog();

    const welcome = await open(WelcomeLikeDialog);
    withAppCascade(() => expectNotStacked(stackedLook(welcome), 'the welcome'));
  });

  it("reads 0 margin on both sides of every button under dir=rtl, the gap alone between them, under the app's sheet order", async () => {
    const container = await open(PairDialog, 'rtl');

    withAppCascade(() => {
      const look = actionRowLook(container);
      expect(look.direction).toBe('rtl');
      expectSharedRow(look, 'a pair, right to left');
      const [out, save] = look.buttons;
      expect(save.start - (out.start + out.width)).withContext('the gap between them, alone').toBeCloseTo(8, 0);
    });
  });

  describe('the global sheet', () => {
    beforeEach(async () => {
      await open(PairDialog);
    });

    const plain = () => styleRules().filter(({ media }) => media === null);

    it('holds the shared rule once, on one element and one class, over Material\'s one class', () => {
      const shared = plain().filter(({ rule }) => rule.selectorText === 'mat-dialog-actions.mat-mdc-dialog-actions');
      expect(shared.length).withContext('the shared rule, one copy in the linked sheet').toBe(1);
      expect(shared[0].rule.style.cssText).toBe('padding: 16px 24px; gap: 8px; border-block-start: 1px solid var(--border-primary);');
      expect(outranks(specificity('mat-dialog-actions.mat-mdc-dialog-actions'), specificity('.mat-mdc-dialog-actions'))).toBeTrue();
    });

    it("removes Material's margin between neighbours by a selector that counts more than both of Material's margin rules, its [dir=rtl] one included", () => {
      const ours = plain().filter(({ rule }) => rule.style.margin === '0px' && rule.selectorText.includes('mat-dialog-actions.mat-mdc-dialog-actions'));
      expect(ours.map(({ rule }) => rule.selectorText)).toEqual([
        ':root mat-dialog-actions.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base',
      ]);
      const material = plain()
        .map(({ rule }) => rule.selectorText)
        .filter(text => text.includes('.mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base') && !text.startsWith(':root'));
      const ltr = material.find(text => !text.includes('[dir'))!.split(',').map(part => part.trim()).find(part => part.includes('mat-mdc-button-base'))!;
      const rtl = material.find(text => text.includes('[dir'))!.split(',').map(part => part.trim()).find(part => part.includes('mat-mdc-button-base'))!;
      expect(rtl).toBe('[dir="rtl"] .mat-mdc-dialog-actions .mat-mdc-button-base + .mat-mdc-button-base');
      expect(specificity(ours[0].rule.selectorText)).withContext('ours').toEqual([0, 4, 1]);
      expect(specificity(ltr)).withContext("Material's").toEqual([0, 3, 0]);
      expect(specificity(rtl)).withContext("Material's [dir=rtl]").toEqual([0, 4, 0]);
      expect(outranks(specificity(ours[0].rule.selectorText), specificity(rtl))).toBeTrue();
    });

    it('holds the phone stack under 480px, the welcome left out by name', () => {
      const rule = phoneStackRule();
      expect(rule?.selectorText).toBe(
        'mat-dialog-actions.mat-mdc-dialog-actions:not(.onboarding-actions):has(.mat-mdc-button-base ~ .mat-mdc-button-base)'
      );
      expect(rule?.style.cssText).toBe('flex-direction: column; align-items: stretch; padding: 12px 16px;');
    });
  });
});
