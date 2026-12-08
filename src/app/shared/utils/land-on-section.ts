import { AccessibilityService } from '../../core/services/accessibility.service';
import { FocusContext, FocusOptions, focusWhenRendered } from './focus-when-rendered';

/**
 * Brings the section `selector` names under the host to the top of the view
 * and focuses it once the next render has settled, for a link that names one
 * of a page's sections (`?section=`). Called on arrival, or once the data the
 * section stands below has arrived, so the render that draws it is the one
 * waited for. A section the page does not have is left alone.
 *
 * The scroll is smooth unless the reader asks for reduced motion, as Upcoming
 * Bills' landing is; `block: 'start'` sets the section just under the fixed
 * header, which `.main-container`'s `scroll-padding-top` keeps clear. The
 * focus itself goes through focusWhenRendered, so a held Enter does not press
 * a button it lands on.
 */
export function landOnSection(
  ctx: FocusContext,
  selector: string,
  options: Omit<FocusOptions, 'scroll'> = {}
): void {
  const reducedMotion = ctx.injector.get(AccessibilityService).reducedMotion();
  focusWhenRendered(ctx, selector, {
    ...options,
    scroll: { block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' }
  });
}
