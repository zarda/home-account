import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';

import { FitTextDirective } from './fit-text.directive';
import { FitTextRegistry, FitTextTarget } from './fit-text.registry';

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

    <div class="rooted-box"><span class="rooted" appFitText>$850,353.36</span></div>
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
      .rooted-box {
        display: flex;
        flex-direction: column;
        width: 600px;
        font-family: Verdana, 'DejaVu Sans', sans-serif;
      }
      .rooted {
        white-space: nowrap;
        font-size: 1.5rem;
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
  let fixture: ComponentFixture<FitTextProbeComponent>;
  let registry: FitTextRegistry;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FitTextProbeComponent] }).compileComponents();
    fixture = TestBed.createComponent(FitTextProbeComponent);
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

  describe('under a root font size that changes', () => {
    const root = document.documentElement;
    let foundStyle: string | null;

    /**
     * Cuts the column to the figure's own width at the default root size and
     * a little over, so in any font the figure fits there and does not at
     * 1.3. The wait lets the first resize callbacks pass: what re-measures
     * after it is the root's doing.
     */
    async function cutColumnToFigure(): Promise<void> {
      const range = document.createRange();
      range.selectNodeContents(el('.rooted'));
      const natural = range.getBoundingClientRect().width;
      el('.rooted-box').style.width = `${Math.ceil(natural * 1.05)}px`;
      await settle();
    }

    beforeEach(async () => {
      foundStyle = root.getAttribute('style');
      root.style.removeProperty('--app-font-scale');
      await cutColumnToFigure();
    });

    afterEach(() => {
      if (foundStyle === null) root.removeAttribute('style');
      else root.setAttribute('style', foundStyle);
    });

    it('fits a value again when the root font size grows under it', async () => {
      const value = el('.rooted');
      const before = fontPx('.rooted');
      expect(value.style.fontSize).withContext('it fits at the default root size').toBe('');

      root.style.setProperty('--app-font-scale', '1.3');
      expect(fontPx('.rooted'))
        .withContext('the root rule reaches the value')
        .toBeCloseTo(before * 1.3, 1);
      await settle();

      expect(value.scrollWidth).toBeLessThanOrEqual(value.clientWidth + 1);
      expect(value.style.fontSize).not.toBe('');
    });

    it('gives a shrunk value its room back when the root font size goes back', async () => {
      root.style.setProperty('--app-font-scale', '1.3');
      await settle();
      expect(el('.rooted').style.fontSize).withContext('it was shrunk at 1.3').not.toBe('');

      root.style.removeProperty('--app-font-scale');
      await settle();

      expect(el('.rooted').style.fontSize).toBe('');
    });

    it('does not re-measure on a root style write that leaves the font size alone', async () => {
      const spy = spyOn(registry, 'markDirty').and.callThrough();

      root.style.setProperty('--keyboard-inset', '10px');
      await settle();

      expect(spy).not.toHaveBeenCalled();
    });

    it('lets go of a value whose host left its parent before it was destroyed', async () => {
      el('.rooted').remove();
      fixture.destroy();
      const spy = spyOn(registry, 'markDirty').and.callThrough();

      root.style.setProperty('--app-font-scale', '1.3');
      await settle();

      expect(spy).not.toHaveBeenCalled();
    });

    it('measures nothing more once its registry is destroyed: no pass is left waiting, and a root font size that changes asks for none', async () => {
      const target = jasmine.createSpyObj<FitTextTarget>(
        'target',
        { clearOverride: undefined, overflowRatio: 1, apply: undefined },
        { host: document.body.appendChild(document.createElement('span')) }
      );
      try {
        registry.register(target);
        const markDirty = spyOn(registry, 'markDirty').and.callThrough();

        TestBed.resetTestingModule();
        root.style.setProperty('--app-font-scale', '1.3');
        await settle();

        expect(target.overflowRatio).withContext('the pass its registration asked for').not.toHaveBeenCalled();
        expect(markDirty).withContext('the root font size, changed').not.toHaveBeenCalled();
      } finally {
        target.host.remove();
      }
    });

    it('leaves the root font size to its observer after the first pass, so a pass over one value hides the change from none of the rest', async () => {
      const one = jasmine.createSpyObj<FitTextTarget>(
        'one',
        { clearOverride: undefined, overflowRatio: 1, apply: undefined },
        { host: document.createElement('span') }
      );
      registry.flush();

      root.style.setProperty('--app-font-scale', '1.3');
      registry.markDirty(one);
      registry.flush();
      await settle();
      registry.flush();

      const value = el('.rooted');
      expect(one.overflowRatio).withContext('the pass over the one value').toHaveBeenCalledTimes(1);
      expect(value.style.fontSize).withContext('the other value, shrunk to its column').not.toBe('');
      expect(value.scrollWidth).withContext('the other value, inside its column').toBeLessThanOrEqual(value.clientWidth + 1);
    });

    it('stops watching the root element once its registry is destroyed', async () => {
      registry.flush();
      TestBed.resetTestingModule();
      const computed = spyOn(window, 'getComputedStyle').and.callThrough();

      root.style.setProperty('--app-font-scale', '1.3');
      await settle();

      expect(computed).not.toHaveBeenCalled();
    });
  });
});

