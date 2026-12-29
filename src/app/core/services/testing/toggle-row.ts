/// <reference types="jasmine" />
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccessibilityService } from '../accessibility.service';
import { FONT_SCALES } from '../../../models';
import { settleAnimations } from './axe';

/** The text sizes Settings offers past the default: Large and Extra large. */
export type LargerTextSize = 1.15 | 1.3;

/**
 * Sets a text size through the AccessibilityService the page builds and
 * reads the root font-size it gives, once the transitions the scale started
 * are finished. A scale stamped on `<html>` by hand before the page is built
 * does not hold: the service's first pass at the default scale takes it
 * off, and the case measures at 16px. The service puts back the scale it
 * found once its injector goes.
 */
export function atTextSize(fixture: ComponentFixture<unknown>, scale: LargerTextSize): void {
  if (!FONT_SCALES.includes(scale)) throw new Error(`toggle-row: ${scale} is no text size Settings offers`);
  TestBed.inject(AccessibilityService).setFontScale(scale);
  fixture.detectChanges();
  settleAnimations(document);
  expect(parseFloat(getComputedStyle(document.documentElement).fontSize))
    .withContext(`the root font-size at text size ${scale}, 16px × ${scale}`)
    .toBeCloseTo(16 * scale, 3);
}

/** Sets the Extra large scale, 1.3, as `atTextSize` does: a 20.8px root. */
export function atExtraLarge(fixture: ComponentFixture<unknown>): void {
  atTextSize(fixture, 1.3);
}

/**
 * Fails the case when the group clips its content (scrollWidth past
 * clientWidth), or when the segment's label has its right edge past the
 * segment's own: the same failure read two ways. `name` says which segment
 * in the failure message.
 */
export function expectLabelWhole(group: HTMLElement, segment: HTMLElement, name: string): void {
  expect(group.scrollWidth)
    .withContext(`${name}: group scrollWidth vs clientWidth`)
    .toBeLessThanOrEqual(group.clientWidth + 1);

  const label = segment.querySelector('.mat-button-toggle-label-content') as HTMLElement;
  expect(label.getBoundingClientRect().right)
    .withContext(`${name}: label right edge vs segment right edge`)
    .toBeLessThanOrEqual(segment.getBoundingClientRect().right + 1);
}

/** The face Karma lays text in when the case pins it: the one `docs/testing.md` *Karma serves no fonts* names. */
const TOGGLE_FACE = "Verdana, 'DejaVu Sans', sans-serif";

/**
 * Whether this machine can draw `face`, a family name quoted as CSS quotes
 * it: a line set in it ahead of a generic family is not as wide as the line
 * in that generic family alone, for one of two generic families at least.
 * `document.fonts.check` cannot say, since it answers true for a family no
 * `@font-face` declares. A case that pins a face the machine lacks would
 * measure the generic face under that face's name, so it marks itself
 * pending instead.
 */
export function faceInstalled(face: string): boolean {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('faceInstalled: no canvas to measure on');
  const width = (family: string): number => {
    context.font = `72px ${family}`;
    return context.measureText('mmmmmmmmmmlli10WQ@gj').width;
  };
  return ['monospace', 'serif'].some(generic => width(`${face}, ${generic}`) !== width(generic));
}

/** The tokens the toggles and the page take their face from. */
const FACE_TOKENS = ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font'];

/** Pins `TOGGLE_FACE` on `host` and on the font tokens its toggles read. */
export function pinToggleFace(host: HTMLElement): void {
  host.style.fontFamily = TOGGLE_FACE;
  for (const token of FACE_TOKENS) host.style.setProperty(token, TOGGLE_FACE);
}

/**
 * The words of `label` that are laid out across two lines: a word whose
 * rendered boxes do not share a line. A label of one word, such as 支出, is
 * one word, so a break between its characters is listed.
 */
export function brokenWords(label: HTMLElement): string[] {
  const broken: string[] = [];
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('mat-icon')) continue;
    for (const match of (node.textContent ?? '').matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, match.index ?? 0);
      range.setEnd(node, (match.index ?? 0) + match[0].length);
      const rects = Array.from(range.getClientRects()).filter(rect => rect.width > 0);
      if (rects.some(a => rects.some(b => a.top >= b.bottom - 1))) broken.push(match[0]);
    }
  }
  return broken;
}

/** What a toggle row's case lays out: the row that names the container, and the group inside it. */
export interface ToggleRowCase {
  fixture: ComponentFixture<unknown>;
  /** The element that carries the `container`, given `width` px as inline style. */
  row: HTMLElement;
  /** The row's width as a 320px window gives it. */
  width: number;
  /** The text size: 1, or 1.3 for Extra large. */
  scale: 1 | 1.3;
  group: HTMLElement;
}

/**
 * Lays the row out at `width` in the pinned face and at the text size, then
 * checks each segment in turn and fails the case unless, with it checked,
 * the group is no wider than its row, every segment's words are whole, and
 * the checked segment's label is at weight 600.
 */
export function expectGroupHeldToRow({ fixture, row, width, scale, group }: ToggleRowCase): void {
  pinToggleFace(fixture.nativeElement as HTMLElement);
  row.style.width = `${width}px`;
  if (scale === 1.3) atExtraLarge(fixture);
  fixture.detectChanges();

  const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
  expect(segments.length).withContext('the group holds its segments').toBeGreaterThan(1);
  segments.forEach((checked, index) => {
    (checked.querySelector('.mat-button-toggle-button') as HTMLElement).click();
    fixture.detectChanges();
    settleAnimations(document);
    const name = `segment ${index + 1} checked, text size ${scale}, row ${width}px`;

    expect(group.getBoundingClientRect().width)
      .withContext(`${name}: the group against its row`)
      .toBeLessThanOrEqual(row.getBoundingClientRect().width + 0.5);
    for (const segment of segments) {
      expectLabelWhole(group, segment, name);
      const label = segment.querySelector('.mat-button-toggle-label-content') as HTMLElement;
      expect(brokenWords(label)).withContext(`${name}: words split across lines in "${label.textContent?.trim()}"`).toEqual([]);
    }
    expect(checked.classList.contains('mat-button-toggle-checked')).withContext(`${name}: checked`).toBeTrue();
    const label = checked.querySelector('.mat-button-toggle-label-content') as HTMLElement;
    expect(getComputedStyle(label).fontWeight).withContext(`${name}: the checked label's weight`).toBe('600');
  });
}
