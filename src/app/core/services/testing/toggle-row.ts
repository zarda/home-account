/// <reference types="jasmine" />
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccessibilityService } from '../accessibility.service';
import { FONT_SCALES } from '../../../models';
import { settleAnimations } from './axe';

/**
 * Sets the Extra large scale through the AccessibilityService the page
 * builds and reads the root font-size it gives, once the transitions the
 * scale started are finished. A scale stamped on `<html>` by hand before the
 * page is built does not hold: the service's first pass at the default scale
 * takes it off, and the case measures at 16px. The service puts back the
 * scale it found once its injector goes.
 */
export function atExtraLarge(fixture: ComponentFixture<unknown>): void {
  TestBed.inject(AccessibilityService).setFontScale(FONT_SCALES[2]);
  fixture.detectChanges();
  settleAnimations(document);
  expect(getComputedStyle(document.documentElement).fontSize)
    .withContext('the root font-size at the Extra large scale, 16px × 1.3')
    .toBe('20.8px');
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