describe('appFitText, before its registry has measured anything', () => {
  const root = document.documentElement;
  let foundStyle: string | null;
  let host: HTMLElement;
  let fixture: ComponentFixture<FitTextProbeComponent>;
  let registry: FitTextRegistry;

  beforeEach(async () => {
    foundStyle = root.getAttribute('style');
    root.style.removeProperty('--app-font-scale');
    await TestBed.configureTestingModule({ imports: [FitTextProbeComponent] }).compileComponents();
    fixture = TestBed.createComponent(FitTextProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    registry = TestBed.inject(FitTextRegistry);
  });

  afterEach(() => {
    host.remove();
    if (foundStyle === null) root.removeAttribute('style');
    else root.setAttribute('style', foundStyle);
  });

  function rooted(): HTMLElement {
    return host.querySelector('.rooted') as HTMLElement;
  }

  /**
   * Cuts the column to a little over the figure's own width at the default
   * root size, so in any font it fits there and does not at 1.3.
   */
  function cutColumnToFigure(): void {
    const range = document.createRange();
    range.selectNodeContents(rooted());
    const box = host.querySelector('.rooted-box') as HTMLElement;
    box.style.width = `${Math.ceil(range.getBoundingClientRect().width * 1.05)}px`;
  }

  /** Long enough for a resize-observer callback and the frame it schedules. */
  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 150));
  }

  /**
   * Sets the text size on the root and waits until the root's observers have
   * heard of it: this one is the newest, so it is told last. No frame runs
   * meanwhile, so no pass does.
   */
  function setRootScale(scale: string): Promise<void> {
    return new Promise((resolve) => {
      const heard = new MutationObserver(() => {
        heard.disconnect();
        resolve();
      });
      heard.observe(root, { attributes: true, attributeFilter: ['style'] });
      root.style.setProperty('--app-font-scale', scale);
    });
  }

  function expectFittedAtLargerSize(): void {
    const value = rooted();
    expect(value.style.fontSize).withContext('shrunk to its column').not.toBe('');
    expect(value.scrollWidth).withContext('inside its column').toBeLessThanOrEqual(value.clientWidth + 1);
  }

  it('reads no computed style while its page is first rendered, and still follows a text size that changes after', async () => {
    const computed = spyOn(window, 'getComputedStyle').and.callThrough();
    fixture.detectChanges();
    expect(rooted()).withContext('the figure, rendered').not.toBeNull();
    expect(computed).not.toHaveBeenCalled();

    cutColumnToFigure();
    registry.flush();
    await settle();
    expect(rooted().style.fontSize).withContext('it fits at the default root size').toBe('');

    root.style.setProperty('--app-font-scale', '1.3');
    await settle();

    expectFittedAtLargerSize();
  });

  it('fits a value to the text size set before its first pass, and asks for no other pass on its account', async () => {
    fixture.detectChanges();
    cutColumnToFigure();
    const markDirty = spyOn(registry, 'markDirty').and.callThrough();

    await setRootScale('1.3');
    expect(markDirty).withContext('every value still waits for the first pass').not.toHaveBeenCalled();
    registry.flush();

    expectFittedAtLargerSize();
  });
});
