import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSort, MatSortModule } from '@angular/material/sort';

import p1Source from '../../../docs/ui-audit/tools/probes/p1-overflow.js' with { loader: 'text' };
import p2Source from '../../../docs/ui-audit/tools/probes/p2-clipped.js' with { loader: 'text' };
import p3Source from '../../../docs/ui-audit/tools/probes/p3-targets.js' with { loader: 'text' };
import p4Source from '../../../docs/ui-audit/tools/probes/p4-overlap.js' with { loader: 'text' };

interface ProbeRow {
  probe: string;
  route: string;
  selector: string;
  reading: Record<string, unknown> | string;
  verdict: 'pass' | 'fail' | 'info' | 'error';
}

/**
 * Evaluates a probe as the page console does: the file is one expression,
 * and its value is the rows.
 */
function run(source: string): ProbeRow[] {
  return (new Function(`return (${source}\n);`) as () => ProbeRow[])();
}

function rowFor(rows: ProbeRow[], selector: string): ProbeRow | undefined {
  return rows.find(row => row.selector === selector);
}

function readingOf(row: ProbeRow | undefined): Record<string, unknown> {
  return row && typeof row.reading === 'object' ? row.reading : {};
}

/** A probe's `W×H` figure as numbers, or zeros where it printed none. */
function sides(figure: unknown): { width: number; height: number } {
  const [width, height] = typeof figure === 'string' ? figure.split('×').map(Number) : [0, 0];
  return { width: width || 0, height: height || 0 };
}

function afterBoxOf(source: string): string {
  return /\n {2}const afterBox = [\s\S]*?\n {2}};\n/.exec(source)?.[0] ?? '';
}

const FIXTURE_STYLES = `
  .probe-stage {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 2147483000;
    display: flex;
    align-items: flex-start;
    gap: 80px;
    padding: 60px;
    background: Canvas;
  }
  .probe-stage .cell {
    position: relative;
    display: flex;
    flex: none;
  }
  .probe-stage button.plain {
    appearance: none;
    position: relative;
    display: block;
    flex: none;
    box-sizing: border-box;
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: ButtonFace;
  }
  .probe-stage button.plain::after {
    content: '';
    position: absolute;
  }
  #probe-margin {
    width: 34px;
    height: 18px;
  }
  #probe-margin::after {
    top: -3px;
    bottom: -3px;
    left: 5px;
    right: 5px;
    box-sizing: border-box;
    padding: 12px;
    margin: -12px;
  }
  .probe-stage #probe-corner {
    position: absolute;
    top: -15px;
    left: -7px;
    width: 6px;
    height: 6px;
  }
  #probe-insets {
    width: 28px;
    height: 20px;
  }
  #probe-insets::after {
    inset: -10px -6px;
  }
  #probe-positive {
    width: 20px;
    height: 20px;
  }
  #probe-positive::after {
    inset: -20px;
    margin: 8px;
  }
  #probe-first,
  #probe-second {
    width: 30px;
    height: 30px;
  }
  #probe-first::after,
  #probe-second::after {
    inset: -5px;
  }
`;

@Component({
  template: `
    <div class="probe-stage">
      <div class="cell">
        <button class="plain" id="probe-margin" type="button" aria-label="Margin"></button>
        <button class="plain" id="probe-corner" type="button" aria-label="Corner"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-insets" type="button" aria-label="Insets"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-positive" type="button" aria-label="Positive"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-first" type="button" aria-label="First"></button>
        <button class="plain" id="probe-second" type="button" aria-label="Second"></button>
      </div>
    </div>
  `,
  styles: FIXTURE_STYLES,
})
class PlainHost {}

@Component({
  imports: [MatChipsModule, MatFormFieldModule, MatIconModule],
  template: `
    <div class="probe-stage">
      <mat-form-field appearance="outline" class="tags-field" [style.width.px]="width()">
        <mat-chip-grid #grid aria-label="Tags">
          @for (tag of tags(); track tag) {
            <mat-chip-row>
              {{ tag }}
              <button matChipRemove type="button" [id]="'probe-remove-' + tag" [attr.aria-label]="'Remove ' + tag">
                <mat-icon>cancel</mat-icon>
              </button>
            </mat-chip-row>
          }
        </mat-chip-grid>
        <input placeholder="Add" [matChipInputFor]="grid" />
      </mat-form-field>
    </div>
  `,
  styles: FIXTURE_STYLES,
})
class ChipHost {
  readonly tags = signal(['rent']);
  readonly width = signal(360);
}

