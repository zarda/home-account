/// <reference types="jasmine" />
import { TestBed } from '@angular/core/testing';
import { waitOnPage } from './emulator-page';

/**
 * Presses `retry` with focus on it, as a reader at the keyboard does, and
 * reads where focus stands while the read it reopened is still out: the
 * application is ticked, since a routed page's own render runs no hook a
 * hold waits on, until focus has left the document's body and the button or
 * two seconds have passed, and once more after a pause, so a hold that moves
 * on before the read answers is seen. `render` is called before each ask and
 * once after the pause; a case on a routed page hands its harness's
 * `detectChanges`. Fails the case unless focus was on the button before the
 * press, and answers the element that holds focus at the end, the body when
 * nothing held it.
 */
export async function pressAndReadTheHold(
  retry: HTMLButtonElement | null,
  render: () => void = () => undefined
): Promise<Element | null> {
  retry?.focus();
  expect(document.activeElement).withContext('focus on the Retry before the press').toBe(retry);
  retry?.click();
  const held = (): boolean => {
    TestBed.tick();
    return document.activeElement !== document.body && document.activeElement !== retry;
  };
  await waitOnPage('focus stood somewhere once the Retry left', held, render, 2000).catch(() => undefined);
  await new Promise(resolve => setTimeout(resolve, 200));
  render();
  TestBed.tick();
  return document.activeElement;
}
