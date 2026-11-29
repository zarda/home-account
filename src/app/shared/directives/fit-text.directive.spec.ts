import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';

import { FitTextDirective } from './fit-text.directive';
import { FitTextRegistry } from './fit-text.registry';

/**
 * The directive's whole job is geometric, so these measure real layout rather
 * than assert on the styles it wrote. Same shape as icon-box.spec.ts: the
 * probe is attached to the document, because only an attached element has a
 * layout box, and every container has a fixed width so the result does not
 * depend on the size of the browser window running the test.
 *
 * The containers are flex columns because that is how the directive is used —
 * `.row-amount` and `.nav-item` are both flex, which blockifies the span and
 * gives it a clientWidth to measure against.
 */
@Component({
  standalone: true,
  imports: [FitTextDirective],
  template: `
    <div class="fits-box"><span class="fits" appFitText>-$42.00</span></div>

    <div class="tight-box"><span class="tight" appFitText>-¥123,456,789</span></div>

    <div class="hopeless-box"><span class="hopeless" appFitText>-¥987,654,321,000</span></div>
  `,
  styles: [
    `
      .fits-box,
      .tight-box,
      .hopeless-box {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
      }
      .fits-box {
        width: 300px;
      }
      .tight-box {
        width: 95px;
      }
      .hopeless-box {
        width: 30px;
      }
      .fits,
      .tight,
      .hopeless {
        white-space: nowrap;
        font-size: 16px;
      }
    `,
  ],
})
class FitTextProbeComponent {}

describe('appFitText', () => {
  /**
   * The probe's element, attached to the document before the first pass: a
   * detached element has no layout box, so every measurement would read zero.
   */
  let host: HTMLElement;
  let registry: FitTextRegistry;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FitTextProbeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(FitTextProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();

    registry = TestBed.inject(FitTextRegistry);
    registry.flush();
  });

  afterEach(() => host.remove());

  function el(selector: string): HTMLElement {
    return host.querySelector(selector) as HTMLElement;
  }

  function fontPx(selector: string): number {
    return parseFloat(getComputedStyle(el(selector)).fontSize);
  }

  /** Long enough for a resize-observer callback and the frame it schedules. */
  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 150));
  }

  it('leaves a value that already fits completely untouched', () => {
    const fits = el('.fits');
    expect(fits.style.fontSize).toBe('');
    expect(fits.style.whiteSpace).toBe('');
    expect(fontPx('.fits')).toBeCloseTo(16, 0);
  });

  it('shrinks an oversized value until it fits its column', () => {
    const box = el('.tight-box').getBoundingClientRect();
    const value = el('.tight').getBoundingClientRect();
    expect(value.width).toBeLessThanOrEqual(box.width);
    expect(fontPx('.tight')).toBeLessThan(16);
  });

  it('keeps every character of the value it shrank', () => {
    expect(el('.tight').textContent?.trim()).toBe('-¥123,456,789');
    expect(el('.hopeless').textContent?.trim()).toBe('-¥987,654,321,000');
  });

  it('never scales below the 12px floor of the type scale', () => {
    expect(fontPx('.hopeless')).toBeGreaterThanOrEqual(12);
  });

  it('wraps rather than clips once the floor is reached', () => {
    const hopeless = el('.hopeless');
    expect(hopeless.style.whiteSpace).toBe('normal');
    expect(hopeless.getBoundingClientRect().height).toBeGreaterThan(20);
  });

  it('restores the stylesheet size when the container grows again', async () => {
    expect(fontPx('.tight')).toBeLessThan(16);

    el('.tight-box').style.width = '400px';
    await settle();
    registry.flush();

    expect(fontPx('.tight')).toBeCloseTo(16, 0);
    expect(el('.tight').style.fontSize).toBe('');
  });

  it('does not re-enter its own observer when it writes a font size', async () => {
    await settle();

    const spy = spyOn(registry, 'markDirty').and.callThrough();
    el('.tight').style.fontSize = '9px';
    await settle();

    expect(spy).not.toHaveBeenCalled();
  });

  it('settles instead of oscillating when the parent is sized by its content', async () => {
    await settle();

    const spy = spyOn(registry, 'markDirty').and.callThrough();
    await settle();
    await settle();

    expect(spy).not.toHaveBeenCalled();
    const box = el('.tight-box').getBoundingClientRect();
    expect(el('.tight').getBoundingClientRect().width)
      .withContext('the value still fits its column once settled, not merely quiet')
      .toBeLessThanOrEqual(box.width);
  });

  it('re-measures when the value itself changes', async () => {
    await settle();

    const spy = spyOn(registry, 'markDirty').and.callThrough();
    el('.fits').textContent = '-¥123,456,789,000';
    await settle();

    expect(spy).toHaveBeenCalled();
  });
});
