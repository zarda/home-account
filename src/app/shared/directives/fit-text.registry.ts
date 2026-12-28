import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';

/**
 * A host the registry can measure and rescale. Implemented by
 * `FitTextDirective`; split out so the registry never depends on the
 * directive and the two can be tested apart.
 */
export interface FitTextTarget {
  readonly host: HTMLElement;
  /**
   * The name of the group this target is sized with, or '' for none. Targets
   * registered under one parent that name the same group read at one size.
   */
  readonly group?: string;
  /** Drop any font-size this registry set. Must be a no-op when none was. */
  clearOverride(): void;
  /** How many times wider the content is than its box; 1 means it fits. */
  overflowRatio(): number;
  /** Act on a ratio produced by `overflowRatio`. */
  apply(ratio: number): void;
}

/**
 * Drives every `[appFitText]` on the page from one observer and one frame.
 *
 * The naive shape — a ResizeObserver per element, watching the element —
 * fails twice over. Watching the host feeds the directive its own output: a
 * font-size change alters the host's `scrollWidth`, which wakes the observer,
 * which resizes again. Watching the *parent* cannot do that, because a
 * child's type size does not change its parent's width. And one observer per
 * element is the wrong order of magnitude for a transaction list, where fifty
 * rows carry two amounts each; one observer watching the shared parents costs
 * a fraction of a hundred watching individual spans.
 *
 * Three things wake a re-measure: a parent's width that moves, a value's text
 * that changes, which the directive watches, and a root font size moved by
 * `<html>`'s inline style, which is how the account's text size changes under
 * an open page. That last one resizes the text and leaves a column sized in px
 * as wide as it was, so neither of the others sees it. A change of the
 * browser's own default font size writes no style there and is not seen.
 *
 * Registering reads no style and no layout. It runs inside the page's first
 * change detection, where a read would force a style pass over a document
 * that may not carry its theme class yet, and every colour the class then
 * changes would start its transition. So the root's font size, which the
 * third wake compares with, is first read by the first pass.
 */
@Injectable({ providedIn: 'root' })
export class FitTextRegistry implements OnDestroy {
  private readonly zone = inject(NgZone);

  private readonly byParent = new Map<Element, Set<FitTextTarget>>();
  /** The parent each target was registered under, which its host may have left since. */
  private readonly parents = new Map<FitTextTarget, Element>();
  private readonly dirty = new Set<FitTextTarget>();
  private readonly lastWidth = new Map<Element, number>();

  private resize?: ResizeObserver;
  private rootStyle?: MutationObserver;
  /** The root's computed font size when it was last read; empty until the first pass reads it. */
  private rootFontSize = '';
  private frame = 0;

  register(target: FitTextTarget): void {
    this.watchRootFontSize();
    const parent = target.host.parentElement;
    if (parent) {
      let siblings = this.byParent.get(parent);
      if (!siblings) {
        siblings = new Set();
        this.byParent.set(parent, siblings);
        this.observer().observe(parent);
      }
      siblings.add(target);
      this.parents.set(target, parent);
    }
    this.markDirty(target);
  }

  /**
   * Forgets a target. The lines that stay in its group are queued for the
   * next pass: a group reads at the size its longest line needs, so when that
   * line is the one destroyed the others would otherwise keep a size nothing
   * left in the box asks for.
   */
  unregister(target: FitTextTarget): void {
    this.dirty.delete(target);
    const parent = this.parents.get(target);
    if (!parent) return;
    this.parents.delete(target);
    const siblings = this.byParent.get(parent);
    if (!siblings) return;
    siblings.delete(target);
    if (target.group) {
      for (const mate of siblings) {
        if (mate.group === target.group) this.markDirty(mate);
      }
    }
    if (siblings.size === 0) {
      this.byParent.delete(parent);
      this.lastWidth.delete(parent);
      this.resize?.unobserve(parent);
    }
  }

  /**
   * Stops watching the page. The root element outlives every registry, so an
   * observer left on it would be woken by each later style write there.
   */
  ngOnDestroy(): void {
    this.resize?.disconnect();
    this.rootStyle?.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.byParent.clear();
    this.parents.clear();
    this.dirty.clear();
    this.lastWidth.clear();
  }

