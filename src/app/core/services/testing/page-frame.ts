/// <reference types="jasmine" />
import { ComponentFixture } from '@angular/core/testing';

/** The width a page is hosted at: wider than any cap a page used to carry, so a centred page shows. */
export const WIDE_HOST_WIDTH = 1400;

/**
 * Hosts the fixture's page in a block as wide as `WIDE_HOST_WIDTH`, and
 * returns it. Karma's window is narrower than the shell's own cap, so a
 * centred wrapper would compute no margin there and prove nothing.
 */
export function hostWide(fixture: ComponentFixture<unknown>): HTMLElement {
  const host = fixture.nativeElement as HTMLElement;
  host.style.display = 'block';
  host.style.width = `${WIDE_HOST_WIDTH}px`;
  return host;
}

/**
 * Fails the case unless the page's outer wrapper stands at the shell's left
 * edge (the host's), pads nothing inline, and caps its width at `maxWidth`:
 * `800px` on a reading page, `none` on every other.
 */
export function expectStandsAtShellEdge(
  fixture: ComponentFixture<unknown>,
  wrapperSelector: string,
  maxWidth: '800px' | 'none'
): void {
  const host = hostWide(fixture);
  fixture.detectChanges();
  const wrapper = host.querySelector<HTMLElement>(wrapperSelector);
  expect(wrapper).withContext(`the wrapper ${wrapperSelector}`).not.toBeNull();
  if (!wrapper) return;
  const style = getComputedStyle(wrapper);
  expect(wrapper.getBoundingClientRect().left).withContext('its left edge is the shell\'s').toBe(host.getBoundingClientRect().left);
  expect(style.paddingInlineStart).withContext('padding-inline-start').toBe('0px');
  expect(style.paddingInlineEnd).withContext('padding-inline-end').toBe('0px');
  expect(style.maxWidth).withContext('max-width').toBe(maxWidth);
}