/**
 * A transaction row's shape, by its classes alone: a row whose host takes
 * a press anywhere on it, its first line a button 24px tall, a strip below
 * that is a Tab stop, and a menu in its corner.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="transaction-row" id="probe-row">
        <button class="plain" id="probe-row-menu" type="button" aria-label="More actions"></button>
        <button class="plain row-activate" id="probe-row-button" type="button" aria-label="Weekly shop"></button>
        <span id="probe-row-strip" role="group" aria-label="Details" tabindex="0"></span>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-row {
      position: relative;
      flex: none;
      box-sizing: border-box;
      width: 300px;
      height: 80px;
      padding: 8px;
    }
    #probe-row-button {
      width: 284px;
      height: 24px;
    }
    #probe-row-strip {
      display: block;
      width: 200px;
      height: 24px;
      margin-top: 2px;
    }
    .probe-stage #probe-row-menu {
      position: absolute;
      top: 0;
      right: 0;
      width: 40px;
      height: 40px;
    }
  `,
})
class RowHost {}

/** A table's header row: a column that sorts, and one whose header is turned off. */
@Component({
  imports: [MatSortModule],
  template: `
    <div class="probe-stage">
      <table matSort>
        <thead>
          <tr>
            <th mat-sort-header="date" [sortActionDescription]="hint" id="probe-sort">Date</th>
            <th mat-sort-header="description" [sortActionDescription]="hint" id="probe-sort-off" disabled>Description</th>
          </tr>
        </thead>
      </table>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    th {
      box-sizing: border-box;
      width: 120px;
      height: 40px;
      padding: 0 16px;
      font: 14px / 20px sans-serif;
    }
  `,
})
class SortHeaderHost {
  readonly hint = 'Sorts the table';
}

/**
 * A strip that scrolls sideways, 100px of it shown round three buttons 60px
 * wide, with a button standing flush against its end: the second button is
 * cut by the strip at 40px and the third is wholly past it, so their own
 * boxes lie under the button beside the strip and what a press can reach
 * of them does not.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="cell">
        <div id="probe-strip">
          <button class="plain" id="probe-strip-a" type="button" aria-label="Week"></button>
          <button class="plain" id="probe-strip-b" type="button" aria-label="Month"></button>
          <button class="plain" id="probe-strip-c" type="button" aria-label="Year"></button>
        </div>
        <button class="plain" id="probe-strip-next" type="button" aria-label="Calendar"></button>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-strip {
      display: flex;
      flex: none;
      width: 100px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    #probe-strip button.plain {
      width: 60px;
      height: 30px;
    }
    #probe-strip-next {
      width: 44px;
      height: 30px;
    }
  `,
})
class StripHost {}

/**
 * The shell's bottom bar and a control of the page that has scrolled under
 * it: a fixed box across the window's foot, painted over a control that is
 * no part of it.
 */
@Component({
  template: `
    <div class="probe-stage">
      <button class="plain" id="probe-under" type="button" aria-label="Weekly shop"></button>
      <div id="probe-bar">
        <button class="plain" id="probe-bar-button" type="button" aria-label="Home"></button>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    .probe-stage #probe-under {
      position: fixed;
      left: 10px;
      bottom: 10px;
      width: 120px;
      height: 30px;
    }
    #probe-bar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      height: 50px;
      z-index: 2147483001;
      background: Canvas;
    }
    .probe-stage #probe-bar-button {
      position: absolute;
      top: 3px;
      left: 40px;
      width: 60px;
      height: 44px;
    }
  `,
})
class BarHost {}

/**
 * A card that clips and does not scroll, 110px of it shown round four
 * buttons 44px wide: the third is cut in half by the card's edge and the
 * fourth lies wholly past it, where no scroll brings either back.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="cell">
        <div id="probe-card" [style.overflow]="overflow()">
          <button class="plain" id="probe-card-a" type="button" aria-label="Edit"></button>
          <button class="plain" id="probe-card-b" type="button" aria-label="Copy"></button>
          <button class="plain" id="probe-card-c" type="button" aria-label="Share"></button>
          <button class="plain" id="probe-card-d" type="button" aria-label="Delete"></button>
        </div>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-card {
      display: flex;
      flex: none;
      width: 110px;
      scrollbar-width: none;
    }
    #probe-card button.plain {
      width: 44px;
      height: 44px;
    }
  `,
})
class CardHost {
  readonly overflow = signal('hidden');
}

/**
 * A box that clips, 100px by 60px, and one button 44px square placed past
 * its right edge: by `position: fixed`, or by `position: absolute` against
 * the cell round the box. With `holds`, the box is itself the containing
 * block (a transform for the fixed button, a position for the absolute
 * one), and so clips the button it would otherwise let through.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="cell">
        <div id="probe-clip" [style.transform]="placed() === 'fixed' && holds() ? 'translateX(0)' : null"
             [style.position]="placed() === 'absolute' && holds() ? 'relative' : null">
          <button class="plain" id="probe-placed" type="button" aria-label="Help"
                  [style.position]="placed()"></button>
        </div>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-clip {
      flex: none;
      width: 100px;
      height: 60px;
      overflow: hidden;
    }
    .probe-stage #probe-placed {
      top: 70px;
      left: 220px;
      width: 44px;
      height: 44px;
    }
  `,
})
class PlacedHost {
  readonly placed = signal<'fixed' | 'absolute'>('fixed');
  readonly holds = signal(false);
}

/**
 * A fixed box with one button filling it, over a control of the page in
 * the window's top left corner. The box's sides are set by each case, in
 * parts of the window.
 */