  /**
   * Queue a target for the next flush. Cheap and idempotent per frame.
   *
   * The frame is asked for outside the zone, so a resize storm runs no
   * app-wide change detection: a pass writes only each host's style
   * attribute, never component state.
   */
  markDirty(target: FitTextTarget): void {
    this.dirty.add(target);
    if (this.frame) return;
    this.zone.runOutsideAngular(() => {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.flush();
      });
    });
  }

  /**
   * Resize every queued target. Public so the spec can run a pass without
   * waiting on an animation frame.
   *
   * Ordered write-then-read-then-write on purpose: clearing every override
   * first, measuring every target second, and applying third costs the
   * browser one layout for the whole batch. Doing clear/measure/apply per
   * element would force a synchronous layout per element instead.
   *
   * The first pass takes the root's font size too. A later one leaves it to
   * the root's observer: taking a size that observer has not yet compared
   * would hide the change from every target outside this batch.
   */
  flush(): void {
    if (this.dirty.size === 0) return;
    const batch = [...this.dirty];
    this.dirty.clear();
    this.rootFontSize ||= getComputedStyle(document.documentElement).fontSize;

    const groups = this.groupsOf(batch);
    for (const mates of groups.values()) {
      for (const mate of mates) {
        if (!batch.includes(mate)) batch.push(mate);
      }
    }

    for (const target of batch) target.clearOverride();
    const ratios = new Map(batch.map((target) => [target, target.overflowRatio()]));
    for (const mates of groups.values()) {
      const worst = Math.max(...mates.map((mate) => ratios.get(mate) ?? 1));
      for (const mate of mates) ratios.set(mate, worst);
    }
    for (const target of batch) target.apply(ratios.get(target) ?? 1);
  }

  /**
   * The groups the targets of a batch belong to, each with every target of
   * it, queued or not: those registered under the same parent that name the
   * same group. A side's figure in two currencies is two lines in one box,
   * and fitted each on its own the long line read smaller than the short
   * one, 12.4px over 14.5px in one card. A group is measured whole whenever
   * one of its lines is, and every line is given the ratio of the one that
   * overflows most, so they shrink, and at the floor wrap, together. Lines
   * of one group share a stylesheet size; were they to differ, each would
   * scale from its own by the one ratio.
   */
  private groupsOf(batch: readonly FitTextTarget[]): Map<string, FitTextTarget[]> {
    const groups = new Map<string, FitTextTarget[]>();
    const seen = new Map<Element, number>();
    for (const target of batch) {
      const parent = this.parents.get(target);
      if (!target.group || !parent) continue;
      if (!seen.has(parent)) seen.set(parent, seen.size);
      const key = `${seen.get(parent)}:${target.group}`;
      if (groups.has(key)) continue;
      groups.set(key, [...(this.byParent.get(parent) ?? [])].filter((mate) => mate.group === target.group));
    }
    return groups;
  }

  /**
   * The one ResizeObserver, made on first use, which marks a parent's targets
   * only when the parent's width moves: height never decides whether a value
   * fits. Acting on height would start a loop through the other axis: a
   * shrunk value makes the host, and so the parent, shorter, which would wake
   * the observer and shrink the value again.
   */
  private observer(): ResizeObserver {
    if (!this.resize) {
      this.zone.runOutsideAngular(() => {
        this.resize = new ResizeObserver((entries) => {
          for (const entry of entries) {
            const width = entry.contentRect.width;
            const last = this.lastWidth.get(entry.target);
            if (last !== undefined && Math.abs(last - width) < 0.5) continue;
            this.lastWidth.set(entry.target, width);
            for (const target of this.byParent.get(entry.target) ?? []) {
              this.markDirty(target);
            }
          }
        });
      });
    }
    return this.resize!;
  }

  /**
   * Watches `<html>`'s inline style from the first registration on, and marks
   * every target when the root's computed font size has moved. Other code
   * writes custom properties there on every viewport event, so a write that
   * leaves the font size alone marks nothing.
   *
   * It reads nothing when it is set up, since a page is being rendered then.
   * The size to compare with is taken by the first pass (flush), and a write
   * before that marks nothing: every target still waits for that pass, which
   * measures it at the size of the moment.
   */
  private watchRootFontSize(): void {
    if (this.rootStyle) return;
    const root = document.documentElement;
    this.zone.runOutsideAngular(() => {
      this.rootStyle = new MutationObserver(() => {
        if (!this.rootFontSize) return;
        const size = getComputedStyle(root).fontSize;
        if (size === this.rootFontSize) return;
        this.rootFontSize = size;
        for (const targets of this.byParent.values()) {
          for (const target of targets) this.markDirty(target);
        }
      });
      this.rootStyle.observe(root, { attributes: true, attributeFilter: ['style'] });
    });
  }
}
