/// <reference types="jasmine" />
import { EnvironmentInjector, createEnvironmentInjector, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogState, type MatDialogConfig } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { dialogSize } from '../../config/dialog.config';
import { withAppCascade } from './app-cascade';
import { afterTwoFrames } from './frames';
import { expectOneRule, rulesUnder } from './style-rules';

/** A Material button's kind, from the host classes Material sets for its appearance. */
export type ActionButtonKind = 'text' | 'filled' | 'stroked' | 'raised' | 'tonal' | 'icon';

/** Four sides of a box's padding or margin, in px. */
export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** One button of an action row, a `button` or an `a` with a Material button class. */
export interface ActionButtonLook {
  kind: ActionButtonKind;
  /** The button's text, trimmed, to name it in a failure. */
  text: string;
  margin: Sides;
  /** From the start edge of the row's content box to the button's start edge, in the row's direction. */
  start: number;
  /** From the top of the row's content box to the button's top. */
  top: number;
  width: number;
  height: number;
}

/** A child of an action row that is not a button, such as Export's hint. */
export interface RowChildLook {
  className: string;
  start: number;
  top: number;
  width: number;
  height: number;
}

/** An action row as the browser lays it out. */
export interface ActionRowLook {
  row: HTMLElement;
  padding: Sides;
  rowGap: number;
  columnGap: number;
  line: { width: number; style: string; colour: string };
  /** `--border-primary` as the row resolves it, the colour the shared line is drawn in. */
  borderToken: string;
  justifyContent: string;
  flexDirection: string;
  direction: string;
  /** The row's content box: its width, inside the padding. */
  contentWidth: number;
  buttons: ActionButtonLook[];
  /** The row's other element children that draw a box, in DOM order. */
  others: RowChildLook[];
}

/** An action row read under the phone rule, with whether that rule's selector takes the row at all. */
export interface StackedLook extends ActionRowLook {
  stacks: boolean;
}

/** The media query the phone stack sits under. */
export const PHONE_QUERY = 'max-width: 480px';

const KINDS: readonly (readonly [string, ActionButtonKind])[] = [
  ['mat-mdc-icon-button', 'icon'],
  ['mat-mdc-unelevated-button', 'filled'],
  ['mat-mdc-outlined-button', 'stroked'],
  ['mat-mdc-raised-button', 'raised'],
  ['mat-tonal-button', 'tonal'],
  ['mat-mdc-button', 'text'],
];

/**
 * Which kind of Material button `button` is, by the host class Material
 * gives its appearance. It throws for an element that is none, so a spec
 * that sorts a dialog's buttons by kind cannot count a plain element as one.
 */
export function actionButtonKind(button: HTMLElement): ActionButtonKind {
  const found = KINDS.find(([name]) => button.classList.contains(name));
  if (!found) throw new Error(`a dialog action that is not a Material button: ${button.className}`);
  return found[1];
}

const px = (value: string): number => parseFloat(value) || 0;

function sides(style: CSSStyleDeclaration, prop: 'padding' | 'margin'): Sides {
  return {
    top: px(style.getPropertyValue(`${prop}-top`)),
    right: px(style.getPropertyValue(`${prop}-right`)),
    bottom: px(style.getPropertyValue(`${prop}-bottom`)),
    left: px(style.getPropertyValue(`${prop}-left`)),
  };
}

/** The one action row under `root`; throws when there is none or more than one. */
export function actionRow(root: Element): HTMLElement {
  const rows = root.querySelectorAll<HTMLElement>('mat-dialog-actions');
  if (rows.length !== 1) throw new Error(`expected one mat-dialog-actions, found ${rows.length}`);
  return rows[0];
}

