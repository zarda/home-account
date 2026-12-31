import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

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

/**
 * Two boxes of two lines each, as a summary card stacks a side's figure per
 * currency: a long line that must shrink over a short one that fits. The
 * first box's lines name one group and the second's name none. Verdana is
 * pinned so the long line's width is one this machine and the runner agree
 * on within a pixel.
 */
@Component({
  standalone: true,
  imports: [FitTextDirective],
  template: `
    <div class="box grouped">
      @if (hasLong()) {
        <span class="line long" appFitText="lines">{{ long() }}</span>
      }
      <span class="line short" appFitText="lines">+€12.00</span>
    </div>
    <div class="box apart">
      <span class="line long" appFitText>+US$1,234,567.89</span>
      <span class="line short" appFitText>+€12.00</span>
    </div>
    <div class="box other">
      <span class="line long" appFitText="lines">+US$1,234,567.89</span>
    </div>
  `,
  styles: [
    `
      .box {
        display: flex;
        flex-direction: column;
        width: 140px;
        font-family: Verdana, 'DejaVu Sans', sans-serif;
      }
      .other {
        width: 400px;
      }
      .line {
        white-space: nowrap;
        font-size: 16px;
      }
    `,
  ],
})
class FitTextGroupProbeComponent {
  readonly long = signal('+US$1,234,567.89');
  readonly hasLong = signal(true);
}

describe('appFitText, lines that name one group under one parent', () => {
  let host: HTMLElement;
  let fixture: ComponentFixture<FitTextGroupProbeComponent>;
  let registry: FitTextRegistry;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FitTextGroupProbeComponent] }).compileComponents();
    fixture = TestBed.createComponent(FitTextGroupProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();

    registry = TestBed.inject(FitTextRegistry);
    registry.flush();
  });

  afterEach(() => host.remove());

  const line = (box: string, which: string) => host.querySelector(`.${box} .${which}`) as HTMLElement;
  const px = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize);
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 150));

  it('reads every line of the group at the size its longest line needs, inside the box', () => {
    const long = line('grouped', 'long');
    const short = line('grouped', 'short');

    expect(px(long)).withContext('the long line, shrunk').toBeLessThan(16);
    expect(px(long)).withContext('above the floor, so it is a size that was fitted').toBeGreaterThan(12);
    expect(px(short)).withContext('the short line, at the long line\'s size').toBe(px(long));
    expect(long.getBoundingClientRect().width).toBeLessThanOrEqual(140);
    expect(short.style.whiteSpace).withContext('no wrap asked of a line that fits').toBe('');
  });

  it('leaves lines that name no group each at its own size, as before', () => {
    expect(px(line('apart', 'long'))).toBeLessThan(16);
    expect(px(line('apart', 'short'))).toBe(16);
    expect(line('apart', 'short').style.fontSize).toBe('');
  });

  it('keeps a group to its own parent: a line of the same name in a roomy box keeps the stylesheet\'s size', () => {
    expect(px(line('other', 'long'))).toBe(16);
    expect(line('other', 'long').style.fontSize).toBe('');
  });

  it('gives every line its size back when the long one shortens, though only that line changed', async () => {
    fixture.componentInstance.long.set('+US$1.00');
    fixture.detectChanges();
    await settle();

    expect(px(line('grouped', 'long'))).toBe(16);
    expect(px(line('grouped', 'short'))).withContext('the short line, measured again with the line that changed').toBe(16);
    expect(line('grouped', 'short').style.fontSize).toBe('');
  });

  it('gives the lines that stay their size back when the group\'s longest line is destroyed', () => {
    const short = line('grouped', 'short');
    expect(px(short)).withContext('held down by the long line').toBeLessThan(16);

    fixture.componentInstance.hasLong.set(false);
    fixture.detectChanges();
    registry.flush();

    expect(line('grouped', 'long')).toBeNull();
    expect(px(short)).toBe(16);
    expect(short.style.fontSize).toBe('');
  });

  it('wraps every line of the group at the floor once its longest cannot fit there', async () => {
    (host.querySelector('.grouped') as HTMLElement).style.width = '40px';
    await settle();

    for (const which of ['long', 'short']) {
      expect(px(line('grouped', which))).withContext(which).toBe(12);
      expect(line('grouped', which).style.whiteSpace).withContext(which).toBe('normal');
    }
  });
});

