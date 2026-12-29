import { Component, ElementRef, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { pressAndReadTheHold } from './retry-hold';

/** What the page does with focus once its Retry is pressed. */
type Hold = 'heading' | 'heading, then the row' | 'nothing';

/**
 * A failed state with a Retry: the press takes the state away, button and
 * all, and, by `hold`, puts focus on the heading at the next render, moves
 * it on to a row 100 ms later, or leaves it to drop to the page.
 */
@Component({
  template: `
    <h1 #heading tabindex="-1">Budgets</h1>
    <a #row href="#">A row</a>
    @if (failed()) {
      <button type="button" (click)="retry()">Retry</button>
    }
  `
})
class FailedStateHost {
  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  readonly failed = signal(true);
  hold: Hold = 'heading';

  retry(): void {
    this.failed.set(false);
    if (this.hold === 'nothing') return;
    afterNextRender(() => this.heading().nativeElement.focus(), { injector: this.injector });
    if (this.hold === 'heading, then the row') setTimeout(() => this.row().nativeElement.focus(), 100);
  }
}

describe('pressAndReadTheHold', () => {
  let fixture: ComponentFixture<FailedStateHost>;
  let host: HTMLElement;

  const retry = (): HTMLButtonElement | null => host.querySelector('button');

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FailedStateHost] });
    fixture = TestBed.createComponent(FailedStateHost);
    fixture.detectChanges();
    host = fixture.nativeElement;
  });

  it('answers the heading a hand-off put focus on at the render after the press, the button gone', async () => {
    const held = await pressAndReadTheHold(retry());
    expect(retry()).withContext('the Retry, after its press').toBeNull();
    expect(held).toBe(host.querySelector('h1'));
  });

  it('answers where focus moved on to, when a hold does not last the pause', async () => {
    fixture.componentInstance.hold = 'heading, then the row';
    const held = await pressAndReadTheHold(retry());
    expect(held).toBe(host.querySelector('a'));
  });

  it('answers the body when nothing held focus, after its two seconds, and calls the render it was handed', async () => {
    fixture.componentInstance.hold = 'nothing';
    let renders = 0;
    const held = await pressAndReadTheHold(retry(), () => renders++);
    expect(held).toBe(document.body);
    expect(renders).withContext('renders asked for while it waited').toBeGreaterThan(2);
  });

  it('presses the button with focus on it, as a keyboard does', async () => {
    let focusedAtPress: Element | null = null;
    retry()!.addEventListener('click', () => (focusedAtPress = document.activeElement), { once: true });
    const button = retry();
    await pressAndReadTheHold(button);
    expect(focusedAtPress as Element | null).toBe(button);
  });
});