/** `el`'s computed style, read in the window of the document that holds it, which may be a frame's. */
function computed(el: Element): CSSStyleDeclaration {
  return (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
}

/** `--border-primary` resolved to the colour a computed style writes, through a probe in `row`. */
function tokenColour(row: HTMLElement): string {
  const probe = row.ownerDocument.createElement('span');
  probe.style.color = 'var(--border-primary)';
  row.appendChild(probe);
  try {
    return computed(probe).color;
  } finally {
    probe.remove();
  }
}

function read(row: HTMLElement): ActionRowLook {
  const style = computed(row);
  const padding = sides(style, 'padding');
  const box = row.getBoundingClientRect();
  const borderLeft = px(style.borderLeftWidth);
  const borderRight = px(style.borderRightWidth);
  const contentLeft = box.left + borderLeft + padding.left;
  const contentRight = box.right - borderRight - padding.right;
  const contentTop = box.top + px(style.borderTopWidth) + padding.top;
  const rtl = style.direction === 'rtl';
  const place = (node: Element) => {
    const rect = node.getBoundingClientRect();
    return {
      start: rtl ? contentRight - rect.right : rect.left - contentLeft,
      top: rect.top - contentTop,
      width: rect.width,
      height: rect.height,
    };
  };
  const buttons = Array.from(
    row.querySelectorAll<HTMLElement>('button.mat-mdc-button-base, a.mat-mdc-button-base'),
    button => ({
      kind: actionButtonKind(button),
      text: (button.textContent ?? '').trim(),
      margin: sides(computed(button), 'margin'),
      ...place(button),
    })
  );
  const others = Array.from(row.children)
    .filter(child => !child.classList.contains('mat-mdc-button-base') && child.getBoundingClientRect().height > 0)
    .map(child => ({ className: child.className, ...place(child) }));
  return {
    row,
    padding,
    rowGap: px(style.rowGap),
    columnGap: px(style.columnGap),
    line: { width: px(style.borderTopWidth), style: style.borderTopStyle, colour: style.borderTopColor },
    borderToken: tokenColour(row),
    justifyContent: style.justifyContent,
    flexDirection: style.flexDirection,
    direction: style.direction,
    contentWidth: contentRight - contentLeft,
    buttons,
    others,
  };
}

/**
 * The one `mat-dialog-actions` under `root`, as laid out: its padding (four
 * sides), gaps, top line, placement and direction, and each button in DOM
 * order with its kind, height, margins, start edge and width. Throws when
 * `root` holds no row or more than one.
 *
 * It serves the specs that hold every dialog to the one row
 * `src/styles.scss` gives them all (#568). Read it inside `withAppCascade`:
 * the shared rule out-ranks Material's by specificity, and only the app's
 * sheet order shows a rule that wins a tie by order alone losing it.
 */
export function actionRowLook(root: Element): ActionRowLook {
  return read(actionRow(root));
}

/**
 * The global sheet's phone rule for action rows: the one style rule under
 * `PHONE_QUERY` whose selector names `mat-dialog-actions.mat-mdc-dialog-actions`.
 * Fails the case unless every copy the CSSOM holds declares the same.
 */
export function phoneStackRule(): CSSStyleRule | undefined {
  const rules = rulesUnder(PHONE_QUERY, text => text.includes('mat-dialog-actions.mat-mdc-dialog-actions'));
  expectOneRule(rules);
  return rules[0];
}

/**
 * `actionRowLook` under the phone rule. Karma's window is 756px, so the
 * rule never applies there: when its selector takes the row
 * (`Element.matches`, so its `:has()` and `:not()` decide), its declarations
 * are laid inline on the row for the reading and put back after it, as
 * `underRule` lays a rule; when it does not, the row reads as it stands and
 * `stacks` is false. Synchronous, so it can run inside `withAppCascade`.
 */
export function stackedLook(root: Element): StackedLook {
  const row = actionRow(root);
  const rule = phoneStackRule();
  if (!rule || !row.matches(rule.selectorText)) return { ...read(row), stacks: false };
  const before = row.style.cssText;
  row.style.cssText = rule.style.cssText;
  try {
    return { ...read(row), stacks: true };
  } finally {
    row.style.cssText = before;
  }
}

/** A dialog copied into a phone's window: its container there, and its row as that window lays it out. */
export interface PhoneWindowCopy {
  /** The copy of the root the reading was asked for, in the frame's document. */
  container: HTMLElement;
  look: StackedLook;
}

/**
 * Hands `visit` the row under `root` in a phone's window, through the whole
 * cascade: a copy of the dialog, with the overlay round it, in an inline
 * frame `width` px wide that holds every rule of this page's stylesheets in
 * the app's order, the global sheet first and each component's after it.
 * Karma's window is 756px, so `PHONE_QUERY` never matches there and
 * `stackedLook` can only lay the phone rule inline, which wins whatever its
 * weight or its place. In the frame the query matches, as it does on a phone,
 * and the rule takes the row only if it out-ranks Material's row rule and
 * every component's by weight and by order (#673). `look.stacks` says the
 * frame's window matched the query and the rule's selector took the row.
 *
 * The copy is of the page as it stands, so put the dialog in the state to
 * read first; a box read off the copy is in the frame's own coordinates,
 * comparable with another read there and with nothing in Karma's page. Font
 * faces are left out, so the frame asks the server for none, and inline
 * styles (a pinned face) are copied with the nodes. The theme classes on
 * <html> are copied. The frame leaves the page afterwards, whatever `visit`
 * did.
 */
export function inPhoneWindow(root: Element, visit: (copy: PhoneWindowCopy) => void, width = 320): void {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find(node =>
    new URL(node.href).pathname.endsWith('/styles.css')
  );
  if (!link?.sheet) throw new Error('the global stylesheet is not linked');
  const rule = phoneStackRule();
  const frame = document.createElement('iframe');
  Object.assign(frame.style, { border: '0', width: `${width}px`, height: '640px' });
  document.body.appendChild(frame);
  try {
    const view = frame.contentWindow!;
    view.document.open();
    view.document.write('<!DOCTYPE html><html><head></head><body></body></html>');
    view.document.close();
    view.document.documentElement.className = document.documentElement.className;
    view.document.body.style.overflow = 'hidden';
    const sheets = [link.sheet, ...Array.from(document.styleSheets).filter(each => each !== link.sheet)];
    for (const each of sheets) {
      const copy = view.document.createElement('style');
      copy.textContent = Array.from(each.cssRules)
        .filter(found => !(found instanceof CSSFontFaceRule))
        .map(found => found.cssText)
        .join('\n');
      view.document.head.appendChild(copy);
    }
    const whole = root.closest('.cdk-overlay-container') ?? root;
    const marked = 'data-phone-window-root';
    root.setAttribute(marked, '');
    let container: HTMLElement | null;
    try {
      view.document.body.appendChild(view.document.importNode(whole, true));
      container = view.document.querySelector<HTMLElement>(`[${marked}]`);
      container?.removeAttribute(marked);
    } finally {
      root.removeAttribute(marked);
    }
    if (!container) throw new Error('the dialog did not copy into the frame');
    const row = actionRow(container);
    const stacks = view.matchMedia(`(${PHONE_QUERY})`).matches && !!rule && row.matches(rule.selectorText);
    visit({ container, look: { ...read(row), stacks } });
  } finally {
    frame.remove();
  }
}

/**
 * What keeps a button of the row under `container` from holding its words,
 * one line a finding, empty when every button does: its words drawn on one
 * line, inside the button's box across, the button inside the row's. The
 * words are read by a range over the button's label, so what an unbroken run
 * carries past the label's own box is counted. Reads whichever window
 * `container` stands in.
 */
function buttonWordsUnheld(container: Element, name: string): string[] {
  const row = actionRow(container);
  const edge = row.getBoundingClientRect();
  const buttons = Array.from(row.querySelectorAll<HTMLElement>('button.mat-mdc-button-base, a.mat-mdc-button-base'));
  const found: string[] = buttons.length > 0 ? [] : [`${name}: the row has no button`];
  for (const button of buttons) {
    const label = button.querySelector<HTMLElement>('.mdc-button__label');
    const at = `${name}: ${(button.textContent ?? '').trim()}`;
    if (!label || (label.textContent ?? '').trim() === '') {
      found.push(`${at}: no words`);
      continue;
    }
    const box = button.getBoundingClientRect();
    const range = label.ownerDocument.createRange();
    range.selectNodeContents(label);
    const words = range.getBoundingClientRect();
    const lines = new Set(Array.from(range.getClientRects(), rect => Math.round(rect.bottom))).size;
    if (lines !== 1) found.push(`${at}: its words take ${lines} lines`);
    if (words.left < box.left - ROUND || words.right > box.right + ROUND) found.push(`${at}: its words run out of the button`);
    if (box.left < edge.left - ROUND || box.right > edge.right + ROUND) found.push(`${at}: the button runs out of the row`);
  }
  return found;
}

/**
 * What keeps a dialog's actions from holding their words at either of the
 * row's shapes, empty when they are held, for a width case run in a
 * catalog's own words (#673): above 480px, as Karma's window lays the row
 * out, every button on one line of the row with its words whole on one line;
 * and in a 320px window through the cascade (`inPhoneWindow`), the row
 * stacked when it holds two buttons or more and each button's words whole on
 * one line there too. No face is pinned: a CJK catalog is drawn in the
 * runner's own CJK face, which is what it is read in.
 */
export function actionWordsUnheld(container: Element, name: string): string[] {
  const wide = actionRowLook(container);
  const wrapped = wide.buttons.some(button => wide.buttons.some(other => button.top >= other.top + other.height - ROUND));
  const found = wrapped ? [`${name}, above 480px: a button stands under another`] : [];
  found.push(...buttonWordsUnheld(container, `${name}, above 480px`));
  inPhoneWindow(container, ({ container: copy, look }) => {
    if (look.buttons.length > 1 && !(look.stacks && look.flexDirection === 'column')) found.push(`${name}, in a 320px window: the row is not stacked`);
    found.push(...buttonWordsUnheld(copy, `${name}, in a 320px window`));
  });
  return found;
}

/** Expects `actionWordsUnheld` to find nothing. */
export function expectActionWordsHeld(container: Element, name: string): void {
  expect(actionWordsUnheld(container, name)).withContext(`${name}: what keeps the actions from holding their words`).toEqual([]);
}

/**
 * The look `inPhoneWindow` reads, for a case that needs nothing else of the
 * copy. The frame has left the page by the time this returns, so the look's
 * `row` is in no document.
 */
export function cascadedStackLook(root: Element, width = 320): StackedLook {
  let found: StackedLook | undefined;
  inPhoneWindow(root, ({ look }) => (found = look), width);
  if (!found) throw new Error('the phone window gave no look');
  return found;
}

const ROUND = 0.5;

/**
 * Holds a row to the shared one: 16px by 24px padding, an 8px gap, a 1px
 * solid top line in `--border-primary`, and no margin on any side of any
 * button.
 */
export function expectSharedRow(look: ActionRowLook, name: string): void {
  expect(look.padding).withContext(`${name}: the row's padding`).toEqual({ top: 16, right: 24, bottom: 16, left: 24 });
  expect([look.rowGap, look.columnGap]).withContext(`${name}: the row's gap`).toEqual([8, 8]);
  expect(look.line).withContext(`${name}: the row's top line`).toEqual({ width: 1, style: 'solid', colour: look.borderToken });
  expect(look.buttons.length).withContext(`${name}: the row's buttons`).toBeGreaterThan(0);
  for (const button of look.buttons) {
    expect(button.margin).withContext(`${name}: ${button.text}'s margin`).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  }
}

/**
 * Holds a row of two or more buttons to the phone stack: a column with 12px
 * by 16px padding, every button on the content box's start edge and as wide
 * as it, standing one under another in DOM order.
 */
export function expectStacked(look: StackedLook, name: string): void {
  expect(look.stacks).withContext(`${name}: the phone rule takes the row`).toBeTrue();
  expect(look.flexDirection).withContext(`${name}: the stack's direction`).toBe('column');
  expect(look.padding).withContext(`${name}: the stack's padding`).toEqual({ top: 12, right: 16, bottom: 12, left: 16 });
  expect(look.buttons.length).withContext(`${name}: the stack's buttons`).toBeGreaterThan(1);
  look.buttons.forEach((button, i) => {
    expect(Math.abs(button.start)).withContext(`${name}: ${button.text}'s start edge`).toBeLessThan(ROUND);
    expect(Math.abs(button.width - look.contentWidth)).withContext(`${name}: ${button.text}'s width`).toBeLessThan(ROUND);
    if (i > 0) {
      const above = look.buttons[i - 1];
      expect(button.top).withContext(`${name}: ${button.text} under ${above.text}`).toBeGreaterThanOrEqual(above.top + above.height);
    }
  });
}

/** Holds a row of one button to standing as it stands above 480px: not stacked, its button not stretched. */
export function expectNotStacked(look: StackedLook, name: string): void {
  expect(look.stacks).withContext(`${name}: the phone rule leaves the row alone`).toBeFalse();
  expect(look.flexDirection).withContext(`${name}: the row's direction`).toBe('row');
  for (const button of look.buttons) {
    expect(button.width).withContext(`${name}: ${button.text} keeps its own width`).toBeLessThan(look.contentWidth - ROUND);
  }
}

/**
 * Opens `component` through a MatDialog of its own, at the standard size
 * unless `config` names another, so Material's own dialog rules are in the page as
 * they are in the app (a fixture made with `createComponent` has none of
 * them: its row is not even a flex box). The MatDialog is made in an
 * injector of its own under the TestBed's, with an injector between them
 * that answers MatDialog with null, so a spec that stands a spy in for
 * MatDialog still opens a real dialog here, one that does not take the spy
 * for a parent dialog to keep its list of open dialogs in. `prepare` gets the open
 * dialog's instance to put it in the state the case reads; after it, a
 * change detection pass and two frames go by. `read` then runs inside
 * `withAppCascade`, with the dialog's container to read the row under. The
 * dialog is closed and its injector destroyed after, whether the case
 * passed, failed or threw. A dialog the case closed itself is asked for its
 * state and not waited for: its `afterClosed` has already completed, and
 * waiting on it would end the case on an empty stream in place of whatever
 * the case failed on.
 */
export async function readDialogActions<T>(
  component: Type<T>,
  config: MatDialogConfig,
  read: (container: HTMLElement) => void,
  prepare?: (instance: T) => void | Promise<void>
): Promise<void> {
  const cut = createEnvironmentInjector([{ provide: MatDialog, useValue: null }], TestBed.inject(EnvironmentInjector));
  const injector = createEnvironmentInjector([MatDialog], cut);
  const ref = injector.get(MatDialog).open(component, { ...dialogSize('standard'), ...config });
  try {
    TestBed.tick();
    await firstValueFrom(ref.afterOpened());
    await prepare?.(ref.componentInstance);
    TestBed.tick();
    await afterTwoFrames();
    const container = document.getElementById(ref.id);
    if (!container) throw new Error('the dialog container is not in the page');
    withAppCascade(() => read(container));
  } finally {
    if (ref.getState() !== MatDialogState.CLOSED) {
      const closed = firstValueFrom(ref.afterClosed());
      ref.close();
      TestBed.tick();
      await closed;
    }
    injector.destroy();
    cut.destroy();
  }
}
