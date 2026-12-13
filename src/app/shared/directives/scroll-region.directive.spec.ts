import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FocusMonitor } from '@angular/cdk/a11y';

import { ScrollRegionDirective } from './scroll-region.directive';
import {
  accessibleName,
  afterTwoFrames,
  axeOptions,
  outlineClippedBy,
  runRefusingSkips,
  summarizeViolations,
  tokenValue,
} from '../../core/services/testing';

/**
 * A scroller 200px wide whose height and whose blocks' heights the case
 * sets, each block a line of words (axe passes over a scroller that holds no
 * content). Geometry alone decides every case, so the host stands in the
 * document with sizes of its own and no face is read: a block's height is
 * set, not laid out from its words. The frame round the scroller hides what
 * leaves it, with 8px of room on every side, or none when `tight`.
 *
 * The scroller draws no scrollbar, as a phone lays its own over the content.
 * Karma's Chrome gives a scroller a scrollbar that takes room from it, so
 * content that starts to overflow would narrow the host's own content box
 * and be reported as a change of the host's size, whatever watched the
 * content.
 */
@Component({
  standalone: true,
  imports: [ScrollRegionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 id="probe-title">Monthly Details</h2>
    <h2 id="other-title">Delete this account?</h2>
    <div class="frame" [class.tight]="tight()">
      <div class="scroller" [appScrollRegion]="titleId()" [style.block-size.px]="room()">
        @for (block of blocks(); track $index) {
          <p class="block" [style.block-size.px]="block">A line of the message</p>
        }
      </div>
    </div>
    <button type="button" class="elsewhere">Elsewhere</button>
  `,
  styles: [
    `
      .frame {
        inline-size: 200px;
        padding: 8px;
        overflow: hidden;
      }
      .frame.tight {
        padding: 0;
      }
      .scroller {
        overflow: auto;
        scrollbar-width: none;
      }
      .block {
        margin: 0;
        overflow: hidden;
      }
    `,
  ],
})
class ScrollRegionProbeComponent {
  readonly titleId = signal('probe-title');
  readonly room = signal(100);
  readonly blocks = signal<readonly number[]>([40]);
  readonly tight = signal(false);
}

/** The three attributes the directive gives and takes, as they stand on `host`. */
function given(host: HTMLElement): { tabindex: string | null; role: string | null; labelledby: string | null } {
  return {
    tabindex: host.getAttribute('tabindex'),
    role: host.getAttribute('role'),
    labelledby: host.getAttribute('aria-labelledby'),
  };
}

const NOTHING = { tabindex: null, role: null, labelledby: null };
const A_REGION = { tabindex: '0', role: 'region', labelledby: 'probe-title' };

describe('ScrollRegionDirective', () => {
  let fixture: ComponentFixture<ScrollRegionProbeComponent>;
  let probe: ScrollRegionProbeComponent;

  /** Renders the probe with `room` for its scroller and `blocks` inside it, runs the render hook, and gives the scroller back. */
  function render(room: number, blocks: readonly number[]): HTMLElement {
    fixture = TestBed.createComponent(ScrollRegionProbeComponent);
    probe = fixture.componentInstance;
    probe.room.set(room);
    probe.blocks.set(blocks);
    fixture.detectChanges();
    TestBed.tick();
    return fixture.nativeElement.querySelector('.scroller') as HTMLElement;
  }

  /** Renders what the case changed and waits for the sizes and the nodes it moved to be reported. */
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await afterTwoFrames();
  }

  it('gives a host that fits no tab stop, no role and no name, at its first render and once its sizes have been reported', async () => {
    const host = render(100, [40]);

    expect(host.scrollHeight).withContext('the content, inside the host').toBeLessThanOrEqual(host.clientHeight);
    expect(given(host)).withContext('at the first render').toEqual(NOTHING);
    expect(host.tabIndex).withContext('no tab stop').toBe(-1);

    await afterTwoFrames();
    expect(given(host)).withContext('after the first size reports').toEqual(NOTHING);
  });

  it('makes a host that overflows downward a tab stop and a region named by the element whose id it was given, at its first render, before any size is reported', () => {
    const host = render(100, [40, 40, 40]);

    expect(host.scrollHeight).withContext('120px of blocks in a 100px host').toBeGreaterThan(host.clientHeight);
    expect(given(host)).withContext('read in the task of the render, before a frame could report a size').toEqual(A_REGION);
    expect(host.tabIndex).withContext('a tab stop').toBe(0);
    expect(accessibleName(host)).withContext("its name, the title's words").toBe('Monthly Details');
  });

  it('takes all three away when a block leaves and the rest fits, and gives them back when the block returns', async () => {
    const host = render(100, [40, 40, 40]);
    expect(given(host)).withContext('three blocks').toEqual(A_REGION);

    probe.blocks.set([40, 40]);
    await settle();
    expect(given(host)).withContext('two blocks, 80px in 100px').toEqual(NOTHING);

    probe.blocks.set([40, 40, 40]);
    await settle();
    expect(given(host)).withContext('three blocks again').toEqual(A_REGION);
  });

  it('follows a block that grows and shrinks inside a host whose own box stays as it was, with no node added or removed', async () => {
    const host = render(100, [40, 40]);
    const box = host.getBoundingClientRect().toJSON();
    const nodes = Array.from(host.children);
    expect(given(host)).withContext('80px in 100px').toEqual(NOTHING);

    probe.blocks.set([40, 90]);
    await settle();
    expect(Array.from(host.children)).withContext('the same nodes').toEqual(nodes);
    expect(host.getBoundingClientRect().toJSON()).withContext("the host's own box, unchanged").toEqual(box);
    expect(host.clientWidth).withContext('no scrollbar took room from it').toBe(host.offsetWidth);
    expect(given(host)).withContext('130px in 100px').toEqual(A_REGION);

    probe.blocks.set([40, 40]);
    await settle();
    expect(given(host)).withContext('80px in 100px again').toEqual(NOTHING);
  });

  it('takes them away when the host grows to hold what it has, its content untouched, and gives them back when it shrinks', async () => {
    const host = render(100, [40, 40, 40]);
    expect(given(host)).withContext('120px in 100px').toEqual(A_REGION);

    probe.room.set(140);
    await settle();
    expect(given(host)).withContext('120px in 140px').toEqual(NOTHING);

    probe.room.set(100);
    await settle();
    expect(given(host)).withContext('120px in 100px again').toEqual(A_REGION);
  });

  it('watches a block added after the first render: when that block later grows, the host becomes a region', async () => {
    const host = render(100, [40]);

    probe.blocks.set([40, 40]);
    await settle();
    expect(host.children.length).withContext('a second block, added').toBe(2);
    expect(given(host)).withContext('80px in 100px').toEqual(NOTHING);

    probe.blocks.set([40, 90]);
    await settle();
    expect(given(host)).withContext('the added block, grown: 130px in 100px').toEqual(A_REGION);
  });

  it('reads content one pixel past the host as fitting, since both sizes are rounded, and two pixels past as overflowing', async () => {
    const host = render(100, [101]);
    expect(host.scrollHeight - host.clientHeight).withContext('one pixel past').toBe(1);
    expect(given(host)).withContext('one pixel past').toEqual(NOTHING);

    probe.blocks.set([102]);
    await settle();
    expect(host.scrollHeight - host.clientHeight).withContext('two pixels past').toBe(2);
    expect(given(host)).withContext('two pixels past').toEqual(A_REGION);
  });

  it(
    "passes axe's scrollable-region-focusable on a host that overflows, a rule the same host fails with the three attributes taken off it by hand",
    async () => {
      const host = render(100, [40, 40, 40]);
      const rule = { ...axeOptions(), runOnly: { type: 'rule' as const, values: ['scrollable-region-focusable'] } };

      expect(summarizeViolations(await runRefusingSkips(host, rule)))
        .withContext('as the directive leaves it')
        .toEqual([]);

      for (const name of ['tabindex', 'role', 'aria-labelledby']) host.removeAttribute(name);
      expect(summarizeViolations(await runRefusingSkips(host, rule)))
        .withContext('the same scroller with no tab stop')
        .toEqual(['scrollable-region-focusable (1): .scroller']);
    },
    15000
  );

  it('keeps the tab stop while the region itself holds focus and stops overflowing, so focus does not fall to the page, and gives it up when focus leaves', async () => {
    const host = render(100, [40, 40, 40]);
    const elsewhere = fixture.nativeElement.querySelector('.elsewhere') as HTMLElement;
    host.focus();
    expect(document.activeElement).withContext('focus, on the region').toBe(host);

    probe.blocks.set([40]);
    await settle();
    expect(host.scrollHeight).withContext('the content, inside the host now').toBeLessThanOrEqual(host.clientHeight);
    expect(document.activeElement).withContext('focus, still on the region').toBe(host);
    expect(given(host)).withContext('held while it has focus').toEqual(A_REGION);

    elsewhere.focus();
    expect(document.activeElement).withContext('focus, moved on').toBe(elsewhere);
    expect(given(host)).withContext('once focus has left').toEqual(NOTHING);
  });

  it('keeps a region that overflows again before focus leaves it, and after', async () => {
    const host = render(100, [40, 40, 40]);
    const elsewhere = fixture.nativeElement.querySelector('.elsewhere') as HTMLElement;
    host.focus();

    probe.blocks.set([40]);
    await settle();
    probe.blocks.set([40, 40, 40]);
    await settle();
    expect(given(host)).withContext('overflowing again, focus still on it').toEqual(A_REGION);

    elsewhere.focus();
    expect(given(host)).withContext('focus gone, still overflowing').toEqual(A_REGION);
  });

  it('names the region by the new element when the id it is given changes, and gives a host that fits nothing for it', async () => {
    const host = render(100, [40, 40, 40]);

    probe.titleId.set('other-title');
    fixture.detectChanges();
    expect(given(host)).withContext('the new id').toEqual({ ...A_REGION, labelledby: 'other-title' });
    expect(accessibleName(host)).withContext("its name, the other title's words").toBe('Delete this account?');

    probe.blocks.set([40]);
    await settle();
    probe.titleId.set('probe-title');
    fixture.detectChanges();
    expect(given(host)).withContext('a host that fits, given an id').toEqual(NOTHING);
  });

  it('stops watching sizes and nodes when it is destroyed', () => {
    render(100, [40, 40, 40]);
    const sizes = spyOn(ResizeObserver.prototype, 'disconnect').and.callThrough();
    const nodes = spyOn(MutationObserver.prototype, 'disconnect').and.callThrough();

    fixture.destroy();

    expect(sizes).withContext('the size observer').toHaveBeenCalledTimes(1);
    expect(nodes).withContext('the node observer').toHaveBeenCalledTimes(1);
  });

  it("draws the app's focus outline round a region a key focused, which its own overflow does not cut, and reads a parent that hides overflow at the region's edge as cutting it", async () => {
    const host = render(100, [40, 40, 40]);

    TestBed.inject(FocusMonitor).focusVia(host, 'keyboard');
    try {
      expect(document.activeElement).withContext('focus took').toBe(host);
      expect(host.matches(':focus-visible')).withContext('focused as a key press does').toBeTrue();
      const focused = getComputedStyle(host);
      expect({
        style: focused.outlineStyle,
        width: focused.outlineWidth,
        offset: focused.outlineOffset,
        colour: focused.outlineColor,
      })
        .withContext("the app's own outline, 2px wide and 2px outside the region, in --color-primary")
        .toEqual({ style: 'solid', width: '2px', offset: '2px', colour: tokenValue('--color-primary') });
      expect(outlineClippedBy(host)).withContext('with 8px between the region and the frame that hides overflow').toEqual([]);

      probe.tight.set(true);
      await settle();
      expect(outlineClippedBy(host)).withContext('with the frame at the region\'s own edge').toEqual(['div.frame.tight']);
    } finally {
      host.blur();
    }
  });
});