@Component({
  template: `
    <div class="probe-stage">
      <button class="plain" id="probe-rule-under" type="button" aria-label="Weekly shop"></button>
      <div id="probe-rule-box" [style.width.px]="width()" [style.height.px]="height()">
        <button class="plain" id="probe-rule-button" type="button" aria-label="Home"></button>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    .probe-stage #probe-rule-under {
      position: fixed;
      left: 4px;
      top: 4px;
      width: 60px;
      height: 30px;
    }
    #probe-rule-box {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 2147483001;
      background: Canvas;
    }
    .probe-stage #probe-rule-button {
      width: 100%;
      height: 100%;
    }
  `,
})
class RuleHost {
  readonly width = signal(0);
  readonly height = signal(0);
}

/**
 * A phone row's shape, by its classes alone: a row that clips, the drawer
 * of swipe actions standing 144px past its edge until a swipe brings it in,
 * and the surface with the row's own words. With `wide`, the surface holds
 * a line that does not fit the row by less than the drawer's width, so a
 * reading that took the drawer's 144px off the row would see nothing.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="transaction-row" id="probe-swipe-row">
        <div class="row-swipe-actions">
          <button class="swipe-action" type="button" tabindex="-1" aria-hidden="true"><span>Edit</span></button>
          <button class="swipe-action" type="button" tabindex="-1" aria-hidden="true"><span>Delete</span></button>
        </div>
        <div class="row-surface">
          <span class="row-amount" id="probe-swipe-amount">$12.00</span>
          @if (wide()) {
            <span class="row-long" id="probe-swipe-long">Airport transfer and return</span>
          }
        </div>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-swipe-row {
      position: relative;
      flex: none;
      box-sizing: border-box;
      width: 300px;
      height: 60px;
      padding: 8px;
      overflow: hidden;
      overflow: clip;
      font: 14px/20px Verdana, sans-serif;
    }
    #probe-swipe-row .row-swipe-actions {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 0;
      display: flex;
      width: 144px;
      transform: translateX(144px);
    }
    #probe-swipe-row .swipe-action {
      width: 72px;
    }
    #probe-swipe-row .row-surface {
      display: flex;
      gap: 8px;
    }
    #probe-swipe-amount {
      flex: none;
      width: 50px;
    }
    #probe-swipe-long {
      flex: none;
      width: 326px;
      white-space: nowrap;
      text-align: end;
    }
  `,
})
class SwipeHost {
  readonly wide = signal(false);
}

describe('the audit probes P1 and P2 over a row with its swipe actions put away', () => {
  let fixture: ComponentFixture<SwipeHost>;

  const ofRow = (rows: ProbeRow[]): ProbeRow[] => rows.filter(row => row.selector.startsWith('#probe-swipe'));

  beforeEach(() => {
    fixture = TestBed.createComponent(SwipeHost);
    fixture.detectChanges();
  });

  it('the stand-in row holds 144px more than it shows, which is its drawer', () => {
    const row = document.getElementById('probe-swipe-row')!;
    expect(row.scrollWidth - row.clientWidth).toBe(144);
  });

  it('P1 reads no overflow in a row whose drawer alone stands past its clip, and counts the drawer left out', () => {
    const rows = run(p1Source);
    expect(ofRow(rows).map(row => readingOf(row)['kind'])).toEqual([]);
    expect(readingOf(rowFor(rows, '(summary)'))['drawersLeftOut']).toBe(1);
  });

  it('P1 puts the drawer back as it found it', () => {
    const drawer = document.querySelector<HTMLElement>('#probe-swipe-row .row-swipe-actions')!;
    run(p1Source);
    expect(drawer.hasAttribute('style')).withContext('no style attribute is left behind').toBeFalse();
    expect(getComputedStyle(drawer).display).toBe('flex');
    drawer.style.display = 'grid';
    run(p1Source);
    expect(drawer.style.display).withContext('an inline value the page set is given back').toBe('grid');
  });

  it('P1 still reads a row that holds more than it shows beside its drawer', () => {
    fixture.componentInstance.wide.set(true);
    fixture.detectChanges();
    const found = ofRow(run(p1Source));
    expect(found.map(row => `${row.selector} ${String(readingOf(row)['kind'])}`))
      .toEqual(['#probe-swipe-amount unscrollable-overflow']);
    expect(found[0]?.verdict).toBe('fail');

    const row = document.getElementById('probe-swipe-row')!;
    const drawer = row.querySelector<HTMLElement>('.row-swipe-actions')!;
    drawer.style.display = 'none';
    const held = row.scrollWidth;
    drawer.style.removeProperty('display');
    drawer.removeAttribute('style');
    expect(held - row.clientWidth).withContext('the line overflows the row').toBeGreaterThan(1);
    expect(held - row.clientWidth).withContext('by less than the drawer is wide').toBeLessThan(144);
    expect(readingOf(found[0])['detail'])
      .withContext('the width the row holds without its drawer, nothing taken off it')
      .toBe(`transaction-row scrollWidth ${held} > clientWidth ${row.clientWidth}`);
  });

  it('P2 reads no clipped text in a row whose drawer alone stands past its clip, and counts the drawer left out', () => {
    const rows = run(p2Source);
    expect(ofRow(rows).map(row => row.selector)).toEqual([]);
    expect(readingOf(rowFor(rows, '(summary)'))['drawersLeftOut']).toBe(1);
  });

  it('P2 still reads the row’s own words where they are cut, and not the drawer’s', () => {
    fixture.componentInstance.wide.set(true);
    fixture.detectChanges();
    const found = ofRow(run(p2Source));
    expect(found.map(row => row.selector)).toEqual(['#probe-swipe-row']);
    expect(readingOf(found[0])['kind']).toBe('clipped-x');
    expect(readingOf(found[0])['text']).withContext('the words lost, the drawer’s Edit and Delete not among them')
      .toBe('Airport transfer and return');
    expect(found[0]?.verdict).toBe('fail');
  });
});

describe('the audit probes P3 and P4 over what a press can reach', () => {
  describe('in a strip that scrolls, beside a button standing against its end', () => {
    let fixture: ComponentFixture<StripHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(StripHost);
      fixture.detectChanges();
    });

    it('P3 asks its points of the part the strip shows, so the button beside the strip takes none of them', () => {
      const row = rowFor(run(p3Source), '#probe-strip-b');
      const reading = readingOf(row);
      expect(reading['area']).withContext('the floor is still read from the whole control').toBe('60×30');
      expect(reading['shown']).withContext('the part inside the strip’s 100px').toBe('40×30');
      expect(reading['hits']).toBe('5/5');
      expect(reading['takenBy']).toEqual([]);
      expect(reading['under']).toBe(40);
    });

    it('P3 asks no point of a control scrolled wholly out of its strip, and counts it', () => {
      const rows = run(p3Source);
      const reading = readingOf(rowFor(rows, '#probe-strip-c'));
      expect(reading['shown']).toBeNull();
      expect(reading['hits']).toBe('0/0');
      expect(reading['unseen']).toBe(5);
      expect(reading['takenBy']).toEqual([]);
      const summary = readingOf(rowFor(rows, '(summary)'));
      expect(summary['scrolledOut']).toBe(1);
      expect(summary['covered']).toBe(0);
    });

    it('P4 pairs neither with the button beside the strip, and counts the one scrolled out', () => {
      const rows = run(p4Source);
      expect(rows.filter(row => row.selector.includes('#probe-strip')).map(row => row.selector)).toEqual([]);
      expect(readingOf(rowFor(rows, '(summary)'))['scrolledOut']).toBe(1);
    });

    it('P4 still pairs a control in the strip with one standing over the part that shows, by that part', () => {
      const box = document.getElementById('probe-strip-b')!.getBoundingClientRect();
      const over = document.createElement('button');
      over.id = 'probe-strip-over';
      over.type = 'button';
      over.setAttribute('aria-label', 'Over');
      over.style.cssText = `position: fixed; left: ${box.left + 30}px; top: ${box.top + 4}px; `
        + 'width: 60px; height: 6px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(over);

      const row = rowFor(run(p4Source), '#probe-strip-b | #probe-strip-over');
      expect(row).withContext('the pair over the shown part').toBeDefined();
      expect(readingOf(row)['overlap']).withContext('10px of the 60 lie inside the strip').toBe('10×6');
    });
  });

  describe('under a fixed bar', () => {
    let fixture: ComponentFixture<BarHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(BarHost);
      fixture.detectChanges();
    });

    /**
     * Stands a control of the page over the top edge of the bar's button,
     * above the bar and clear of the control under it.
     */
    function paintOverTheBar(): void {
      const box = document.getElementById('probe-bar-button')!.getBoundingClientRect();
      const over = document.createElement('button');
      over.id = 'probe-over-bar';
      over.type = 'button';
      over.setAttribute('aria-label', 'Scroll to top');
      over.style.cssText = `position: fixed; left: ${box.left + 8}px; top: ${box.top}px; z-index: 2147483002; `
        + 'width: 44px; height: 6px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(over);
    }

    it('the bar is painted over the control', () => {
      const box = document.getElementById('probe-under')!.getBoundingClientRect();
      const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      expect(hit?.id).toBe('probe-bar-button');
    });

    it('P3 counts a point on the bar as under a bar, not as a press its button takes', () => {
      const rows = run(p3Source);
      const reading = readingOf(rowFor(rows, '#probe-under'));
      expect(reading['underBar']).toBe(5);
      expect(reading['takenBy']).toEqual([]);
      const summary = readingOf(rowFor(rows, '(summary)'));
      expect(summary['underBar']).toBe(1);
      expect(summary['covered']).toBe(0);
    });

    it('P3 reads the bar’s own button as reached: it is counted, and no row is printed for it', () => {
      const rows = run(p3Source);
      expect(rowFor(rows, '#probe-bar-button')).withContext('44px tall and reached, so no row').toBeUndefined();
      const summary = readingOf(rowFor(rows, '(summary)'));
      expect(summary['underBar']).withContext('the control of the page alone').toBe(1);
      expect(summary['covered']).toBe(0);
      document.getElementById('probe-bar-button')?.remove();
      expect(readingOf(rowFor(run(p3Source), '(summary)'))['targets'])
        .withContext('the button was one of the targets read')
        .toBe(Number(summary['targets']) - 1);
    });

    it('P3 fails a bar’s button that a control of the page is painted over, and counts it under no bar', () => {
      paintOverTheBar();
      const rows = run(p3Source);
      const row = rowFor(rows, '#probe-bar-button');
      const reading = readingOf(row);
      expect(reading['takenBy']).toEqual(['#probe-over-bar']);
      expect(reading['underBar']).toBe(0);
      expect(row?.verdict).toBe('fail');
      const summary = readingOf(rowFor(rows, '(summary)'));
      expect(summary['covered']).toBe(1);
      expect(summary['underBar']).withContext('the control under the bar, as before').toBe(1);
      expect(rowFor(rows, '(summary)')?.verdict).toBe('fail');
    });

    it('P4 keeps the pair a control of the page makes with the bar’s button it is painted over', () => {
      paintOverTheBar();
      const rows = run(p4Source);
      const row = rowFor(rows, '#probe-bar-button | #probe-over-bar');
      expect(row).withContext('the page’s control wins the overlap’s centre').toBeDefined();
      expect(readingOf(row)['centreGoesTo']).toBe('second');
      expect(rows.filter(found => found.selector.includes('#probe-under')).map(found => found.selector))
        .withContext('the control under the bar is still paired with nothing')
        .toEqual([]);
    });

    it('P4 pairs the control with nothing in the bar', () => {
      expect(run(p4Source).filter(row => row.selector.includes('#probe-under')).map(row => row.selector)).toEqual([]);
    });

    it('P4 still pairs two controls of the bar that meet', () => {
      const second = document.createElement('button');
      second.id = 'probe-bar-second';
      second.type = 'button';
      second.setAttribute('aria-label', 'Reports');
      second.style.cssText = 'position: absolute; left: 90px; top: 3px; width: 60px; height: 44px; '
        + 'min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.getElementById('probe-bar')?.append(second);
      expect(rowFor(run(p4Source), '#probe-bar-button | #probe-bar-second')).toBeDefined();
    });
  });

  describe('by what makes a fixed box a bar', () => {
    let fixture: ComponentFixture<RuleHost>;

    const read = (width: number, height: number): { under: Record<string, unknown>; summary: Record<string, unknown> } => {
      const root = document.documentElement;
      fixture.componentInstance.width.set(Math.round(root.clientWidth * width));
      fixture.componentInstance.height.set(Math.round(root.clientHeight * height));
      fixture.detectChanges();
      const rows = run(p3Source);
      return { under: readingOf(rowFor(rows, '#probe-rule-under')), summary: readingOf(rowFor(rows, '(summary)')) };
    };

    beforeEach(() => {
      fixture = TestBed.createComponent(RuleHost);
      fixture.detectChanges();
    });

    it('a box across the window and under half its height is a bar', () => {
      const { under, summary } = read(1, 0.4);
      expect(under['underBar']).toBe(5);
      expect(under['takenBy']).toEqual([]);
      expect(summary['covered']).toBe(0);
    });

    it('a box across the window and over half its height is none, so its button takes the press', () => {
      const { under, summary } = read(1, 0.6);
      expect(under['underBar']).toBe(0);
      expect(under['takenBy']).toEqual(['#probe-rule-button']);
      expect(summary['covered']).toBe(1);
    });

    it('a box down the window and under half its width is a bar', () => {
      const { under, summary } = read(0.3, 1);
      expect(under['underBar']).toBe(5);
      expect(under['takenBy']).toEqual([]);
      expect(summary['covered']).toBe(0);
    });

    it('a box down the window and over half its width is none', () => {
      const { under } = read(0.6, 1);
      expect(under['underBar']).toBe(0);
      expect(under['takenBy']).toEqual(['#probe-rule-button']);
    });

    it('a box over nearly the whole window is none', () => {
      const { under } = read(1, 1);
      expect(under['underBar']).withContext('the whole window').toBe(0);
      expect(under['takenBy']).toEqual(['#probe-rule-button']);
      const short = read(1, 0.95);
      expect(short.under['underBar']).withContext('all but a twentieth of its height').toBe(0);
      expect(short.under['takenBy']).toEqual(['#probe-rule-button']);
    });
  });

  describe('in a card that clips and does not scroll', () => {
    let fixture: ComponentFixture<CardHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(CardHost);
      fixture.detectChanges();
    });

    it('P3 lists a control the card cuts in half, 44px though it is, and fails it', () => {
      const row = rowFor(run(p3Source), '#probe-card-c');
      const reading = readingOf(row);
      expect(row).withContext('a row, though the control misses no floor').toBeDefined();
      expect(reading['area']).toBe('44×44');
      expect(reading['shown']).toBe('22×44');
      expect(reading['cutOff']).toBeTrue();
      expect(reading['under']).toBeNull();
      expect(row?.verdict).toBe('fail');
    });

    it('P3 lists a control wholly past the card’s edge as cut off, not as scrolled out, and the summary fails', () => {
      const rows = run(p3Source);
      const row = rowFor(rows, '#probe-card-d');
      const reading = readingOf(row);
      expect(reading['shown']).toBeNull();
      expect(reading['cutOff']).toBeTrue();
      expect(reading['hits']).toBe('0/0');
      expect(row?.verdict).toBe('fail');
      expect(rowFor(rows, '#probe-card-a')).withContext('a control the card shows whole has no row').toBeUndefined();
      const summary = rowFor(rows, '(summary)');
      expect(readingOf(summary)['cutOff']).toBe(2);
      expect(readingOf(summary)['scrolledOut']).toBe(0);
      expect(readingOf(summary)['under40']).toBe(0);
      expect(readingOf(summary)['covered']).toBe(0);
      expect(summary?.verdict).toBe('fail');
    });

    it('P3 reads the same card under overflow: clip the same way', () => {
      fixture.componentInstance.overflow.set('clip');
      fixture.detectChanges();
      const summary = rowFor(run(p3Source), '(summary)');
      expect(readingOf(summary)['cutOff']).toBe(2);
      expect(summary?.verdict).toBe('fail');
    });

    it('P3 reads the same card as scrolled, and passes, once the card scrolls', () => {
      fixture.componentInstance.overflow.set('auto');
      fixture.detectChanges();
      const rows = run(p3Source);
      const summary = rowFor(rows, '(summary)');
      expect(readingOf(summary)['cutOff']).toBe(0);
      expect(readingOf(summary)['scrolledOut']).toBe(1);
      expect(rowFor(rows, '#probe-card-c')).toBeUndefined();
      expect(summary?.verdict).toBe('pass');
    });

    it('P4 counts both as cut off, leaves the one with no part shown out of its pairs, and counts none scrolled out', () => {
      const summary = readingOf(rowFor(run(p4Source), '(summary)'));
      expect(summary['cutOff']).toBe(2);
      expect(summary['scrolledOut']).toBe(0);
      expect(summary['targets']).withContext('the three with a part shown').toBe(3);
    });
  });

  describe('round a control placed out of the flow', () => {
    let fixture: ComponentFixture<PlacedHost>;

    const read = (placed: 'fixed' | 'absolute', holds: boolean): { row: ProbeRow | undefined; cutOff: unknown } => {
      fixture.componentInstance.placed.set(placed);
      fixture.componentInstance.holds.set(holds);
      fixture.detectChanges();
      const rows = run(p3Source);
      return { row: rowFor(rows, '#probe-placed'), cutOff: readingOf(rowFor(rows, '(summary)'))['cutOff'] };
    };

    beforeEach(() => {
      fixture = TestBed.createComponent(PlacedHost);
      fixture.detectChanges();
    });

    it('the browser shows the fixed button past the box that clips its parent', () => {
      const box = document.getElementById('probe-placed')!.getBoundingClientRect();
      const clip = document.getElementById('probe-clip')!.getBoundingClientRect();
      expect(box.left).toBeGreaterThan(clip.right);
      expect(document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)?.id).toBe('probe-placed');
    });

    it('P3 cuts a fixed control to no ancestor that does not contain it', () => {
      const { row, cutOff } = read('fixed', false);
      expect(row).withContext('44px square and wholly shown, so no row').toBeUndefined();
      expect(cutOff).toBe(0);
    });

    it('P3 cuts a fixed control to an ancestor whose transform contains it', () => {
      const { row, cutOff } = read('fixed', true);
      expect(readingOf(row)['shown']).toBeNull();
      expect(readingOf(row)['cutOff']).toBeTrue();
      expect(cutOff).toBe(1);
    });

    it('P3 cuts an absolute control to no ancestor inside its containing block', () => {
      const { row, cutOff } = read('absolute', false);
      expect(row).toBeUndefined();
      expect(cutOff).toBe(0);
    });

    it('P3 cuts an absolute control to the positioned ancestor that contains it', () => {
      const { row, cutOff } = read('absolute', true);
      expect(readingOf(row)['shown']).toBeNull();
      expect(readingOf(row)['cutOff']).toBeTrue();
      expect(cutOff).toBe(1);
    });

    it('P4 leaves out no fixed control for a clip that does not contain it', () => {
      fixture.componentInstance.placed.set('fixed');
      fixture.detectChanges();
      const summary = readingOf(rowFor(run(p4Source), '(summary)'));
      expect(summary['targets']).toBe(1);
      expect(summary['cutOff']).toBe(0);
    });
  });

  it('both files carry one reading of a layer and of a clip', () => {
    const part = (source: string, name: string): string =>
      new RegExp(`\\n {2}const ${name} = [\\s\\S]*?\\n {2}};\\n`).exec(source)?.[0] ?? '';
    for (const name of ['clipped', 'bar']) {
      expect(part(p3Source, name)).withContext(`P3’s ${name}, found`).toContain('getComputedStyle');
      expect(part(p4Source, name)).withContext(`P4’s ${name} against P3’s`).toBe(part(p3Source, name));
    }
  });
});

