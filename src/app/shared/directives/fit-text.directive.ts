import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy, inject, input } from '@angular/core';

import { FitTextRegistry, FitTextTarget } from './fit-text.registry';

/**
 * Shrinks a value that does not fit, instead of letting it be cut off.
 *
 * The app's rule is that nothing truncates: text reflows onto more lines, and
 * anything that must stay on one line — an amount above all — scales down
 * until it fits. An ellipsised amount is not a shortened number, it is a
 * different one, and "¥123,4…" gives the reader no way to tell ¥123,400 from
 * ¥123,456,789. Scaling keeps every digit.
 *
 * Put `white-space: nowrap` on the host in the component's own stylesheet.
 * This directive deliberately writes no style at all while the value fits,
 * which is nearly always, so the nowrap has to come from the cascade.
 *
 *     <span class="amount" appFitText>{{ formatAmount() }}</span>
 *
 * Given a name, the attribute groups its host with the others under the same
 * parent that give the same name, and the group reads at one size, the one
 * its longest line needs:
 *
 *     @for (line of lines(); track $index) {
 *       <span class="value" appFitText="lines">{{ line }}</span>
 *     }
 */
@Directive({
  selector: '[appFitText]',
  standalone: true,
})
export class FitTextDirective implements FitTextTarget, AfterViewInit, OnDestroy {
  /**
   * The type scale bottoms out at 12px — `--text-xs`, below which the scale
   * says micro-text is not part of the system. A value scaled past that is
   * unreadable, so the floor is where scaling stops and wrapping starts.
   */
  private static readonly FLOOR_PX = 12;

  readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The attribute's value: the group's name, or '' on a host fitted alone. */
  readonly groupName = input('', { alias: 'appFitText' });

  get group(): string {
    return this.groupName();
  }

  private readonly registry = inject(FitTextRegistry);
  private readonly zone = inject(NgZone);

  /** The stylesheet's font size, re-read on every pass. */
  private base = 0;
  private scaled = false;
  private wrapped = false;
  private mutation?: MutationObserver;

  /**
   * Measures nothing itself: every measurement of a value happens in the
   * registry's batched pass, so a list of fifty of these forces no fifty
   * separate layouts during change detection. The registry watches the
   * parent's width and the root font size, and this the text, which a
   * converted amount changes once the exchange rates load and no resize
   * observer sees, for childList and characterData only: a font-size write is
   * an attribute change, so it never wakes this.
   */
  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.mutation = new MutationObserver(() => this.registry.markDirty(this));
      this.mutation.observe(this.host, { childList: true, characterData: true, subtree: true });
    });

    this.registry.register(this);
  }

  ngOnDestroy(): void {
    this.mutation?.disconnect();
    this.registry.unregister(this);
  }

  /**
   * Nothing is written while the value fits — the overwhelmingly common case
   * does zero DOM work, which is what keeps this affordable in a list that
   * pages fifty rows at a time.
   */
  clearOverride(): void {
    if (!this.scaled && !this.wrapped) return;
    this.host.style.removeProperty('font-size');
    if (this.wrapped) {
      this.host.style.removeProperty('white-space');
      this.host.style.removeProperty('overflow-wrap');
      this.wrapped = false;
    }
    this.scaled = false;
  }

  /**
   * 1 when the content fits; otherwise how many times too wide it is.
   *
   * Two regimes, and the host can be in either depending on how its parent is
   * laid out, so both are measured and the worse one wins:
   *
   *   - The host has a width the container imposed on it — a flex item that
   *     was squeezed, a block. Its box is the space it was given, so
   *     scrollWidth against clientWidth is the answer directly.
   *   - The host is sized to its own content — an inline element, or a flex
   *     item under `align-items: flex-end`, which is exactly how `.row-amount`
   *     stacks its lines. Here scrollWidth *equals* clientWidth no matter how
   *     far the box sticks out, because the box grew with the text. The
   *     overflow is only visible against the parent's content box, less the
   *     room an icon beside the host takes there (iconRoom).
   *
   * Measuring only the first would silently do nothing on the amount column
   * this exists for.
   *
   * Read after clearOverride, so `base` is the size the stylesheet asks for
   * rather than one this directive wrote, and a size that changes at a
   * breakpoint is picked up on the next pass.
   */
  overflowRatio(): number {
    const el = this.host;
    this.base = parseFloat(getComputedStyle(el).fontSize) || 16;

    let ratio = 1;
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
      ratio = el.scrollWidth / el.clientWidth;
    }

    const parent = el.parentElement;
    if (parent) {
      const cs = getComputedStyle(parent);
      const available =
        parent.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const box = el.getBoundingClientRect();
      const room = available - this.iconRoom(parent, cs, box);
      if (room > 0 && box.width > room + 1) {
        ratio = Math.max(ratio, box.width / room);
      }
    }

    return ratio;
  }

  /**
   * How much of the parent's width the icons on the host's own line take, in
   * px: each one's box, its margins, and a flex parent's gap beside it.
   *
   * Icons alone are counted. An icon is a fixed box that neither wraps nor
   * shrinks, so what it takes is gone for the host. A sibling of text can
   * give way or be fitted itself, as a budget's two figures beside each other
   * are, and taking its width off would shrink a value that has room. An
   * icon that is not drawn, is placed out of the flow, or stands on another
   * line takes nothing.
   */
  private iconRoom(parent: HTMLElement, parentStyle: CSSStyleDeclaration, host: DOMRect): number {
    const gap = parentStyle.display.includes('flex') ? parseFloat(parentStyle.columnGap) || 0 : 0;
    let taken = 0;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === this.host || !sibling.matches('mat-icon')) continue;
      const box = sibling.getBoundingClientRect();
      if (box.width === 0 || box.bottom <= host.top || box.top >= host.bottom) continue;
      const cs = getComputedStyle(sibling);
      if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      taken += box.width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0) + gap;
    }
    return taken;
  }

  apply(ratio: number): void {
    if (ratio <= 1) return;

    const target = (this.base / ratio) * 0.98;
    if (target >= FitTextDirective.FLOOR_PX) {
      this.host.style.fontSize = `${target}px`;
      this.scaled = true;
      return;
    }

    this.host.style.fontSize = `${FitTextDirective.FLOOR_PX}px`;
    this.host.style.whiteSpace = 'normal';
    this.host.style.overflowWrap = 'anywhere';
    this.scaled = true;
    this.wrapped = true;
  }
}
