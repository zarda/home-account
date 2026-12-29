import { Component, Type, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Direction } from '@angular/cdk/bidi';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { dialogSize } from '../../config/dialog.config';
import { withAppCascade } from './app-cascade';
import {
  actionButtonKind,
  actionRowLook,
  expectNotStacked,
  expectSharedRow,
  expectStacked,
  phoneStackRule,
  readDialogActions,
  stackedLook,
  cascadedStackLook,
  expectActionWordsHeld,
  actionWordsUnheld,
} from './dialog-actions';
import { closeEveryDialog } from './menu-dialog';
import { afterTwoFrames } from './frames';
import { provideNoMotion } from './no-motion';
import { outranks, specificityOf, styleRules } from './style-rules';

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

@Component({
  imports: [MatButtonModule, MatDialogModule],
  template: `<mat-dialog-actions><button mat-button>Cancel</button><button mat-flat-button>Save</button></mat-dialog-actions>`,
})
class SelfClosingDialog {
  readonly ref = inject<MatDialogRef<SelfClosingDialog>>(MatDialogRef);
}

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

  describe('in a 320px window of its own, through the whole cascade (#673)', () => {
    it("stacks a row of two where the phone query matches, the rule winning over Material's row rule with nothing laid inline", async () => {
      const pair = await open(PairDialog);

      const look = cascadedStackLook(pair);

      expectStacked(look, 'a pair, cascaded');
      expect(look.row.getAttribute('style') ?? '').withContext("the row's inline style, which the reading laid nothing in").toBe('');
      expect(look.buttons.map(button => button.text)).toEqual(['Out', 'Save']);
    });

    it('leaves a lone button and the welcome alone there, and the same pair alone in a 600px window', async () => {
      const lone = await open(LoneDialog);
      expectNotStacked(cascadedStackLook(lone), 'a lone button, cascaded');
      await closeEveryDialog();

      const welcome = await open(WelcomeLikeDialog);
      expectNotStacked(cascadedStackLook(welcome), 'the welcome, cascaded');
      await closeEveryDialog();

      const pair = await open(PairDialog);
      const wide = cascadedStackLook(pair, 600);
      expect(wide.stacks).withContext('a 600px window, past the phone query').toBeFalse();
      expect(wide.flexDirection).toBe('row');
    });

    it('finds a pair holding its words at both shapes, and names a button whose words run to a second line in each', async () => {
      const pair = await open(PairDialog);
      expectActionWordsHeld(pair, 'a pair');

      const save = pair.querySelectorAll<HTMLElement>('mat-dialog-actions .mat-mdc-button-base')[1];
      Object.assign(save.style, { width: '60px', whiteSpace: 'normal' });
      (save.querySelector('.mdc-button__label') as HTMLElement).textContent = 'Save every row';

      expect(actionWordsUnheld(pair, 'a pair')).toEqual([
        'a pair, above 480px: Save every row: its words take 3 lines',
        'a pair, in a 320px window: Save every row: its words take 3 lines',
      ]);
    });

    it("loses the stack to a component's own row rule of more weight, which the inline reading cannot show", async () => {
      const pair = await open(PairDialog);
      const heavier = document.createElement('style');
      heavier.textContent =
        '.cdk-overlay-pane .mat-mdc-dialog-container mat-dialog-actions.mat-mdc-dialog-actions.mat-mdc-dialog-actions { flex-direction: row; }';
      document.head.appendChild(heavier);
      try {
        expect(cascadedStackLook(pair).flexDirection).withContext('through the cascade').toBe('row');
        withAppCascade(() => expect(stackedLook(pair).flexDirection).withContext('laid inline').toBe('column'));
      } finally {
        heavier.remove();
      }
    });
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
      expect(outranks(specificityOf('mat-dialog-actions.mat-mdc-dialog-actions'), specificityOf('.mat-mdc-dialog-actions'))).toBeTrue();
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
      expect(specificityOf(ours[0].rule.selectorText)).withContext('ours').toEqual([0, 4, 1]);
      expect(specificityOf(ltr)).withContext("Material's").toEqual([0, 3, 0]);
      expect(specificityOf(rtl)).withContext("Material's [dir=rtl]").toEqual([0, 4, 0]);
      expect(outranks(specificityOf(ours[0].rule.selectorText), specificityOf(rtl))).toBeTrue();
    });

    it('holds the phone stack under 480px, the welcome left out by name', () => {
      const rule = phoneStackRule();
      expect(rule?.selectorText).toBe(
        'mat-dialog-actions.mat-mdc-dialog-actions:not(.onboarding-actions):has(.mat-mdc-button-base ~ .mat-mdc-button-base)'
      );
      expect(rule?.style.cssText).toBe('flex-direction: column; align-items: stretch; padding: 12px 16px;');
    });
  });

  describe('readDialogActions', () => {
    it("hands the read the open dialog's container, and leaves no dialog open after it", async () => {
      let kinds: string[] = [];
      await readDialogActions(PairDialog, {}, container => {
        kinds = actionRowLook(container).buttons.map(button => button.kind);
      });

      expect(kinds.length).withContext('buttons read in the row').toBe(2);
      expect(document.querySelector('mat-dialog-container')).withContext('a dialog, after the read').toBeNull();
    });

    it('ends on the failure of the case, not on a close it waited for in vain, when the case itself closed the dialog', async () => {
      let read = false;

      await expectAsync(
        readDialogActions(
          SelfClosingDialog,
          {},
          () => (read = true),
          async instance => {
            const closed = firstValueFrom(instance.ref.afterClosed());
            instance.ref.close();
            TestBed.tick();
            await closed;
          }
        )
      ).toBeRejectedWithError('the dialog container is not in the page');
      expect(read).withContext('the read, with no container to hand it').toBeFalse();
    });

    it('tells the kind of one button by itself, and refuses an element that is no Material button', async () => {
      const container = await open(EveryKindDialog);
      const buttons = Array.from(container.querySelectorAll<HTMLElement>('mat-dialog-actions > *'));

      expect(buttons.map(actionButtonKind)).toEqual(['text', 'filled', 'stroked', 'raised', 'tonal', 'icon']);
      expect(() => actionButtonKind(document.createElement('button'))).toThrowError(/not a Material button/);
    });
  });
});