describe('the audit probes P3 and P4 over an ::after', () => {
  describe('on plain buttons', () => {
    let fixture: ComponentFixture<PlainHost>;
    let p3: ProbeRow[];
    let p4: ProbeRow[];

    beforeEach(() => {
      fixture = TestBed.createComponent(PlainHost);
      fixture.detectChanges();
      p3 = run(p3Source);
      p4 = run(p4Source);
    });

    it('P3 reads an ::after shaped as Material’s chip remove, insets and a negative margin, as 48 by 48', () => {
      const row = rowFor(p3, '#probe-margin');
      const reading = readingOf(row);
      expect(reading['box']).withContext('the button’s own box').toBe('34×18');
      expect(reading['after']).withContext('insets grown by the 12px negative margin a side').toBe('48×48');
      expect(reading['area']).withContext('the area a press can land in').toBe('48×48');
      expect(reading['under']).withContext('no floor is missed').toBeNull();
      expect(reading['hits']).withContext('each of the five points reaches the button').toBe('5/5');
      expect(row?.verdict).toBe('info');
    });

    it('P4 joins the same 48 by 48 area, and so lists a control standing in its corner', () => {
      const row = rowFor(p4, '#probe-margin | #probe-corner');
      const reading = readingOf(row);
      expect(row).withContext('the pair the corner makes with the grown area').toBeDefined();
      expect(reading['first']).withContext('the area P4 joined for the button').toBe('48×48');
      expect(reading['overlap']).toBe('6×6');
      expect(reading['centreGoesTo']).toBe('second');
    });

    it('P3 reads an ::after placed by insets alone, the review card’s remove, as it did', () => {
      const row = rowFor(p3, '#probe-insets');
      const reading = readingOf(row);
      expect(reading['box']).toBe('28×20');
      expect(reading['after']).withContext('inset: -10px -6px round 28 by 20').toBe('40×40');
      expect(reading['area']).toBe('40×40');
      expect(reading['under']).toBeNull();
      expect(row?.verdict).toBe('info');
    });

    it('P3 shrinks an ::after by a positive margin', () => {
      const reading = readingOf(rowFor(p3, '#probe-positive'));
      expect(reading['after']).withContext('inset: -20px round 20 by 20, less an 8px margin a side').toBe('44×44');
      expect(reading['area']).toBe('44×44');
    });

    it('P4 reads edges 4/4 on the control no neighbour covers and fewer on the one a neighbour covers', () => {
      const reading = readingOf(rowFor(p4, '#probe-first | #probe-second'));
      expect(reading['first']).toBe('40×40');
      expect(reading['second']).toBe('40×40');
      expect(reading['firstEdges'])
        .withContext('the first button’s trailing edge lies under the second’s ::after')
        .toBe('3/4');
      expect(reading['secondEdges']).withContext('the second button is painted over the first').toBe('4/4');
      expect(readingOf(rowFor(p4, '#probe-margin | #probe-corner'))['firstEdges'])
        .withContext('a corner is no edge’s middle')
        .toBe('4/4');
    });
  });

  describe('on a real chip row', () => {
    let fixture: ComponentFixture<ChipHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(ChipHost);
      fixture.detectChanges();
    });

    it('P3 reads the remove button’s area as 40 by 40 or more after clipping', () => {
      const rows = run(p3Source);
      const reading = readingOf(rowFor(rows, '#probe-remove-rent'));
      const after = sides(reading['after']);
      const area = sides(reading['area']);
      expect(after.width).withContext(`the ::after’s width, read ${String(reading['after'])}`).toBeGreaterThanOrEqual(40);
      expect(after.height).withContext(`the ::after’s height, read ${String(reading['after'])}`).toBeGreaterThanOrEqual(40);
      expect(area.width).withContext(`the area’s width, read ${String(reading['area'])}`).toBeGreaterThanOrEqual(40);
      expect(area.height).withContext(`the area’s height, read ${String(reading['area'])}`).toBeGreaterThanOrEqual(40);
      expect(reading['under']).toBeNull();
    });

    it('P4 joins the area P3 read for the remove button, and so lists a control standing in its corner', () => {
      const remove = document.getElementById('probe-remove-rent');
      const box = remove?.getBoundingClientRect();
      const corner = document.createElement('button');
      corner.id = 'probe-chip-corner';
      corner.type = 'button';
      corner.setAttribute('aria-label', 'Corner');
      corner.style.cssText = `position: fixed; left: ${(box?.left ?? 0) - 7}px; top: ${(box?.top ?? 0) - 15}px; `
        + 'width: 6px; height: 6px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(corner);

      const area = readingOf(rowFor(run(p3Source), '#probe-remove-rent'))['area'];
      const row = rowFor(run(p4Source), '#probe-remove-rent | #probe-chip-corner');
      const reading = readingOf(row);
      expect(row).withContext('the pair the corner makes with the remove button’s area').toBeDefined();
      expect(reading['first']).withContext('P4’s area for the remove button against P3’s').toBe(area);
      expect(sides(reading['first']).width).toBeGreaterThanOrEqual(40);
      expect(sides(reading['first']).height).toBeGreaterThanOrEqual(40);
    });
  });

  describe("on a transaction row, whose host takes the press its button's 24px line does not", () => {
    let fixture: ComponentFixture<RowHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(RowHost);
      fixture.detectChanges();
    });

    it("P3 reads the row's button by its row, and so under no floor, with a note that says so", () => {
      const row = rowFor(run(p3Source), '#probe-row-button');
      const reading = readingOf(row);
      expect(reading['box']).withContext("the button's own box").toBe('284×24');
      expect(reading['area']).withContext('the area a press can land in is the row').toBe('300×80');
      expect(reading['under']).withContext('no floor is missed').toBeNull();
      expect(reading['note']).toBe('box under the floor; its row takes the press');
      expect(reading['takenBy']).withContext("the row's own strip and menu are counted apart, as a field's suffix is").toEqual([]);
      expect(row?.verdict).toBe('info');
    });

    it("P3 still reads the row's strip on its own, under the 40px floor", () => {
      const row = rowFor(run(p3Source), '#probe-row-strip');
      expect(readingOf(row)['under']).toBe(40);
      expect(row?.verdict).toBe('fail');
    });

    it("P4 pairs the row's button with nothing inside its own row", () => {
      const pairs = run(p4Source).filter(row => row.selector.includes('#probe-row-button'));
      expect(pairs.map(row => row.selector)).toEqual([]);
    });

    it('P4 still pairs it with a control from outside standing over the row, by the area P3 read', () => {
      const box = document.getElementById('probe-row')!.getBoundingClientRect();
      const over = document.createElement('button');
      over.id = 'probe-row-over';
      over.type = 'button';
      over.setAttribute('aria-label', 'Over');
      over.style.cssText = `position: fixed; left: ${box.left + 20}px; top: ${box.bottom - 12}px; `
        + 'width: 40px; height: 40px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(over);

      const row = rowFor(run(p4Source), '#probe-row-button | #probe-row-over');
      expect(row).withContext("the pair a control over the row's foot makes with the row").toBeDefined();
      expect(readingOf(row)['first']).toBe(readingOf(rowFor(run(p3Source), '#probe-row-button'))['area']);
    });
  });

  describe("on a table's sort header, whose cell takes the press its inner button's 20px line does not", () => {
    let fixture: ComponentFixture<SortHeaderHost>;
    let cell: HTMLElement;
    const headerRow = (source: string) =>
      run(source).find(row => row.selector.includes('#probe-sort >') && !row.selector.includes(' | '));

    beforeEach(() => {
      fixture = TestBed.createComponent(SortHeaderHost);
      fixture.detectChanges();
      cell = document.getElementById('probe-sort')!;
    });

    it('sorts from a press anywhere on the cell, its corners outside the inner button among them', () => {
      const sort = fixture.debugElement.query(By.directive(MatSort)).injector.get(MatSort);
      const box = cell.getBoundingClientRect();
      const button = cell.querySelector<HTMLElement>('[role="button"]')!;
      let sorts = 0;
      sort.sortChange.subscribe(() => sorts++);

      for (const [x, y] of [
        [box.left + 2, box.top + 2],
        [box.right - 2, box.top + 2],
        [box.left + 2, box.bottom - 2],
        [box.right - 2, box.bottom - 2],
      ]) {
        const hit = document.elementFromPoint(x, y) as HTMLElement;
        expect(cell.contains(hit) && !button.contains(hit)).withContext(`${x},${y}: on the cell, outside the button`).toBeTrue();
        const before = sorts;
        hit.click();
        expect(sorts).withContext(`${x},${y}: the press sorted`).toBe(before + 1);
      }
    });

    it("P3 reads the header's button by its cell, and so under no floor, with a note that says so", () => {
      const row = headerRow(p3Source);
      const reading = readingOf(row);
      expect(sides(reading['box']).height).withContext("the button's own height").toBe(20);
      expect(reading['area']).withContext('the area a press can land in is the cell').toBe('120×40');
      expect(reading['cell']).toBe('120×40');
      expect(reading['under']).withContext('no floor is missed').toBeNull();
      expect(reading['note']).toBe('box under the floor; its header cell takes the press');
      expect(reading['hits']).toBe('5/5');
      expect(row?.verdict).toBe('info');
      const summary = readingOf(rowFor(run(p3Source), '(summary)'));
      expect(summary['heldByCell']).withContext('headers held by their cells').toBe(1);
    });

    it('P3 still fails a header whose cell is under the floor itself', () => {
      cell.closest('tr')!.querySelectorAll('th').forEach(th => (th.style.height = '22px'));
      const row = headerRow(p3Source);
      expect(readingOf(row)['under']).toBe(24);
      expect(row?.verdict).toBe('fail');
    });

    it('P4 joins the area P3 read for the header, and so lists a control standing over its cell', () => {
      const box = cell.getBoundingClientRect();
      const over = document.createElement('button');
      over.id = 'probe-sort-over';
      over.type = 'button';
      over.setAttribute('aria-label', 'Over');
      over.style.cssText = `position: fixed; left: ${box.left + 20}px; top: ${box.bottom - 6}px; `
        + 'width: 40px; height: 40px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(over);

      const pair = run(p4Source).find(row => row.selector.includes('#probe-sort >') && row.selector.includes('#probe-sort-over'));
      expect(pair).withContext("the pair a control over the cell's foot makes with the header").toBeDefined();
      expect(readingOf(pair)['first']).toBe('120×40');
    });
  });

  it('both files carry one afterBox', () => {
    expect(afterBoxOf(p3Source)).withContext('P3’s afterBox, found').toContain('getComputedStyle(el, \'::after\')');
    expect(afterBoxOf(p4Source)).toBe(afterBoxOf(p3Source));
  });
});
