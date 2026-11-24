import { BehaviorSubject } from 'rxjs';

/**
 * A viewport width standing in for the device, so a spec can rotate a phone.
 * Width features are answered from that width — which covers the app's
 * breakpoint scale and the list's own `(min-width: 768px)` alike — and any
 * query with no width feature in it (reduced motion, forced colours) is handed
 * to the real matcher rather than silently answered "no match".
 *
 * Provided as the CDK's `MediaMatcher`, never in place of `BreakpointObserver`,
 * whose own logic is part of what a smoke spec checks. One class for every
 * smoke spec that renders a page at a width of its own, where four copies
 * stood before.
 */
export class FakeMediaMatcher {
  constructor(private readonly width$: BehaviorSubject<number>) {}

  private evaluate(query: string, width: number): boolean {
    const mins = [...query.matchAll(/\(min-width:\s*([\d.]+)px\)/g)];
    const maxes = [...query.matchAll(/\(max-width:\s*([\d.]+)px\)/g)];
    if (mins.length === 0 && maxes.length === 0) {
      return window.matchMedia(query).matches;
    }
    return (
      mins.every(m => width >= parseFloat(m[1])) && maxes.every(m => width <= parseFloat(m[1]))
    );
  }

  matchMedia(query: string): MediaQueryList {
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const evaluate = (width: number) => this.evaluate(query, width);
    const width$ = this.width$;

    width$.subscribe(width => {
      const event = { media: query, matches: evaluate(width) } as MediaQueryListEvent;
      listeners.forEach(fn => fn(event));
    });

    return {
      media: query,
      get matches() {
        return evaluate(width$.value);
      },
      addListener: (fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeListener: (fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn)
    } as unknown as MediaQueryList;
  }
}
