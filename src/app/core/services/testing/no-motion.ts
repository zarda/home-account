/// <reference types="jasmine" />

import { ANIMATION_MODULE_TYPE, type Provider } from '@angular/core';

/**
 * Turns Material and the CDK overlay's motion off for one TestBed, so a dialog,
 * a snackbar or a menu leaves the DOM when the app is stable instead of after an
 * `animationend` that a headless run may never fire.
 *
 * It answers `ANIMATION_MODULE_TYPE` from `@angular/core` rather than Material's
 * `MATERIAL_ANIMATIONS`: Material reads both, but a bare CDK overlay reads only
 * the former, so the latter would leave it animating.
 */
export function provideNoMotion(): Provider {
  return { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' };
}

/**
 * Marks the running case pending on a page that answers
 * `(prefers-reduced-motion: reduce)`, and does nothing on any other. Called
 * first in a case that reads a transition or an animation while it runs: on
 * such a page the app gives every element a 0.01ms transition and animation
 * (styles.scss), and the test page ends a transition at once
 * (test-page.scss), so there is no run to read. `npm run
 * test:reduced-motion` is such a page, and so is any machine with Reduce
 * Motion on; CI's page answers `no-preference` and runs the case.
 */
export function needsMotion(): void {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  pending('it reads motion while it runs, and this page answers (prefers-reduced-motion: reduce), where every transition ends at once');
}
