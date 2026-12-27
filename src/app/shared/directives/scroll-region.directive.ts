import { DestroyRef, Directive, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';

/** What makes a host a scroll region, and what is taken off it when it stops being one. */
const REGION_ATTRIBUTES = ['tabindex', 'role', 'aria-labelledby'] as const;

/**
 * How far a scroll size may pass the client size and the content still
 * count as fitting. Both are whole pixels, each rounded on its own, so a
 * box that holds its content exactly can read one pixel short of it.
 */
const ROUNDING_PX = 1;

/**
 * Makes a scroller the keyboard can reach of its host, for as long as the
 * host has more than it shows and no longer.
 *
 * A box that scrolls and holds nothing focusable cannot be scrolled from
 * the keyboard in every browser, and axe's `scrollable-region-focusable`
 * fails it. While the host overflows, down or sideways, it is a tab stop
 * (`tabindex="0"`) and a region (`role="region"`) named by the element
 * whose id the directive is given (`aria-labelledby`); once focused, the
 * browser's own arrow and page keys scroll it. A host that fits gets none
 * of the three: a tab stop that scrolls nothing is a stop for nothing, and
 * a named region is a landmark a screen reader lists. The same host can be
 * both in turn, a dialog's message that fits a desktop window and scrolls
 * on a phone, so the host is measured and not declared.
 *
 * The host is the scroller: its own stylesheet gives it `overflow`.
 *
 *     <h2 id="details-title">Monthly Details</h2>
 *     <div class="table-container" [appScrollRegion]="'details-title'">…</div>
 *
 * It is measured in the render hook, which needs no frame, and again on
 * every report of a size: the host's, and each element child's, since
 * content that grows inside a host whose own box stays put resizes a child
 * and not the host. The children are observed anew whenever one is added or
 * removed. What this cannot see is content that outgrows the host with no
 * child changing size: text that stands in the host with no element round
 * it, a descendant that spills out of a child of fixed size, one placed
 * out of flow. Give such content an element child of its own size.
 *
 * Writing the three attributes changes no size and no child, so neither
 * observer is woken by its own work.
 *
 * The size observer reports only with a frame. The child-list observer needs
 * none, but it watches the host's own children alone, so a column that comes
 * back inside the table does not wake it. A caller that has to read the
 * answer in the render its content changed in, as a hand-off of focus to the
 * region does, asks for the measurement itself (`remeasure`).
 *
 * A host that stops overflowing while it holds focus keeps all three until
 * focus leaves it. Without its `tabindex` a box that no longer scrolls
 * cannot hold focus, and the browser drops focus to the page at once: the
 * reader's next Tab would start from the top of the document, or of the
 * dialog.
 *
 * Home and End are the one pair of keys it takes, and only where the
 * browser would spend them elsewhere. Both scroll down and up: on a host
 * that overflows sideways and not downward they find nothing to scroll in
 * it and scroll the page behind it instead. There the host's own keydown
 * takes them, with no modifier held: Home to the start of the line, End to
 * its end, at once, and the press is cancelled so the page stays put. The
 * ends follow the host's direction. On a host that overflows downward they
 * stay the browser's keys for its top and its bottom, a key from a control
 * inside the host is that control's, and the arrows, the page keys and
 * Space are never taken.
 */
@Directive({
  selector: '[appScrollRegion]',
  standalone: true,
})
export class ScrollRegionDirective {
  /** The id of the element whose words name the region. */
  readonly appScrollRegion = input.required<string>();

  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the host carries the three attributes now. */
  private region = false;

  constructor() {
    afterNextRender(() => {
      this.measure();
      this.watch();
    });

    effect(() => {
      const id = this.appScrollRegion();
      if (this.region) this.host.setAttribute('aria-labelledby', id);
    });
  }

  /**
   * Measures at once, by the same rule as every other measurement, for a
   * caller that cannot wait for an observer to report.
   */
  remeasure(): void {
    this.measure();
  }

  private overflowsDownward(): boolean {
    return this.host.scrollHeight - this.host.clientHeight > ROUNDING_PX;
  }

  private overflowsSideways(): boolean {
    return this.host.scrollWidth - this.host.clientWidth > ROUNDING_PX;
  }

  /**
   * Gives the host the three attributes when it overflows and takes them
   * off when it fits, unless it fits with focus on it: then they stay until
   * `focusLeft`, which the blur listener passes, so the answer does not
   * lean on what the document calls its active element while a blur is
   * being dispatched.
   */
  private measure(focusLeft = false): void {
    const overflows = this.overflowsDownward() || this.overflowsSideways();
    if (overflows === this.region) return;
    if (!overflows && !focusLeft && this.host.ownerDocument.activeElement === this.host) return;
    this.region = overflows;
    if (overflows) {
      this.host.setAttribute('tabindex', '0');
      this.host.setAttribute('role', 'region');
      this.host.setAttribute('aria-labelledby', this.appScrollRegion());
    } else {
      for (const name of REGION_ATTRIBUTES) this.host.removeAttribute(name);
    }
  }

  /**
   * Measures again on each size report and each change of children, and
   * when focus leaves the host, and hears the host's keys. Built in the
   * render hook, so outside the zone: a report, a blur or a key starts no
   * change detection.
   */
  private watch(): void {
    if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return;
    const sizes = new ResizeObserver(() => this.measure());
    const observeSizes = (): void => {
      sizes.disconnect();
      sizes.observe(this.host);
      for (const child of Array.from(this.host.children)) sizes.observe(child);
    };
    const children = new MutationObserver(() => {
      observeSizes();
      this.measure();
    });
    const onBlur = (): void => this.measure(true);
    const onKeydown = (event: KeyboardEvent): void => this.toAnEnd(event);

    observeSizes();
    children.observe(this.host, { childList: true });
    this.host.addEventListener('blur', onBlur);
    this.host.addEventListener('keydown', onKeydown);
    this.destroyRef.onDestroy(() => {
      sizes.disconnect();
      children.disconnect();
      this.host.removeEventListener('blur', onBlur);
      this.host.removeEventListener('keydown', onKeydown);
    });
  }

  /**
   * Home and End on the host itself, with nothing held, while it overflows
   * sideways and not downward, read as the key comes: scrolls to that end
   * of the line and cancels the press. The end is asked for as the whole
   * scroll width, which the browser holds to the last position there is;
   * right to left the start is 0 and the end lies below it.
   */
  private toAnEnd(event: KeyboardEvent): void {
    if (event.target !== this.host) return;
    if (event.key !== 'Home' && event.key !== 'End') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (this.overflowsDownward() || !this.overflowsSideways()) return;
    const end = getComputedStyle(this.host).direction === 'rtl' ? -this.host.scrollWidth : this.host.scrollWidth;
    this.host.scrollTo({ left: event.key === 'Home' ? 0 : end, behavior: 'instant' });
    event.preventDefault();
  }
}