/**
 * One figure in boxes of one width, each with an icon standing somewhere
 * else: beside it on its line, over it on a line of its own, or out of the
 * flow. Verdana is pinned, and each box is cut from the figure's own width.
 */
@Component({
  standalone: true,
  imports: [FitTextDirective, MatIconModule],
  template: `
    <div class="box alone"><span class="figure" appFitText>-$1,234,567.89</span></div>
    <div class="box before"><mat-icon class="mark">flag</mat-icon><span class="figure" appFitText>-$1,234,567.89</span></div>
    <div class="box after gapped"><span class="figure" appFitText>-$1,234,567.89</span><mat-icon class="mark plain">flag</mat-icon></div>
    <div class="box over"><mat-icon class="mark">flag</mat-icon><span class="figure" appFitText>-$1,234,567.89</span></div>
    <div class="box placed"><mat-icon class="mark">flag</mat-icon><span class="figure" appFitText>-$1,234,567.89</span></div>
    <div class="box hidden"><mat-icon class="mark">flag</mat-icon><span class="figure" appFitText>-$1,234,567.89</span></div>
  `,
  styles: [
    `
      .box {
        display: flex;
        align-items: center;
        font-family: Verdana, 'DejaVu Sans', sans-serif;
      }
      .figure {
        white-space: nowrap;
        font-size: 24px;
      }
      .mark {
        flex-shrink: 0;
        width: 16px;
        height: 16px;
        font-size: 16px;
        overflow: hidden;
        margin-inline-end: 4px;
      }
      .plain {
        margin: 0;
      }
      .gapped {
        column-gap: 6px;
      }
      .over {
        flex-direction: column;
        align-items: flex-start;
      }
      .placed {
        position: relative;
      }
      .placed .mark {
        position: absolute;
        inset: 0 auto auto 0;
      }
      .hidden .mark {
        display: none;
      }
    `,
  ],
})
class FitTextIconProbeComponent {}

describe('appFitText, beside an icon', () => {
  let host: HTMLElement;
  let registry: FitTextRegistry;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FitTextIconProbeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(FitTextIconProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    registry = TestBed.inject(FitTextRegistry);
  });

  afterEach(() => host.remove());

  const box = (name: string) => host.querySelector(`.${name}`) as HTMLElement;
  const figure = (name: string) => box(name).querySelector('.figure') as HTMLElement;

  /** Cuts every box to the figure's own width and `spare` px, which has the registry measure again. */
  function fitWithin(spare: number): void {
    registry.flush();
    const natural = figure('alone').getBoundingClientRect().width;
    for (const each of Array.from(host.querySelectorAll<HTMLElement>('.box'))) {
      each.style.width = `${Math.ceil(natural) + spare}px`;
    }
  }

  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 150));

  for (const [name, beside] of [
    ['before', 'a margin between them'],
    ['after', 'a gap between them'],
  ] as const) {
    it(`shrinks a figure that fits its box alone and not with the icon ${name} it, ${beside}`, async () => {
      fitWithin(2);
      await settle();

      const edge = box(name).getBoundingClientRect();
      const children = Array.from(box(name).children).map(child => child.getBoundingClientRect());
      expect(parseFloat(getComputedStyle(figure(name)).fontSize)).withContext("the figure's size, px").toBeLessThan(24);
      expect(Math.max(...children.map(child => child.right)))
        .withContext('the right edge of the figure and its icon against the box, px')
        .toBeLessThanOrEqual(edge.right + 1);
    });

    it(`leaves a figure at its stylesheet's size where the box holds it and the icon ${name} it`, async () => {
      fitWithin(24);
      await settle();

      expect(figure(name).style.fontSize).toBe('');
    });
  }

  for (const [name, where] of [
    ['alone', 'with no icon beside it'],
    ['over', 'under an icon on a line of its own'],
    ['placed', 'beside an icon placed out of the flow'],
    ['hidden', 'beside an icon that is not shown'],
  ] as const) {
    it(`gives a figure the whole box ${where}`, async () => {
      fitWithin(2);
      await settle();

      expect(figure(name).style.fontSize).toBe('');
    });
  }
});
