import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, NgZone, inject } from '@angular/core';

/** The root's custom property that holds how far the visible box stands below the layout viewport's top. */
export const VISUAL_TOP = '--visual-top';

/** The root's custom property that holds the visible box's height. */
export const VISUAL_HEIGHT = '--visual-height';

/** What the service reads of `window.visualViewport`, and the two events it listens to. */
export type VisualViewportLike = Pick<VisualViewport, 'offsetTop' | 'height' | 'scale' | 'addEventListener' | 'removeEventListener'>;

/** The window's visual viewport, or null in a browser that has none. A spec provides a stand-in. */
export const VISUAL_VIEWPORT = new InjectionToken<VisualViewportLike | null>('VISUAL_VIEWPORT', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).defaultView?.visualViewport ?? null,
});

/** How far the visible box may fall short of the layout viewport and still count as whole. */
const WHOLE_WITHIN_PX = 1;

/** How far the scale may stand from 1 and still count as no pinch zoom. */
const UNZOOMED_WITHIN = 0.01;

/**
 * Tells the stylesheet where the visible part of the window is while a software keyboard covers the rest.
 *
 * WebKit on iOS does not resize the layout viewport for the keyboard: it shrinks the visual viewport, and
 * pans it down the layout viewport to bring the focused field into view. A `position: fixed` box is laid
 * against the layout viewport, so a dialog centred in it goes up with the pan, its title under the status
 * bar or off the screen. No media query or unit reads the visual viewport, so its top and height are
 * written to the root as `--visual-top` and `--visual-height`, and `styles.scss` lays a dialog in that box.
 *
 * Both are written only while the visible box is shorter than the layout viewport or panned in it, and
 * the page is not pinch-zoomed; otherwise both are taken away, and every rule that reads them falls back
 * to what it was. A zoomed reader moves the visual viewport on purpose, and a dialog that followed would
 * be a dialog that cannot be panned across. The viewport's events are heard outside the zone: they fire
 * through a scroll, and nothing they change is drawn by a template.
 *
 * A property is written only when its figure has moved since the last write, and taken away only while
 * it is there: a scroll event comes with every frame of a pan, and a write to the root's style, changed
 * or not, asks the page for a style pass.
 */
@Injectable({ providedIn: 'root' })
export class VisualViewportService {
  private readonly viewport = inject(VISUAL_VIEWPORT);
  private readonly document = inject(DOCUMENT);
  /** The two figures as last written to the root, or null while neither is there. */
  private written: { top: string; height: string } | null = null;

  constructor() {
    const viewport = this.viewport;
    if (!viewport) return;
    const follow = (): void => this.follow(viewport);
    inject(NgZone).runOutsideAngular(() => {
      viewport.addEventListener('resize', follow);
      viewport.addEventListener('scroll', follow);
    });
    inject(DestroyRef).onDestroy(() => {
      viewport.removeEventListener('resize', follow);
      viewport.removeEventListener('scroll', follow);
      this.forget();
    });
    follow();
  }

  private follow(viewport: VisualViewportLike): void {
    const layoutHeight = this.document.defaultView?.innerHeight ?? viewport.height;
    const unzoomed = Math.abs(viewport.scale - 1) < UNZOOMED_WITHIN;
    const partial = viewport.height < layoutHeight - WHOLE_WITHIN_PX || viewport.offsetTop > 0;
    if (!unzoomed || !partial) {
      this.forget();
      return;
    }
    const root = this.document.documentElement.style;
    const top = `${viewport.offsetTop}px`;
    const height = `${viewport.height}px`;
    if (top !== this.written?.top) root.setProperty(VISUAL_TOP, top);
    if (height !== this.written?.height) root.setProperty(VISUAL_HEIGHT, height);
    this.written = { top, height };
  }

  private forget(): void {
    if (!this.written) return;
    this.written = null;
    const root = this.document.documentElement.style;
    root.removeProperty(VISUAL_TOP);
    root.removeProperty(VISUAL_HEIGHT);
  }
}
